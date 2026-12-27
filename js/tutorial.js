// 始めの「目的」の説明と、手を動かすチュートリアル。どちらも飛ばせる。
// 一度見たら次からは出ない（止めた画面の「目的とチュートリアル」で、もう一度見られる）。
import * as KB from './keys.js';
const KEY = 'mayoibito-tut';
const $ = (id) => document.getElementById(id);
export const seenTutorial = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } };
const mark = () => { try { localStorage.setItem(KEY, '1'); } catch { /* 保存できないブラウザでも遊べる */ } };

// hooks: { state(): {x,z,yaw,torch,doors,map}, onCard(open), onSteps(on), close() }
export function createTutorial(touch, hooks) {
  const card = $('tut'), box = $('tutstep');
  let step = -1, base = null, last = null, sum = 0, doneT = 0;
  const STEPS = [
    { text: () => (touch ? '画面の左側をなぞって、歩いてみよう' : `${['forward', 'left', 'back', 'right'].map((k) => KB.first(k)).join(' ')} で歩いてみよう（${KB.first('run')} で走る）`), check: (s) => { sum += Math.hypot(s.x - last.x, s.z - last.z); return sum > 3; } },
    { text: () => (touch ? '画面の右側をなぞって、見回してみよう' : 'マウスを動かして、見回してみよう'), check: (s) => { sum += Math.abs(s.yaw - last.yaw); return sum > 2.5; } },
    { text: () => (touch ? '🔦 を押して、懐中電灯を消してつけよう（光で影法師を消せる）' : `${KB.first('torch')} か左クリックで、懐中電灯を消してつけよう（光で影法師を消せる）`), check: (s) => { if (s.torch !== last.torch) sum++; return sum >= 2; } },
    { text: () => (touch ? '戸の前で「開ける」を押してみよう' : `戸の前で ${KB.first('use')} を押して、開けてみよう`), check: (s) => s.doors !== base.doors },
    { text: () => (touch ? '「地図」を押して、地図を大きくしてみよう' : `${KB.first('map')} で地図を大きくしてみよう`), check: (s) => s.map !== base.map },
  ];
  function show() {
    step = -1; box.style.display = 'none';
    document.body.classList.add('tutcard'); hooks.onCard(true);
  }
  function finish() {
    const was = step >= 0; step = -1; box.style.display = 'none'; mark();
    if (was) hooks.onSteps(false);
  }
  function setStep(n) {
    step = n; sum = 0; base = last = hooks.state();
    box.style.display = 'flex'; box.classList.remove('ok');
    $('tuttext').textContent = `${n + 1}/${STEPS.length}　${STEPS[n].text()}`;
  }
  const hide = () => { document.body.classList.remove('tutcard'); mark(); hooks.onCard(false); };
  $('tut-start').onclick = (e) => { e.stopPropagation(); hide(); hooks.close(); hooks.onSteps(true); setStep(0); };
  $('tut-skip').onclick = (e) => { e.stopPropagation(); hide(); hooks.close(); };
  $('tut-end').onclick = (e) => { e.stopPropagation(); finish(); };
  for (const el of [card, box]) el.addEventListener('pointerdown', (e) => e.stopPropagation());
  card.addEventListener('click', (e) => e.stopPropagation());
  box.addEventListener('mousedown', (e) => e.stopPropagation());
  function update(dt, playing) {
    if (step < 0 || !playing) return;
    if (doneT > 0) { if ((doneT -= dt) <= 0) finish(); return; }
    const s = hooks.state();
    const ok = STEPS[step].check(s); last = s;
    if (!ok) return;
    if (step + 1 < STEPS.length) setStep(step + 1);
    else { doneT = 4; box.classList.add('ok'); $('tuttext').textContent = '準備OK！　鍵を探して、下足室から脱出しよう'; }
  }
  return { show, update, running: () => step >= 0 };
}
