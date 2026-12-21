#!/usr/bin/env python3
# 公開する前に実行する：index.html の読み込みに版の印（?v=...）を付ける。
# GitHub Pages はファイルを10分ほどブラウザに残すので、印を変えて、新しい版を確実に読ませる。
# 使い方: python3 tools/stamp.py   （印は日時。タイトル画面の右下にも出る）
import datetime, json, os, re, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
v = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9))).strftime('%m%d-%H%M')
files = sorted(['js/' + f for f in os.listdir(root / 'js') if f.endswith('.js')] + ['vendor/three.module.js', 'vendor/three.core.js'])
imap = {'imports': {'./' + f: './' + f + '?v=' + v for f in files}}
block = (
    '<!-- stamp:start（tools/stamp.py が書きかえる） -->\n'
    f'<link rel="stylesheet" href="style.css?v={v}">\n'
    f'<script type="importmap">{json.dumps(imap, ensure_ascii=False)}</script>\n'
    '<!-- stamp:end -->'
)
p = root / 'index.html'
s = p.read_text(encoding='utf-8')
s = re.sub(r'<!-- stamp:start.*?<!-- stamp:end -->', lambda m: block, s, flags=re.S)
s = re.sub(r'<script type="module" src="js/main\.js[^"]*"></script>', f'<script type="module" src="js/main.js?v={v}"></script>', s)
s = re.sub(r'<div id="ver">[^<]*</div>', f'<div id="ver">v{v}</div>', s)
p.write_text(s, encoding='utf-8')
print('stamped', v)
