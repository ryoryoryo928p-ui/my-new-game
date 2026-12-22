// スキン（仲間から見える自分の姿）：髪型・服・帽子。色は、見分けるために人ごとの色のまま。
// そのブラウザに覚えておく。仲間から届く値は、必ず cleanSkin を通して使う。
export const PARTS = [
  { id: 'hair', name: '髪型', list: ['短い', '長い', 'おさげ'] },
  { id: 'clothes', name: '服', list: ['ふつう', '制服', 'ジャージ', 'パジャマ'] },
  { id: 'hat', name: '帽子', list: ['なし', '通学帽', 'ニット帽', 'キャップ'] },
];
const KEY = 'haikou-skin';
export const cleanSkin = (s) => PARTS.map((p, i) => { const n = Number(String(s ?? '')[i]); return n >= 0 && n < p.list.length ? n : 0; }).join('');
let mine = null;
export function mySkin() {
  if (mine === null) { try { mine = cleanSkin(localStorage.getItem(KEY)); } catch { mine = cleanSkin(''); } }
  return mine;
}
export function setMySkin(s) {
  mine = cleanSkin(s);
  try { localStorage.setItem(KEY, mine); } catch { /* 保存できないときは、この回だけ */ }
}

// 16×32 の人のドット絵。back：後ろ向き。down：倒れている。toolImg：もう片方の手の道具の絵
export function drawPerson(shirt, back, down, toolImg, skin) {
  const [hair, clothes, hat] = [...cleanSkin(skin)].map(Number);
  const c = document.createElement('canvas'); c.width = 16; c.height = 32;
  const g = c.getContext('2d');
  const px = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
  const H = '#1c1714', F = '#d9b38f';
  if (back) px(5, 1, 6, 8, H);                             // 後ろ向き：頭は髪だけ
  else {
    px(5, 1, 6, 3, H); px(5, 4, 6, 5, F);
    px(5, 4, 1, 2, H); px(10, 4, 1, 2, H);
    px(6, 6, 1, 1, '#111'); px(9, 6, 1, 1, '#111');        // 目
  }
  px(4, 9, 8, 10, shirt);
  px(2, 10, 2, 8, shirt); px(12, 10, 2, 8, shirt);
  px(2, 18, 2, 2, F); px(12, 18, 2, 2, F);
  let pants = '#2a2d35';
  if (clothes === 1) {          // 制服：白いえりと、ひも
    if (back) px(5, 9, 6, 4, '#e8e6e0'); else { px(5, 9, 2, 3, '#e8e6e0'); px(9, 9, 2, 3, '#e8e6e0'); px(7, 11, 2, 3, '#a01820'); }
    pants = '#1c2038';
  } else if (clothes === 2) {   // ジャージ：白い線
    px(2, 10, 1, 8, '#eee'); px(13, 10, 1, 8, '#eee'); if (!back) px(8, 9, 1, 10, '#ddd');
    pants = shirt;
  } else if (clothes === 3) {   // パジャマ：水玉
    for (const [x, y] of [[5, 10], [9, 11], [6, 14], [10, 15], [5, 17], [8, 17], [2, 13], [13, 14], [5, 22], [10, 24], [6, 26]]) if (y < 19) px(x, y, 1, 1, '#f4f0d8');
    pants = shirt;
  }
  px(13, 16, 3, 3, '#555'); px(15, 16, 1, 3, '#ffe9a8');   // 手の懐中電灯
  if (toolImg) g.drawImage(toolImg, 0, 0, toolImg.width, toolImg.height, -1, 12, Math.min(8, toolImg.width * 0.62), Math.min(9, toolImg.height * 0.62));
  px(4, 19, 8, 9, pants);
  px(7, 21, 2, 7, '#0007');
  if (clothes === 2) { px(4, 19, 1, 9, '#eee'); px(11, 19, 1, 9, '#eee'); }
  if (clothes === 3) for (const [x, y] of [[5, 21], [10, 23], [6, 26], [9, 20]]) px(x, y, 1, 1, '#f4f0d8');
  px(4, 28, 3, 3, '#111'); px(9, 28, 3, 3, '#111');
  g.fillStyle = '#0004'; g.fillRect(4, 9, 1, 10);
  // 髪型
  if (hair === 1) { px(4, 2, 1, 11, H); px(11, 2, 1, 11, H); if (back) px(4, 2, 8, 11, H); }
  if (hair === 2) { for (const x of [3, 11]) { px(x, 5, 2, 7, H); px(x, 9, 2, 1, '#a01820'); } }
  // 帽子
  if (hat === 1) { px(5, 0, 6, 3, '#e8c020'); px(3, 3, 10, 1, '#e8c020'); px(5, 2, 6, 1, '#b08c10'); }
  if (hat === 2) { px(5, 0, 6, 4, '#a02830'); px(7, 0, 2, 1, '#eee'); px(5, 3, 6, 1, '#702028'); }
  if (hat === 3) { px(5, 0, 6, 3, '#2c4a90'); if (back) px(6, 2, 4, 1, '#0008'); else px(4, 3, 8, 1, '#1c2e60'); }
  if (down) { g.globalCompositeOperation = 'source-atop'; g.fillStyle = '#0006'; g.fillRect(0, 0, 16, 32); }
  return c;
}
