// 見え方と音の設定。このブラウザに保存する。
const KEY = 'mayoibito-prefs';
export const DEFAULTS = {
  shake: 0,        // 画面の揺れ（0＝なし、1＝いちばん強い）。酔いやすいので、はじめは切ってある
  fov: 70,         // 視野の広さ（たて。度）
  sens: 1,         // 視点の速さ
  dot: true,       // 画面の真ん中の点（酔いにくくなる）
  smooth: false,   // くっきり表示（ドットのざらつきを減らす）
  bright: 1,       // 明るさ
  vol: 1, volStep: 1, volKaii: 1, volSe: 1, volAmb: 1,
};
export const prefs = { ...DEFAULTS };
try { const s = JSON.parse(localStorage.getItem(KEY) || '{}'); for (const k in DEFAULTS) if (typeof s[k] === typeof DEFAULTS[k]) prefs[k] = s[k]; } catch { /* 保存できないブラウザでも遊べる */ }
const subs = new Set();
export function onPrefs(f) { subs.add(f); f(prefs); }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* なにもしない */ } subs.forEach((f) => f(prefs)); };
export function setPref(k, v) { prefs[k] = v; save(); }
export function resetPrefs() { Object.assign(prefs, DEFAULTS); save(); }
