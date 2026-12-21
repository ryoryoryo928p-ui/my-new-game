// タイトル画面：ロゴ → ソロ／マルチ／スキン → ステージ選択。選んだら { mode, stage } を返す。
import { STAGES } from './stages.js';
import * as SND from './sound.js';
import { netAvailable, hostRoom, joinRoom, cleanCode } from './net.js';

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
    $('m-solo').onclick = () => { stageMode = 'solo'; $('st-msg').textContent = ''; show('s-stage'); };
    $('m-multi').classList.remove('dim');
    $('m-multi').onclick = () => {
      $('mu-msg').innerHTML = netAvailable() ? '' : 'この画面では、マルチの通信が使えない。<br><a href="https://ryoryoryo928p-ui.github.io/my-new-game/" target="_blank" rel="noopener">GitHubのページ</a>で開いてな';
      show('s-multi');
    };
    let stageMode = 'solo';
    $('mu-host').onclick = () => { if (!netAvailable()) return soon($('mu-host')); stageMode = 'host'; $('st-msg').textContent = ''; show('s-stage'); };
    $('mu-join').onclick = () => { if (!netAvailable()) return soon($('mu-join')); $('j-msg').textContent = ''; show('s-join'); setTimeout(() => $('code').focus(), 50); };
    let busy = false;
    const join = async () => {
      const code = cleanCode($('code').value);
      if (code.length !== 4 || busy) { soon($('j-go')); return; }
      busy = true; $('j-msg').textContent = 'つないでいる……';
      try {
        const { net, welcome } = await joinRoom(code);
        const st = STAGES.find(s => s.id === welcome.stage);
        if (!st) { net.close(); throw new Error('stage'); }
        done({ mode: 'guest', stage: st, map: maps[st.id] || fetch(st.map).then(r => r.json()), net, welcome });
      } catch (e) {
        const why = e.message;
        $('j-msg').textContent = why === 'notfound' ? 'その部屋が見つからない' : why === 'full' ? '部屋がいっぱい（4人まで）' : why === 'timeout' ? 'つながらなかった。もう一回ためしてな' : 'つながらなかった（' + why + '）';
      }
      busy = false;
    };
    $('j-go').onclick = join;
    $('code').addEventListener('input', () => { $('code').value = cleanCode($('code').value); });
    $('code').addEventListener('keydown', (e) => { if (e.key === 'Enter') join(); e.stopPropagation(); });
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
        if (stageMode === 'solo') { done({ mode: 'solo', stage: s, map: maps[s.id] }); return; }
        if (busy) return;
        busy = true; $('st-msg').textContent = '部屋を作っている……';
        hostRoom().then((net) => done({ mode: 'host', stage: s, map: maps[s.id], net }))
          .catch((e) => { busy = false; $('st-msg').textContent = '部屋を作れなかった（' + (e.type || e.message) + '）'; });
      };
      list.appendChild(b);
    });
    $('st-back').onclick = () => show(stageMode === 'host' ? 's-multi' : 's-menu');
    document.querySelectorAll('#start .back[data-to]').forEach(el => { el.onclick = () => show(el.dataset.to); });

    // Esc で一つ戻る
    const onKey = (e) => {
      if (!document.body.classList.contains('title')) return;
      if (e.code !== 'Escape') return;
      const on = document.querySelector('#start .scr.on .back');
      if (on) on.click();
    };
    addEventListener('keydown', onKey);
  });
}
