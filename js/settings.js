// 設定画面：キー配置を変える（PCだけ）。タイトルと、ゲームを止めたときから開ける。
import { prefs, setPref, resetPrefs } from './prefs.js';
import { ACTIONS, getBind, label, assign, clear, resetAll, options, setClickTorch, subscribe } from './keys.js';

const $ = (id) => document.getElementById(id);
let capture = null;   // いま、キーが押されるのを待っている { id, slot }
let msg = '';
let onClose = null;

// つまみの一覧：[名前, 表示, 最小, 最大, きざみ, 値の見せ方]
const pct = (v) => Math.round(v * 100) + '%';
const SLIDERS = {
  '画面酔い対策': [['shake', '画面の揺れ', 0, 1, 0.25, (v) => (v ? pct(v) : 'なし')], ['fov', '視野の広さ', 55, 90, 1, (v) => v], ['sens', '視点の速さ', 0.3, 2, 0.1, pct]],
  '明るさ': [['bright', '全体の明るさ', 0.6, 2, 0.1, pct]],
  '音': [['vol', '全体の音量', 0, 1, 0.1, pct], ['volKaii', '怪異・ピアノ', 0, 1, 0.1, pct], ['volStep', '足音', 0, 1, 0.1, pct], ['volSe', '扉や道具', 0, 1, 0.1, pct], ['volAmb', '環境音', 0, 1, 0.1, pct]],
};
function sliders() {
  let html = '';
  for (const [title, rows] of Object.entries(SLIDERS)) {
    html += `<h3>${title}</h3>` + rows.map(([k, name, min, max, step, show]) => `<label class="krow"><span>${name}</span><input type="range" data-pref="${k}" min="${min}" max="${max}" step="${step}" value="${prefs[k]}"><em>${show(prefs[k])}</em></label>`).join('');
    if (title === '画面酔い対策') html += `<label class="kchk"><input type="checkbox" data-check="dot" ${prefs.dot ? 'checked' : ''}> 画面の真ん中に点を出す</label><label class="kchk"><input type="checkbox" data-check="smooth" ${prefs.smooth ? 'checked' : ''}> くっきり表示（ざらつきを減らす。少し重くなる）</label>`;
  }
  return html;
}
function render() {
  const box = $('settings-body');
  let html = sliders(), group = '';
  const touch = document.body.classList.contains('touch');
  if (!touch) html += '<h2 class="sub">キー配置</h2>';
  for (const a of touch ? [] : ACTIONS) {
    if (a.group !== group) { group = a.group; html += `<h3>${group}</h3>`; }
    const b = getBind(a.id);
    html += `<div class="krow"><span>${a.label}</span>` + [0, 1].map((i) => {
      const waiting = capture && capture.id === a.id && capture.slot === i;
      return `<button class="kbtn${waiting ? ' wait' : ''}${b[i] ? '' : ' empty'}" data-id="${a.id}" data-slot="${i}">${waiting ? 'キーを押す…' : (b[i] ? label(b[i]) : '—')}</button>`;
    }).join('') + '</div>';
  }
  if (!touch) html += `<label class="kchk"><input type="checkbox" id="k-click" ${options.clickTorch ? 'checked' : ''}> 左クリックで懐中電灯をオン／オフ</label>`;
  box.innerHTML = html;
  box.querySelectorAll('.kbtn').forEach((el) => { el.onclick = () => { capture = { id: el.dataset.id, slot: +el.dataset.slot }; msg = 'キーを押してな（Esc でやめる、Backspace で空にする）'; render(); }; });
  if (!touch) $('k-click').onchange = (e) => setClickTorch(e.target.checked);
  box.querySelectorAll('[data-pref]').forEach((el) => { el.oninput = () => { const k = el.dataset.pref; setPref(k, +el.value); const row = Object.values(SLIDERS).flat().find((r) => r[0] === k); el.nextElementSibling.textContent = row[5](prefs[k]); }; });
  box.querySelectorAll('[data-check]').forEach((el) => { el.onchange = () => { setPref(el.dataset.check, el.checked); if (el.dataset.check === 'smooth') dispatchEvent(new Event('resize')); }; });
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
  el.innerHTML = '<div class="panel"><h2>設定</h2><div id="settings-body"></div><p id="settings-msg"></p><div class="srow"><button id="k-reset">はじめの設定にもどす</button><button id="k-close">とじる</button></div><p class="note">このブラウザに保存される。</p></div>';
  addEventListener('keydown', onKey, true);
  $('k-reset').onclick = () => { resetAll(); resetPrefs(); dispatchEvent(new Event('resize')); capture = null; msg = 'はじめの設定にもどした'; render(); };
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
