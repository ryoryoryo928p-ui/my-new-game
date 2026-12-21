// 設定画面：キー配置を変える（PCだけ）。タイトルと、ゲームを止めたときから開ける。
import { ACTIONS, getBind, label, assign, clear, resetAll, options, setClickTorch, subscribe } from './keys.js';

const $ = (id) => document.getElementById(id);
let capture = null;   // いま、キーが押されるのを待っている { id, slot }
let msg = '';
let onClose = null;

function render() {
  const box = $('settings-body');
  let html = '', group = '';
  for (const a of ACTIONS) {
    if (a.group !== group) { group = a.group; html += `<h3>${group}</h3>`; }
    const b = getBind(a.id);
    html += `<div class="krow"><span>${a.label}</span>` + [0, 1].map((i) => {
      const waiting = capture && capture.id === a.id && capture.slot === i;
      return `<button class="kbtn${waiting ? ' wait' : ''}${b[i] ? '' : ' empty'}" data-id="${a.id}" data-slot="${i}">${waiting ? 'キーを押す…' : (b[i] ? label(b[i]) : '—')}</button>`;
    }).join('') + '</div>';
  }
  html += `<label class="kchk"><input type="checkbox" id="k-click" ${options.clickTorch ? 'checked' : ''}> 左クリックで懐中電灯をオン／オフ</label>`;
  box.innerHTML = html;
  box.querySelectorAll('.kbtn').forEach((el) => { el.onclick = () => { capture = { id: el.dataset.id, slot: +el.dataset.slot }; msg = 'キーを押してな（Esc でやめる、Backspace で空にする）'; render(); }; });
  $('k-click').onchange = (e) => setClickTorch(e.target.checked);
  $('settings-msg').textContent = msg;
}

function onKey(e) {
  if (!capture) return;
  e.preventDefault(); e.stopImmediatePropagation();
  if (e.code === 'Escape') { capture = null; msg = ''; render(); return; }
  if (e.code === 'Backspace' || e.code === 'Delete') { clear(capture.id, capture.slot); capture = null; msg = '空にした'; render(); return; }
  if (['MetaLeft', 'MetaRight', 'ContextMenu', 'Tab'].includes(e.code)) { msg = 'そのキーは使えない'; render(); return; }
  const removed = assign(capture.id, capture.slot, e.code);
  capture = null;
  msg = removed.length ? `「${removed.join('」「')}」から ${label(e.code)} を外した` : '';
  render();
}

export function initSettings() {
  const el = $('settings');
  if (!el || el.dataset.ready) return;
  el.dataset.ready = '1';
  el.innerHTML = '<div class="panel"><h2>キー配置</h2><div id="settings-body"></div><p id="settings-msg"></p><div class="srow"><button id="k-reset">はじめの配置にもどす</button><button id="k-close">とじる</button></div><p class="note">このブラウザに保存される。マウスの操作は、左クリックの使いみちだけ変えられる。</p></div>';
  addEventListener('keydown', onKey, true);
  $('k-reset').onclick = () => { resetAll(); capture = null; msg = 'はじめの配置にもどした'; render(); };
  $('k-close').onclick = closeSettings;
  el.addEventListener('pointerdown', (e) => e.stopPropagation());
  el.addEventListener('click', (e) => e.stopPropagation());
  subscribe(() => { if (document.body.classList.contains('settings')) render(); });
}
export function openSettings(cb) {
  initSettings();
  if (document.pointerLockElement) document.exitPointerLock();
  capture = null; msg = ''; onClose = cb || null; render();
  document.body.classList.add('settings');
}
export function closeSettings() {
  capture = null;
  document.body.classList.remove('settings');
  const f = onClose; onClose = null; f?.();
}
export const settingsOpen = () => document.body.classList.contains('settings');
