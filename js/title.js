// タイトル画面：ロゴ → ソロ／マルチ／スキン → ステージ選択。選んだら { mode, stage } を返す。
import { STAGES } from './stages.js';
import * as SND from './sound.js';

const $ = (id) => document.getElementById(id);

export function runTitle({ canContinue }) {
  const maps = {};   // 選ぶ前にマップを読み込んでおく（選んですぐ始められるように）
  STAGES.filter(s => s.ready).forEach(s => { maps[s.id] = fetch(s.map).then(r => r.json()); });

  return new Promise((resolve) => {
    const show = (id) => {
      document.querySelectorAll('#start .scr').forEach(el => el.classList.toggle('on', el.id === id));
    };
    const soon = (el) => {
      el.classList.add('shake');
      const t = el.querySelector('small');
      if (t) { t.textContent = '準備中'; }
      setTimeout(() => el.classList.remove('shake'), 400);
    };
    const done = (v) => { SND.initSound(); resolve(v); };

    // ロゴ：どこかを押すとメニューへ
    show('s-logo');
    $('s-logo').onclick = () => { SND.initSound(); show('s-menu'); };

    // メニュー
    $('m-cont').style.display = canContinue ? '' : 'none';
    $('m-cont').onclick = () => done({ mode: 'continue' });
    $('m-solo').onclick = () => show('s-stage');
    $('m-multi').onclick = (e) => soon(e.currentTarget);
    $('m-skin').onclick = (e) => soon(e.currentTarget);

    // ステージ選択
    const list = $('stagelist');
    list.innerHTML = '';
    STAGES.forEach((s) => {
      const b = document.createElement('button');
      b.className = 'stage' + (s.ready ? '' : ' locked');
      b.innerHTML = `<span>${s.name}</span><small>${s.sub}</small>`;
      b.onclick = () => {
        if (!s.ready) { soon(b); return; }
        done({ mode: 'solo', stage: s, map: maps[s.id] });
      };
      list.appendChild(b);
    });
    $('st-back').onclick = () => show('s-menu');
    document.querySelectorAll('#start .back').forEach(el => { if (el.id !== 'st-back') el.onclick = () => show('s-menu'); });

    // Esc で一つ戻る
    const onKey = (e) => {
      if (!document.body.classList.contains('title')) return;
      if (e.code === 'Escape' && $('s-stage').classList.contains('on')) show('s-menu');
    };
    addEventListener('keydown', onKey);
  });
}
