// マルチで使う自分の名前。そのブラウザに覚えておく。仲間から届く名前は、必ず cleanName を通して使う。
const KEY = 'haikou-name';
export const NAME_MAX = 8;
export const cleanName = (s) => [...String(s ?? '').replace(/[<>&"'`\u0000-\u001f\u007f]/g, '')].slice(0, NAME_MAX).join('').trim();
let mine = null;
export function myName() {
  if (mine === null) { try { mine = cleanName(localStorage.getItem(KEY)); } catch { mine = ''; } }
  return mine;
}
export function setMyName(s) {
  mine = cleanName(s);
  try { localStorage.setItem(KEY, mine); } catch { /* 保存できないときは、この回だけ */ }
}
