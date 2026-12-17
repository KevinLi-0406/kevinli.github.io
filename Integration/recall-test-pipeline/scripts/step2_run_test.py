# -*- coding: utf-8 -*-
"""召回测试 v2：答案段锚定验证（开源版）
配置经环境变量注入：DIFY_BASE / DIFY_KEY / DIFY_DATASET
判定 = kw 逐段命中 + 锚定（优先内容 anchor，兜底 exp 文档，最后降级 legacy blob 并标记）
结果新增: hit_segment / anchor_mode (anchor|doc|legacy|none)
"""
import io, json, os, re, time, urllib.request

BASE = os.environ.get('DIFY_BASE', '<DIFY_BASE>')
KEY = os.environ.get('DIFY_KEY', '<DIFY_KEY>')
HDR = {'Authorization': 'Bearer ' + KEY, 'Content-Type': 'application/json'}
DID = os.environ.get('DIFY_DATASET', '<DIFY_DATASET_ID>')
OUT = os.path.dirname(os.path.abspath(__file__))
MODEL = {'search_method': 'semantic_search', 'reranking_enable': False,
         'top_k': 3, 'score_threshold_enabled': False}

DOC_ALIAS = {
    '汇总': '飞书问答汇总-SDS.md',
    '主库': 'EU-SDS-SendIn-QA-Knowledge-Base.md',
    'SendIn主库': 'EU-SDS-SendIn-QA-Knowledge-Base.md',
}

def hit(q, retries=5):
    body = json.dumps({'query': q, 'retrieval_model': MODEL}).encode('utf-8')
    last = None
    for attempt in range(retries):
        r = urllib.request.Request(BASE + '/datasets/%s/hit-testing' % DID, data=body, headers=HDR, method='POST')
        try:
            with urllib.request.urlopen(r, timeout=90) as resp:
                return json.loads(resp.read().decode('utf-8'))
        except urllib.error.HTTPError as e:
            last = '%s %s' % (e.code, e.read().decode('utf-8')[:160])
            print('  [retry%d] %s' % (attempt + 1, last.split('req_id')[-1][:80]), flush=True)
            time.sleep(8)
    print('  [GIVEUP]', q[:30], flush=True)
    return None

def strip_q(q):
    return q.strip().rstrip('？?').strip()

def matchers_for(item):
    kws = item.get('kw') or []
    if kws:
        return kws
    q = strip_q(item['q'])
    return [c for c in (q, q[:12], q[:10]) if len(c) >= 6]

def exp_docs(item):
    exp = item.get('exp') or ''
    if exp.startswith('待') or '缺口' in exp:
        return []
    names = []
    for t in re.split(r'[/、\s]+', exp):
        t = t.strip()
        if len(t) < 2:
            continue
        if t.startswith('汇总-'):
            t = '汇总'
        names.append(DOC_ALIAS.get(t, t))
    return [n for n in names if len(n) >= 2]

def verdict_v2(item, hits):
    kws = matchers_for(item)
    anchors = item.get('anchor') or []
    docs = [] if anchors else exp_docs(item)  # 有锚只走锚：anchor 未命中即真缺口，不降级文档兜底
    for i, h in enumerate(hits):
        c, doc = h['content'], h['doc']
        kw = next((k for k in kws if k in c), None)
        if kw is None:
            continue
        anc = next((a for a in anchors if a in c), None)
        if anc:
            return True, kw, {'seg': i, 'mode': 'anchor', 'doc': doc, 'prev': c[:100]}
        for ed in docs:
            if ed in doc:
                return True, kw, {'seg': i, 'mode': 'doc', 'doc': doc, 'prev': c[:100]}
    # legacy 降级：仅限无锚查询（有锚未中 = 真缺口，判 MISS）
    if anchors:
        return False, None, None
    blob = '\n'.join(h['content'] for h in hits)
    for k in kws:
        if k in blob:
            return True, k, {'seg': None, 'mode': 'legacy', 'doc': hits[0]['doc'] if hits else '-', 'prev': hits[0]['content'][:100] if hits else ''}
    return False, None, None

queries = json.load(io.open(os.path.join(OUT, 'queries.json'), encoding='utf-8'))
results, n_hit = [], 0
failed_ids = []

def run_item(it):
    raw = hit(it['q'])
    if raw is None:
        return None
    hits = [{'doc': s.get('segment', {}).get('document', {}).get('name', '?'),
             'score': round(s.get('score', 0), 4),
             'content': s.get('segment', {}).get('content', '')}
            for s in raw.get('records', [])]
    ok, kw, meta = verdict_v2(it, hits)
    return {'id': it['id'], 'q': it['q'], 'cat': it['cat'], 'type': 'decl-v2',
            'exp': it.get('exp', ''), 'src': it.get('src', ''), 'link': it.get('link', ''),
            'hit': ok, 'matched': kw,
            'anchor_mode': meta['mode'] if meta else 'none',
            'hit_segment': meta if meta else None,
            'top': [{'doc': h['doc'], 'score': h['score'],
                     'prev': h['content'][:100].replace('\n', ' ')} for h in hits],
            'contents': [h['content'] for h in hits]}

for it in queries:
    r = run_item(it)
    if r is None:
        failed_ids.append(it['id'])
        results.append({'id': it['id'], 'q': it['q'], 'cat': it['cat'], 'type': 'decl-v2',
                        'src': it.get('src', ''), 'link': it.get('link', ''),
                        'exp': it.get('exp', ''), 'hit': False, 'error': True, 'matched': None,
                        'anchor_mode': 'error', 'hit_segment': None, 'top': [], 'contents': []})
        continue
    n_hit += 1 if r['hit'] else 0
    results.append(r)
    print('%s %-4s [%s] %s | top1 %.4f %s' % (r['id'], 'HIT ' if r['hit'] else 'MISS', r['anchor_mode'],
                                              r['cat'], r['top'][0]['score'] if r['top'] else 0,
                                              r['top'][0]['doc'] if r['top'] else '-'), flush=True)
    time.sleep(0.4)

if failed_ids:
    print('RETRY FAILED:', failed_ids, flush=True)
    time.sleep(15)
    for i, r in enumerate(results):
        if not r.get('error'):
            continue
        it = next(x for x in queries if x['id'] == r['id'])
        r2 = run_item(it)
        if r2 is None:
            continue
        n_hit += 1 if r2['hit'] else 0
        results[i] = r2
        print('%s %-4s (retry) [%s] | top1 %.4f %s' % (r2['id'], 'HIT ' if r2['hit'] else 'MISS',
                                                       r2['anchor_mode'], r2['top'][0]['score'], r2['top'][0]['doc']), flush=True)

json.dump(results, io.open(os.path.join(OUT, 'results.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
tot = len(results)
miss = [r for r in results if not r['hit']]
scores = [r['top'][0]['score'] for r in results if r['top']]
modes = {}
for r in results:
    if r['hit']:
        modes[r['anchor_mode']] = modes.get(r['anchor_mode'], 0) + 1
print('\n=== SUMMARY (v2 锚定口径) ===')
print('queries=%d hit=%d (%.1f%%) | avg_top1=%.3f' % (tot, n_hit, 100.0 * n_hit / tot, sum(scores) / len(scores) if scores else 0))
print('命中构成:', modes)
for r in miss:
    t1 = '%s %.4f' % (r['top'][0]['doc'], r['top'][0]['score']) if r.get('top') else 'EMPTY'
    print('MISS', r['id'], r['q'][:40], '| top1', t1)
