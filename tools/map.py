#!/usr/bin/env python3
"""data/school-*.json から、地図の資料 docs/map/index.html を作る。マップを変えたら、もう一度実行する。"""
import json, html, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
E = html.escape
S = 14   # 1マスの大きさ

# 部屋ごとの説明：置いてある物と、出る怪異
INFO = {
  'classroom': ('黒板、教卓、机5×5（ところどころ抜けている）、後ろの棚、ロッカー', ''),
  'staff': ('書類だらけの長机2列、戸棚、ロッカー', ''),
  'principal': ('机、ソファ。鍵つきの部屋', '安全（怪異は入れない）'),
  'entrance': ('出口のガラス戸、靴の入った下駄箱、すのこ、かさ立て、案内板、ロッカー', ''),
  'nurse': ('ベッド6台、衝立、長いす、丸テーブル、車いす、担架、薬品棚、身長計と体重計、視力検査表、打ちつけた外への扉', ''),
  'science': ('実験台6つと丸いす、標本の棚、戸棚、流し、掛け図', '人体模型（目を離すと近づく）'),
  'toilet': ('個室3つ、洗面台と鏡', '花子さん（1階か2階のどちらか、回ごと）'),
  'boys': ('個室2つ、小便器、洗面台と鏡', ''),
  'storage': ('段ボール。鍵つきの部屋', '安全（怪異は入れない）'),
  'cooking': ('調理台4つと丸いす、鍋の棚、冷蔵庫', ''),
  'lunch': ('大鍋、配ぜん台と食缶、ワゴン、流し台、食器の棚', ''),
  'gym': ('別棟。渡り廊下でつながる。舞台、バスケットゴール、とび箱とマットの山、ボール', ''),
  'library': ('本棚の迷路、落ちた本、ロッカー', ''),
  'music': ('グランドピアノ、大太鼓3つ、いすと譜面台、肖像画', 'ピアノ／動く肖像画（交代で）'),
  'broadcast': ('放送卓（西と東の廊下に放送）、レコード棚、機材ラック', ''),
  'art': ('作業台3つ、イーゼル、流し、画板の棚', '石こう像（見ていない間に顔が向く）'),
}
NOTE = {'1-3': '黒板に「かえれない」', '1-5': '黒板に「みんな　どこ」'}
FILL = {'classroom': '#3b4252', 'stairs': '#2b2f3a', 'principal': '#3d5a45', 'storage': '#3d5a45', 'toilet': '#4a3a4a'}

def floor(path, title):
    d = json.loads((root / path).read_text())
    rows = d['rows']; W, H = len(rows[0]), len(rows)
    rooms = {r['id']: r for r in d['rooms']}
    # 鍵と電池がある部屋
    marks = {}
    for f in ['data/school-1f.json', 'data/school-2f.json']:
        for it in json.loads((root / f).read_text()).get('items', []):
            for rid in it['in']:
                if rid in rooms:
                    m = '鍵' if it['type'] == 'key' else '電'
                    marks.setdefault(rid, []).append((m, it['name']))
    out = [f'<svg viewBox="0 0 {W*S} {H*S}" role="img" aria-label="{title}の地図">']
    for y, row in enumerate(rows):
        for x, c in enumerate(row):
            col = {'#': None, 'W': '#6f8fb8', 'D': '#c89b5a', 'L': '#d9534f', 'E': '#5ec27a'}.get(c, '#232733')
            if col: out.append(f'<rect x="{x*S}" y="{y*S}" width="{S}" height="{S}" fill="{col}"/>')
    for r in d['rooms']:
        out.append(f'<rect x="{r["x"]*S}" y="{r["y"]*S}" width="{r["w"]*S}" height="{r["h"]*S}" fill="{FILL.get(r["type"], "#343a4a")}"/>')
    for r in d['rooms']:
        if r['type'] == 'library':
            for j, row in enumerate(r['shelves']):
                out += [f'<rect x="{(r["x"]+i)*S}" y="{(r["y"]+j)*S}" width="{S}" height="{S}" fill="#6a5238"/>' for i, ch in enumerate(row) if ch == '=']
    for s in d.get('stairs', []):
        for k in range(s['h']):
            out.append(f'<rect x="{s["x"]*S}" y="{(s["y"]+k)*S+3}" width="{s["w"]*S}" height="{S-6}" fill="#8a8f9c"/>')
    for h in d.get('hides', []):
        out.append(f'<rect x="{h["x"]*S-5}" y="{h["y"]*S-5}" width="10" height="10" fill="#4fc3d9"><title>ロッカー（隠れられる）</title></rect>')
    for r in d['rooms']:
        cx, cy = (r['x'] + r['w'] / 2) * S, (r['y'] + r['h'] / 2) * S
        name = '階段' if r['type'] == 'stairs' else r['name']
        out.append(f'<text x="{cx}" y="{cy}" class="n">{E(name)}</text>')
        ms = sorted({m for m, _ in marks.get(r['id'], [])}, reverse=True)
        for i, m in enumerate(ms):
            mx = cx + (i - (len(ms) - 1) / 2) * 20
            out.append(f'<circle cx="{mx}" cy="{cy+17}" r="8" fill="{"#e8c04a" if m == "鍵" else "#8fd17a"}"/><text x="{mx}" y="{cy+17}" class="m">{m}</text>')
    if W > 60:
        mid = 49 * S
        out.append(f'<text x="{24*S}" y="{15.5*S}" class="n">西館</text><text x="{73*S}" y="{15.5*S}" class="n">東館</text><text x="{mid}" y="{15.5*S}" class="n">{"渡り廊下" if title == "2階" else "中庭（通れない）"}</text>')
        if title == '1階': out.append(f'<text x="{93.5*S}" y="{30*S}" class="n">渡り廊下</text>')
    if 'P' in ''.join(rows):
        y = next(i for i, r in enumerate(rows) if 'P' in r); x = rows[y].index('P')
        out.append(f'<circle cx="{(x+.5)*S}" cy="{(y+.5)*S}" r="7" fill="#fff"/><text x="{(x+.5)*S}" y="{(y+.5)*S+19}" class="n">スタート</text>')
    out.append('</svg>')
    table = ['<table><tr><th>部屋</th><th>置いてある物</th><th>怪異・特徴</th><th>見つかる物</th></tr>']
    for r in d['rooms']:
        if r['type'] == 'stairs': continue
        things, kaii = INFO.get(r['type'], ('', ''))
        if r.get('boys'): what, kaii = INFO['boys'][0], ''
        if r['id'] == 'toilet2': kaii = '花子さん（1階か2階のどちらか、回ごと）'
        kaii = '　'.join(x for x in (kaii, NOTE.get(r['id'], '')) if x)
        found = '、'.join(dict.fromkeys(n for _, n in marks.get(r['id'], [])))
        table.append(f'<tr><td>{E(r["name"])}</td><td>{E(things)}</td><td>{E(kaii) or "—"}</td><td>{E(found) or "—"}</td></tr>')
    table.append('</table>')
    return f'<h2>{title}</h2><div class="scroll">{"".join(out)}</div><div class="scroll">{"".join(table)}</div>'

page = f'''<!DOCTYPE html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>迷い人 廃校の地図</title>
<style>
body{{margin:0;padding:20px;background:#14161d;color:#e6e6ea;font:14px/1.6 system-ui,sans-serif}}
main{{max-width:960px;margin:auto}} h1{{font-size:22px;margin:0 0 4px}} h2{{font-size:18px;margin:28px 0 8px}}
.scroll{{overflow-x:auto;margin-bottom:12px}} svg{{display:block;width:100%;min-width:760px;background:#0b0c10}}
.n{{fill:#fff;font-size:13px;text-anchor:middle;dominant-baseline:middle;paint-order:stroke;stroke:#000;stroke-width:3px}}
.m{{fill:#111;font-size:11px;font-weight:700;text-anchor:middle;dominant-baseline:central}}
table{{border-collapse:collapse;width:100%;min-width:640px}} th,td{{border:1px solid #333948;padding:5px 8px;text-align:left;vertical-align:top}} th{{background:#232733}} td:first-child{{white-space:nowrap}}
.key span{{display:inline-block;margin-right:14px}} .key i{{display:inline-block;width:11px;height:11px;margin-right:4px;vertical-align:-1px}}
</style></head><body><main>
<h1>迷い人：廃校の地図</h1>
<p>上が北。「鍵」「電」の印は、その部屋に出ることがある物（置き場所は毎回変わる）。</p>
<p class="key"><span><i style="background:#c89b5a"></i>引き戸</span><span><i style="background:#d9534f"></i>鍵のかかる戸</span><span><i style="background:#5ec27a"></i>出口</span><span><i style="background:#4fc3d9"></i>ロッカー</span><span><i style="background:#6f8fb8"></i>窓</span><span><i style="background:#3d5a45"></i>怪異が入れない部屋</span></p>
{floor('data/school-1f.json', '1階')}
{floor('data/school-2f.json', '2階')}
<h2>校内を動く怪異</h2>
<ul><li>影法師：1階と2階のどこでも。扉は開けられない。</li><li>鏡：廊下の西か東のつきあたり（1階か2階、回ごと）に大鏡。だれかそっくりの偽物が出てきて、近づかれるとハートが1つ減る。3回たたいて割ると消える。</li><li>二宮金次郎像：1階の廊下を歩く。止まっていれば通り過ぎる。</li><li>花子さん（呪いの日記）：日記を使うと校内を追ってくる。</li><li>徘徊する花子さん：2人以上のマルチで、花子さんがいる回の女子トイレ（1階か2階）で見つけると始まる。捕まるとトイレに閉じ込められる。</li></ul>
<h2>鍵と出口の順番</h2>
<p>渡り廊下で東館へ行き、2階で校長室の鍵を見つける → 西館の校長室で玄関の鍵 → 下足室から脱出。倉庫の鍵は1階で、倉庫には電池がある。</p>
</main></body></html>
'''
(root / 'docs/map').mkdir(parents=True, exist_ok=True)
(root / 'docs/map/index.html').write_text(page)
print('wrote docs/map/index.html')
