// 花子さんを封じるノックの画面。4つのボタンが順番に光るので、覚えて同じ順に押す。
// 3回つづけて成功すると封印。光る数は 4 → 5 → 6。まちがえると最初から。
// 画面を出している間は動けない。このファイルは画面だけで、世界への影響は send() で親に伝える。
import * as SND from './sound.js';

const LENGTHS = [4, 5, 6];

export function createKnock({ send, onClose }) {
  const el = document.createElement('div'); el.id = 'knock';
  el.innerHTML = `<div class="kn-box"><p class="kn-title">三番目の扉をノックする</p><p class="kn-step"></p>
    <div class="kn-pads">${[1, 2, 3, 4].map((n) => `<button data-n="${n - 1}">${n}</button>`).join('')}</div>
    <p class="kn-msg"></p><button class="kn-quit">やめる</button></div>`;
  document.body.appendChild(el);
  const pads = [...el.querySelectorAll('.kn-pads button')];
  const step = el.querySelector('.kn-step'), msg = el.querySelector('.kn-msg');
  const title = el.querySelector('.kn-title');
  let rescue = false, open = false, round = 0, seq = [], pos = 0, input = false, timers = [];

  const later = (ms, fn) => timers.push(setTimeout(fn, ms));
  const stop = () => { timers.forEach(clearTimeout); timers = []; pads.forEach((p) => p.classList.remove('lit')); };
  const light = (i, ms = 340) => { pads[i].classList.add('lit'); SND.knock(i); later(ms, () => pads[i].classList.remove('lit')); };

  function play() {
    stop(); input = false; pos = 0;
    seq = Array.from({ length: LENGTHS[round] }, () => Math.floor(Math.random() * 4));
    step.textContent = `${round + 1} / ${LENGTHS.length}`; msg.textContent = '光る順番を覚えて……';
    el.classList.add('watch');
    seq.forEach((n, i) => later(900 + i * 560, () => light(n)));
    later(900 + seq.length * 560, () => { input = true; el.classList.remove('watch'); msg.textContent = '同じ順番でノックする'; });
  }
  function press(i) {
    if (!open || !input) return;
    light(i, 180);
    if (seq[pos] !== i) {
      input = false; msg.textContent = rescue ? 'まちがえた……もう一度' : 'まちがえた……足音が近づいてくる'; send('fail');
      round = 0; later(1600, play); return;
    }
    if (++pos < seq.length) return;
    input = false;
    if (++round < LENGTHS.length) { msg.textContent = '……返事があった。もう一度'; send('round'); later(1000, play); }
    else { msg.textContent = rescue ? 'かぎの開く音がした' : '扉の向こうが、静かになった'; send('done'); later(900, close); }
  }
  // forRescue：閉じ込められた仲間を出すとき（邪魔は入らない）
  function show(forRescue = false) {
    if (open) return;
    rescue = forRescue; title.textContent = rescue ? '手前の扉をノックして、仲間を出す' : '三番目の扉をノックする';
    open = true; round = 0; el.classList.add('on'); document.body.classList.add('knocking'); send('start'); play();
  }
  function close() {
    if (!open) return;
    open = false; input = false; stop(); el.classList.remove('on'); document.body.classList.remove('knocking'); onClose?.();
  }
  pads.forEach((p, i) => p.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); press(i); }));
  el.querySelector('.kn-quit').addEventListener('click', (e) => { e.stopPropagation(); close(); });
  return { show, close, press, isOpen: () => open, get seq() { return seq.slice(); }, get ready() { return input; } };
}
