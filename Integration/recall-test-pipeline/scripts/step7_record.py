# -*- coding: utf-8 -*-
"""step7: 召回测试台账写入
每轮测试后执行：追加「测试记录」1 条（批次号=日期 #当日序号自动递增）
+「测试明细」N 条（判定/分数/答案摘要/修复状态/优化方案）。
依赖：bitable_info.json（app/table id）、results.json（step2 产物）；
环境变量 TEST_TYPE / RUN_MODE / REPORT_URL / FIXED_IDS / RUN_PLAN 可选。
"""
import io, json, os, subprocess
from datetime import datetime, date

OUT = os.path.dirname(os.path.abspath(__file__))
PROFILE = os.environ.get('LARK_PROFILE', '<LARK_PROFILE>')
info = json.load(io.open(os.path.join(OUT, 'bitable_info.json'), encoding='utf-8'))
APP, T1, T2 = info['app_token'], info['tbl_runs'], info['tbl_details']
results = json.load(io.open(os.path.join(OUT, 'results.json'), encoding='utf-8'))
REPORT_URL = os.environ.get('REPORT_URL', '')
FIXED_IDS = set(filter(None, os.environ.get('FIXED_IDS', '').split(',')))  # 本轮已自动修补的查询 id

def lark(method, path, data=None, params=None):
    cmd = ['lark-cli', '--profile', PROFILE, 'api', method, path]
    if params:
        cmd += ['--params', json.dumps(params)]
    if data is not None:
        payload = json.dumps(data, ensure_ascii=False)
        if len(payload) > 20000:
            tf = os.path.join(OUT, '_payload.json')
            io.open(tf, 'w', encoding='utf-8').write(payload)
            cmd += ['--data', '@' + tf]
        else:
            cmd += ['--data', payload]
    p = subprocess.run(cmd, capture_output=True, text=True, encoding='utf-8', timeout=120)
    r = json.loads(p.stdout.strip().lstrip('﻿'))
    if not (r.get('ok') or r.get('code') == 0):
        raise RuntimeError('API error: ' + json.dumps(r, ensure_ascii=False)[:300])
    return r

def table_records(tid, flt=None):
    body = {'filter': flt} if flt else {}
    r = lark('POST', '/open-apis/bitable/v1/apps/%s/tables/%s/records/search' % (APP, tid), body,
             params={'page_size': '500'})
    d = r['data'].get('data', r['data'])
    return d.get('items', []) or []

def num(r, name):
    return r.get('fields', {}).get(name)

# ---- 批次号 = 日期 #当日序号 ----
today = date.today().strftime('%Y-%m-%d')
existing = [x for x in table_records(T2, {'conjunction': 'and', 'conditions': [
    {'field_name': '测试批次', 'operator': 'contains', 'value': [today]}]})]
batches = set()
for x in existing:
    b = num(x, '测试批次') or ''
    if isinstance(b, list):
        b = ''.join(t.get('text', '') for t in b if isinstance(t, dict))
    batches.add(b)
n = 1
while ('%s #%d' % (today, n)) in batches:
    n += 1
BATCH = '%s #%d' % (today, n)
TS = int(datetime.now().timestamp() * 1000)

# ---- 判定（口径 v2：anchor_mode=none/error 的 miss 为真缺口；legacy 命中为弱判定） ----
recs, core, hit_n = [], [], 0
for r0 in results:
    fin = 'hit' if r0['hit'] else 'miss'
    r0['final'] = fin
    core.append(r0)
    hit_n += fin == 'hit'
    f = {'测试批次': BATCH, '执行时间': TS, '问题': r0['q'], '类别': r0['cat'],
         '问题来源': r0.get('src', ''), '测试类型': os.environ.get('TEST_TYPE', '召回测试(v2锚定口径)')}
    if str(r0.get('link', '')).startswith('http'):
        f['来源链接'] = {'text': '来源链接', 'link': r0['link']}
    if fin == 'hit':
        f['判定'] = '✅命中'
        if r0['id'] in FIXED_IDS:
            f['修复状态'] = '已自动补充'
            f['优化方案'] = '新增QA入库并回归转正'
        else:
            f['修复状态'] = '无需修复'
        f['答案/误召回答案摘要'] = (r0['contents'][0][:160] if r0.get('contents') else '')
    else:
        f['判定'] = '❌未命中'; f['修复状态'] = '待处理'
        if not r0.get('top'):
            f['答案/误召回答案摘要'] = '空结果：库内无对应知识，需补 QA'
        else:
            f['答案/误召回答案摘要'] = '误召回：' + r0['top'][0]['prev']
    if r0.get('top'):
        f['TOP1文档'] = r0['top'][0]['doc']; f['TOP1分'] = r0['top'][0]['score']
        if len(r0['top']) > 1:
            f['TOP2文档'] = r0['top'][1]['doc']; f['TOP2分'] = r0['top'][1]['score']
    recs.append({'fields': f})

scores = [r['top'][0]['score'] for r in core if r['top']]
misses = [r for r in core if r['final'] == 'miss']
modes = {}
for r in core:
    if r['hit']:
        modes[r.get('anchor_mode', '?')] = modes.get(r.get('anchor_mode', '?'), 0) + 1
run_rec = {'fields': {
    '测试批次': BATCH, '执行时间': TS,
    '执行方式': os.environ.get('RUN_MODE', '定时任务'),
    '查询数量': len(results), '有效数量': len(core), '命中数': hit_n,
    '命中率': round(100.0 * hit_n / len(core), 1) if core else 0,
    '平均TOP1分': round(sum(scores) / len(scores), 3) if scores else 0,
    '未命中数': len(misses), '拦截数': 0,
    '未命中清单': '；'.join('%s %s' % (r['id'], r['q'][:24]) for r in misses),
    '优化方案': os.environ.get('RUN_PLAN', '见测试明细表'),
    '状态': '需人工介入' if misses else '完成',
}}
if REPORT_URL:
    run_rec['fields']['报告链接'] = {'text': '召回测试报告', 'url': REPORT_URL}

lark('POST', '/open-apis/bitable/v1/apps/%s/tables/%s/records' % (APP, T1), run_rec)
for i in range(0, len(recs), 15):
    chunk = recs[i:i+15]
    r = lark('POST', '/open-apis/bitable/v1/apps/%s/tables/%s/records/batch_create' % (APP, T2),
             {'records': chunk})
    if not (r.get('code') == 0 or r.get('ok')):
        print('WARN batch_create chunk %d failed: %s' % (i, json.dumps(r, ensure_ascii=False)[:200]))
print('RECORDED %s: %d queries, %d hit, %d miss | 命中构成 %s' %
      (BATCH, len(results), hit_n, len(misses), modes))
