# -*- coding: utf-8 -*-
"""step21: 消费端知识源同步（增量推新版本）

场景：本地源文档为唯一真源；消费端（如飞书 AI 同事）的问答依据是 Wiki/Drive 上的
文件副本。本脚本把「有变更」的源文档以新版本推到对应文件节点（file_token 不变），
消费端「按 obj_token 重新 download 拉最新」即可无感取到管线产物。

依赖：kb_sync_state.json（首版由一次性脚本生成，结构见 README）；
飞书 CLI 凭证（--profile 对应的 user 身份，需目标文件的读写权限）。
"""
import io, json, os, time, hashlib, subprocess

OUT = os.path.dirname(os.path.abspath(__file__))
PROFILE = os.environ.get('LARK_PROFILE', '<LARK_PROFILE>')
KBROOT = os.environ.get('KB_ROOT', '<KB_ROOT>')
CONFIG = os.environ.get('KB_SYNC_STATE', os.path.join(OUT, 'kb_sync_state.json'))

def sha1(path):
    return hashlib.sha1(io.open(path, encoding='utf-8').read().encode('utf-8')).hexdigest()[:12]

def push(src, name, file_token):
    cmd = ['lark-cli', '--profile', PROFILE, 'drive', '+upload',
           '--file', src, '--file-token', file_token, '--name', name]
    p = subprocess.run(cmd, capture_output=True, text=True, encoding='utf-8', timeout=180)
    try:
        r = json.loads(p.stdout.strip().lstrip('﻿'))
        return r.get('ok') and r.get('data', {}).get('file_token') == file_token
    except Exception:
        return False

def main():
    state = json.load(io.open(CONFIG, encoding='utf-8'))
    changed = []
    for title, meta in state.items():
        src = os.path.join(KBROOT, meta['source'])
        try:
            h = sha1(src)
        except FileNotFoundError:
            print('NO SOURCE:', title)
            continue
        if h != meta.get('sha1'):
            changed.append((title, meta, src, h))
    if not changed:
        print('kb-sync: 本地无变更，跳过')
        return
    print('kb-sync: %d 个文件有变更，推新版本' % len(changed))
    ok = 0
    for title, meta, src, h in changed:
        good = push(src, title, meta['obj_token'])
        if good:
            meta['sha1'] = h
        print(('OK  ' if good else 'FAIL'), title, flush=True)
        ok += 1 if good else 0
        time.sleep(1)
    json.dump(state, io.open(CONFIG, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('kb-sync done: %d/%d 推送成功' % (ok, len(changed)))

main()
