// キー配置：どの操作にどのキーを使うか。ひとり2つまで割り当てられて、そのブラウザに保存される。
// ゲームの中では、キーの名前（'KeyE' など）を直接見ずに、is(code, 'use') のように「操作の名前」で調べる。
const STORE = 'haikou-keys-v1';

// ctx が同じ操作どうしで、同じキーが重ならないようにする（'fly' は、飛んでいる間だけ使うので別あつかい）
export const ACTIONS = [
  { id: 'forward', group: '移動', label: '前へ', def: ['KeyW', 'ArrowUp'] },
  { id: 'back', group: '移動', label: 'うしろへ', def: ['KeyS', 'ArrowDown'] },
  { id: 'left', group: '移動', label: '左へ', def: ['KeyA', 'ArrowLeft'] },
  { id: 'right', group: '移動', label: '右へ', def: ['KeyD', 'ArrowRight'] },
  { id: 'run', group: '移動', label: '走る', def: ['ShiftLeft', 'ShiftRight'] },
  { id: 'use', group: '操作', label: '調べる・開ける・隠れる（助け起こすは長押し）', def: ['KeyE', ''] },
  { id: 'exit', group: '操作', label: 'ロッカーから出る', def: ['Space', ''] },
  { id: 'tool', group: '操作', label: '箱でもらった道具を使う（右クリックでも使える）', def: ['KeyQ', ''] },
  { id: 'give', group: '操作', label: '近くの仲間に電池をわたす（マルチ）', def: ['KeyG', ''] },
  { id: 'torch', group: '操作', label: '懐中電灯のオン／オフ', def: ['KeyF', ''] },
  { id: 'map', group: '操作', label: '地図（小 → 大 → 消す）', def: ['KeyM', ''] },
  { id: 'mute', group: '操作', label: '音のオン／オフ', def: ['KeyV', ''] },
  { id: 'dev', group: '開発者モード', label: '開発者モードを開く', def: ['KeyP', ''] },
  { id: 'flyUp', group: '開発者モード', ctx: 'fly', label: '飛んでいる間：上へ', def: ['Space', ''] },
  { id: 'flyDown', group: '開発者モード', ctx: 'fly', label: '飛んでいる間：下へ', def: ['KeyC', ''] },
];
const BY_ID = Object.fromEntries(ACTIONS.map((a) => [a.id, a]));
const ctxOf = (a) => a.ctx || 'play';

let bind = {};
const opts = { clickTorch: true };
const listeners = new Set();

function defaults() { return Object.fromEntries(ACTIONS.map((a) => [a.id, [...a.def]])); }
function load() {
  bind = defaults();
  try {
    const d = JSON.parse(localStorage.getItem(STORE) || 'null');
    if (d && d.bind) for (const a of ACTIONS) { const v = d.bind[a.id]; if (Array.isArray(v)) bind[a.id] = [String(v[0] || ''), String(v[1] || '')]; }
    if (d && typeof d.clickTorch === 'boolean') opts.clickTorch = d.clickTorch;
  } catch { /* 保存できない画面では、毎回はじめの配置になる */ }
}
function save() {
  try { localStorage.setItem(STORE, JSON.stringify({ bind, clickTorch: opts.clickTorch })); } catch { /* 保存できない */ }
  listeners.forEach((f) => f());
}
load();

export const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
export const getBind = (id) => bind[id];
export const options = opts;
export function setClickTorch(v) { opts.clickTorch = !!v; save(); }

export const is = (code, id) => !!code && bind[id].includes(code);            // このキーは、その操作か
export const down = (held, id) => bind[id].some((c) => c && held.has(c));      // いま押されているか
// 画面に出す、キーの名前
export function label(code) {
  if (!code) return '';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return 'テンキー' + code.slice(6);
  return ({ Space: 'Space', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', ShiftLeft: '左Shift', ShiftRight: '右Shift', ControlLeft: '左Ctrl', ControlRight: '右Ctrl', AltLeft: '左Alt', AltRight: '右Alt', Enter: 'Enter', Backspace: 'Backspace', Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']', Minus: '-', Equal: '=', Backquote: '`', Backslash: '\\' })[code] || code;
}
export const names = (id) => bind[id].filter(Boolean).map(label);
export const first = (id) => names(id)[0] || '（なし）';

// キーを割りあてる。同じ操作のグループですでに使われていたら、そちらから外す。外した操作の名前を返す
export function assign(id, slot, code) {
  const me = BY_ID[id], removed = [];
  for (const a of ACTIONS) {
    if (ctxOf(a) !== ctxOf(me)) continue;
    bind[a.id] = bind[a.id].map((c, i) => {
      if (c !== code || (a.id === id && i === slot)) return c;
      if (a.id !== id) removed.push(a.label);
      return '';
    });
  }
  bind[id][slot] = code;
  save();
  return removed;
}
export function clear(id, slot) { bind[id][slot] = ''; save(); }
export function resetAll() { bind = defaults(); opts.clickTorch = true; save(); }

// 画面の下に出す、操作の一覧
export function hintLine() {
  const mv = ['forward', 'left', 'back', 'right'].map((i) => names(i)[0] || '?').join('');
  return `${mv} 移動 / マウス 見回し / ${first('run')} 走る / ${first('use')} 調べる・開ける・隠れる / ${opts.clickTorch ? '左クリック か ' : ''}${first('torch')} 懐中電灯 / ${first('use')}長押し 助け起こす / ${first('map')} 地図（小→大→消す） / ${first('mute')} 音 / ${first('dev')} 開発者モード / Esc 止める`;
}
