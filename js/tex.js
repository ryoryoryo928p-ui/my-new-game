// ドット絵のテクスチャを canvas で描く。どれも小さい絵を拡大して使う（NearestFilter）。
import * as THREE from '../vendor/three.module.js';

// 毎回同じ絵になるように、決まった種から乱数を作る
export function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function canvas(w, h, draw, seed = 1) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  draw(g, rng(seed), w, h);
  return c;
}

export function toTex(c, rx = 1, ry = 1) {
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.colorSpace = THREE.SRGBColorSpace;
  if (rx !== 1 || ry !== 1) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); }
  return t;
}

// 色をちょっとずつ散らして塗る
function speckle(g, r, x, y, w, h, base, amt, n) {
  g.fillStyle = base; g.fillRect(x, y, w, h);
  for (let i = 0; i < n; i++) {
    const v = (r() - 0.5) * amt;
    g.fillStyle = v > 0 ? `rgba(255,255,255,${v})` : `rgba(0,0,0,${-v})`;
    g.fillRect(x + Math.floor(r() * w), y + Math.floor(r() * h), 1, 1);
  }
}

function stains(g, r, x, y, w, h, n, col) {
  for (let i = 0; i < n; i++) {
    const sx = x + Math.floor(r() * w), sy = y + Math.floor(r() * h);
    const len = 2 + Math.floor(r() * 10);
    g.fillStyle = col;
    for (let k = 0; k < len; k++) g.fillRect(sx + Math.round((r() - 0.5) * 2), sy + k, 1, 1);
  }
}

// 壁（1m×3m の面に 32×96）。上は古いしっくい、下1mは緑の腰板
function wallLower(g, r) {
  speckle(g, r, 0, 64, 32, 32, '#4f5f53', 0.25, 160);
  g.fillStyle = '#3c473f'; g.fillRect(0, 63, 32, 2);   // 見切り
  g.fillStyle = '#2a2f2b'; g.fillRect(0, 92, 32, 4);   // 幅木
  for (let i = 0; i < 6; i++) { g.fillStyle = '#8a8676'; g.fillRect(Math.floor(r() * 30), 66 + Math.floor(r() * 24), 2, 1); } // はげ
}
export const wallCanvas = (seed) => canvas(32, 96, (g, r) => {
  speckle(g, r, 0, 0, 32, 64, '#a8a391', 0.22, 400);
  stains(g, r, 0, 0, 32, 60, 5, 'rgba(70,60,40,.35)');
  if (r() < 0.4) { g.fillStyle = 'rgba(40,35,25,.25)'; g.fillRect(0, 0, 32, 6 + Math.floor(r() * 6)); }
  wallLower(g, r);
}, seed);

export const windowCanvas = () => canvas(32, 96, (g, r) => {
  speckle(g, r, 0, 0, 32, 12, '#a8a391', 0.22, 60);
  wallLower(g, r);
  g.fillStyle = '#7d8288'; g.fillRect(0, 12, 32, 52);          // アルミの枠
  const glass = (x, y, w, h) => {
    const gr = g.createLinearGradient(0, y, 0, y + h);
    gr.addColorStop(0, '#1a2a4a'); gr.addColorStop(1, '#0a1224');
    g.fillStyle = gr; g.fillRect(x, y, w, h);
  };
  glass(2, 14, 13, 22); glass(17, 14, 13, 22); glass(2, 38, 13, 24); glass(17, 38, 13, 24);
  g.fillStyle = 'rgba(160,190,255,.18)'; // 月あかりの映りこみ
  for (let i = 0; i < 4; i++) g.fillRect(4 + i, 16 + i * 2, 1, 6);
  g.fillStyle = '#5e6268'; g.fillRect(15, 12, 2, 52); g.fillRect(0, 36, 32, 2);
  if (r() < 0.5) { g.strokeStyle = 'rgba(200,220,255,.35)'; g.beginPath(); g.moveTo(20, 40); g.lineTo(26, 48); g.lineTo(24, 58); g.stroke(); } // ひび
}, 7);
// 窓の光る部分（ガラスだけ少し青く光らせる）
export const windowGlow = () => canvas(32, 96, (g) => {
  g.fillStyle = '#000'; g.fillRect(0, 0, 32, 96);
  g.fillStyle = '#16264a'; g.fillRect(2, 14, 13, 22); g.fillRect(17, 14, 13, 22); g.fillRect(2, 38, 13, 24); g.fillRect(17, 38, 13, 24);
});

export const corridorFloor = () => canvas(32, 32, (g, r) => {
  speckle(g, r, 0, 0, 32, 32, '#6f746a', 0.2, 300);
  g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(0, 0, 32, 1); g.fillRect(0, 0, 1, 32);
  stains(g, r, 0, 0, 32, 28, 2, 'rgba(30,25,15,.3)');
}, 3);
export const woodFloor = () => canvas(32, 32, (g, r) => {
  for (let i = 0; i < 4; i++) {
    const c = ['#6b4a2e', '#5f4128', '#73502f', '#654529'][i];
    speckle(g, r, 0, i * 8, 32, 8, c, 0.25, 70);
    g.fillStyle = '#3a2615'; g.fillRect(0, i * 8 + 7, 32, 1);
    g.fillRect((i * 11 + 5) % 32, i * 8, 1, 7);
  }
}, 4);
export const tileFloor = () => canvas(32, 32, (g, r) => {
  speckle(g, r, 0, 0, 32, 32, '#8b8f8c', 0.2, 200);
  g.fillStyle = '#5b5f5c';
  for (let i = 0; i < 32; i += 8) { g.fillRect(i, 0, 1, 32); g.fillRect(0, i, 32, 1); }
}, 5);
export const concreteFloor = () => canvas(32, 32, (g, r) => {
  speckle(g, r, 0, 0, 32, 32, '#5d5c58', 0.3, 400);
  stains(g, r, 0, 0, 32, 28, 3, 'rgba(20,20,20,.3)');
}, 6);
export const ceilingCanvas = () => canvas(32, 32, (g, r) => {
  speckle(g, r, 0, 0, 32, 32, '#9c998c', 0.15, 120);
  g.fillStyle = 'rgba(0,0,0,.25)';
  for (let i = 0; i < 40; i++) g.fillRect(Math.floor(r() * 32), Math.floor(r() * 32), 1, 1);
  g.fillStyle = '#6e6b60'; g.fillRect(0, 0, 32, 1); g.fillRect(0, 0, 1, 32);
}, 8);

export const doorCanvas = (glass = false) => canvas(32, 64, (g, r) => {
  if (glass) {
    g.fillStyle = '#80868c'; g.fillRect(0, 0, 32, 64);
    g.fillStyle = '#0c1426'; g.fillRect(3, 3, 26, 58);
    g.fillStyle = 'rgba(160,190,255,.15)'; for (let i = 0; i < 5; i++) g.fillRect(6 + i, 8 + i * 3, 1, 10);
    g.fillStyle = '#c8b25a'; g.fillRect(26, 30, 2, 6); // 南京錠
    return;
  }
  speckle(g, r, 0, 0, 32, 64, '#7a5a38', 0.25, 250);
  g.fillStyle = '#4d3520'; g.fillRect(0, 0, 32, 2); g.fillRect(0, 62, 32, 2); g.fillRect(0, 0, 2, 64); g.fillRect(30, 0, 2, 64);
  g.fillStyle = '#3a2a1a'; g.fillRect(6, 8, 20, 18);
  g.fillStyle = '#142036'; g.fillRect(8, 10, 16, 14);           // 小窓
  g.fillStyle = '#2b2b2b'; g.fillRect(25, 34, 3, 6);            // 取っ手
  g.fillStyle = '#4d3520'; g.fillRect(4, 40, 24, 1); g.fillRect(4, 52, 24, 1);
}, 9);

// 黒板（4m×1.2m に 96×32）。チョークの落書き
export const boardCanvas = (seed, words) => canvas(96, 32, (g, r) => {
  speckle(g, r, 0, 0, 96, 32, '#1f3a2c', 0.15, 300);
  g.fillStyle = 'rgba(230,230,220,.08)';
  for (let i = 0; i < 12; i++) g.fillRect(Math.floor(r() * 90), Math.floor(r() * 30), 6 + Math.floor(r() * 10), 1); // 消し跡
  g.fillStyle = 'rgba(235,235,225,.75)';
  g.font = '8px sans-serif'; g.textBaseline = 'top';
  g.fillText('日直', 82, 4);
  g.fillText('月　日', 80, 14);
  if (words) { g.font = '11px sans-serif'; g.fillStyle = 'rgba(235,235,225,.6)'; g.fillText(words, 10 + Math.floor(r() * 20), 10); }
  g.fillStyle = '#6b5a3a'; g.fillRect(0, 30, 96, 2);
}, seed);

export const corkCanvas = (seed) => canvas(48, 24, (g, r) => {
  speckle(g, r, 0, 0, 48, 24, '#8a6a42', 0.3, 200);
  g.fillStyle = '#3d2c1a'; g.strokeStyle = '#3d2c1a'; g.strokeRect(0.5, 0.5, 47, 23);
  for (let i = 0; i < 5; i++) {
    const x = 3 + Math.floor(r() * 36), y = 2 + Math.floor(r() * 12);
    g.fillStyle = ['#cfc8b0', '#d8c9a0', '#b9c2c8', '#c9b0a8'][i % 4];
    g.fillRect(x, y, 8 + Math.floor(r() * 4), 9);
    g.fillStyle = 'rgba(0,0,0,.35)';
    for (let k = 0; k < 3; k++) g.fillRect(x + 1, y + 2 + k * 2, 5 + Math.floor(r() * 4), 1);
    g.fillStyle = '#b02020'; g.fillRect(x + 4, y, 1, 1);
  }
}, seed);

// 本棚（1マス分）：5段に、背の色と高さがばらばらの本。ところどころ抜けている
export const booksCanvas = (seed = 5) => canvas(24, 48, (g, r) => {
  g.fillStyle = '#2e1f13'; g.fillRect(0, 0, 24, 48);
  for (let k = 0; k < 5; k++) {
    const base = 9 + k * 9.4;
    g.fillStyle = '#120c08'; g.fillRect(1, Math.round(base) - 8, 22, 8);
    for (let x = 1; x < 23;) {
      const w = 1 + Math.floor(r() * 2), h = 4 + Math.floor(r() * 4);
      if (r() > 0.16) { g.fillStyle = ['#5a2626', '#2b3f56', '#38503a', '#6a5a34', '#4a3a52', '#7a7264', '#35302c'][Math.floor(r() * 7)]; g.fillRect(x, Math.round(base) - h, Math.min(w, 23 - x), h); }
      x += w;
    }
    g.fillStyle = '#4a3320'; g.fillRect(0, Math.round(base), 24, 1);
  }
}, seed);
// 音楽室の肖像画：名前のない作曲家たち。目だけが妙にはっきりしている
export const portraitCanvas = (seed) => canvas(16, 20, (g, r) => {
  g.fillStyle = '#5c4524'; g.fillRect(0, 0, 16, 20);
  g.fillStyle = '#1d1a16'; g.fillRect(1, 1, 14, 18);
  const hair = ['#b9b3a4', '#3a2a1c', '#6b6458', '#241c16'][seed % 4];
  g.fillStyle = hair; g.fillRect(4, 3, 8, 9); g.fillRect(3, 5, 10, 6);
  g.fillStyle = '#a89478'; g.fillRect(5, 5, 6, 7);
  g.fillStyle = '#e8e4d4'; g.fillRect(5, 7, 2, 1); g.fillRect(9, 7, 2, 1);
  g.fillStyle = '#0a0808'; g.fillRect(6 - (seed % 2), 7, 1, 1); g.fillRect(10 - (seed % 2), 7, 1, 1);
  g.fillStyle = '#5a3a30'; g.fillRect(7, 10, 2 + Math.floor(r() * 2), 1);
  g.fillStyle = '#2a2622'; g.fillRect(3, 13, 10, 6); g.fillStyle = '#cfc8b8'; g.fillRect(7, 13, 2, 3);
}, seed);

// 視力検査表：上ほど大きい「C」の輪
export const eyeChartCanvas = () => canvas(32, 64, (g) => {
  g.fillStyle = '#d8d4c4'; g.fillRect(0, 0, 32, 64);
  g.fillStyle = '#161616';
  [[10, 1], [7, 2], [5, 3], [3, 4], [2, 5]].reduce((y, [s, n], row) => {
    for (let i = 0; i < n; i++) {
      const x = Math.round((32 - n * (s + 2)) / 2) + i * (s + 2) + 1, t = Math.max(1, Math.round(s / 4));
      g.fillRect(x, y, s, s);
      g.fillStyle = '#d8d4c4'; g.fillRect(x + t, y + t, s - t * 2, s - t * 2);
      const d = (i + row) % 4, m = x + Math.floor((s - t) / 2), n2 = y + Math.floor((s - t) / 2);   // 切れ目の向き
      g.fillRect(d === 0 ? x + s - t : d === 1 ? x : m, d === 2 ? y : d === 3 ? y + s - t : n2, t, t);
      g.fillStyle = '#161616';
    }
    return y + s + 4;
  }, 5);
}, 3);
// はり紙（赤い太字）
export const noticeCanvas = (text) => canvas(64, 24, (g) => {
  g.fillStyle = '#d9d2bc'; g.fillRect(0, 0, 64, 24);
  g.fillStyle = '#8a1414'; g.font = 'bold 13px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 32, 13);
}, 7);

export const exitSignCanvas = () => canvas(24, 8, (g) => {
  g.fillStyle = '#1fa65a'; g.fillRect(0, 0, 24, 8);
  g.fillStyle = '#e8fff0'; g.fillRect(2, 1, 1, 1); g.fillRect(2, 2, 2, 2); g.fillRect(1, 3, 1, 1); g.fillRect(4, 3, 1, 1);
  g.fillRect(2, 4, 1, 2); g.fillRect(3, 5, 1, 2); g.fillRect(1, 6, 1, 1);
  g.fillStyle = '#e8fff0'; g.fillRect(6, 1, 4, 6); g.fillStyle = '#1fa65a'; g.fillRect(7, 2, 2, 4);
  g.fillStyle = '#e8fff0'; g.font = '6px sans-serif'; g.textBaseline = 'top'; g.fillText('非常口', 11, 1);
});

export const deskTop = () => canvas(16, 16, (g, r) => {
  speckle(g, r, 0, 0, 16, 16, '#a07a4a', 0.2, 60);
  g.fillStyle = 'rgba(40,30,20,.5)'; g.fillRect(3, 6, 5, 1); // 彫った傷
}, 11);

// 掃除用具ロッカーの扉（0.6m×1.85m に 16×48）
export const lockerCanvas = () => canvas(16, 48, (g, r) => {
  speckle(g, r, 0, 0, 16, 48, '#7d8a92', 0.2, 120);
  g.fillStyle = '#56626a'; g.fillRect(0, 0, 16, 1); g.fillRect(0, 47, 16, 1); g.fillRect(0, 0, 1, 48); g.fillRect(15, 0, 1, 48);
  g.fillStyle = '#1a1e22';
  for (let i = 0; i < 4; i++) g.fillRect(4, 4 + i * 2, 8, 1);       // 上の通気口
  for (let i = 0; i < 4; i++) g.fillRect(4, 38 + i * 2, 8, 1);      // 下の通気口
  g.fillStyle = '#c8c8c0'; g.fillRect(12, 22, 1, 5);                 // 取っ手
  g.fillStyle = 'rgba(90,50,20,.5)'; for (let i = 0; i < 8; i++) g.fillRect(Math.floor(r() * 15), Math.floor(r() * 47), 1, 2); // さび
}, 13);
