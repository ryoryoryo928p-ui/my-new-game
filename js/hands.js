// 自分の画面の手元：左手に懐中電灯、右手に箱でもらった道具（ドット絵）。歩くと揺れて、使うと振る。
// 仲間の絵の手にも、同じ道具の絵を使う（toolSprite）。
const PAL = { k: '#15151a', g: '#4a4d57', G: '#8b909c', w: '#e8e6dc', y: '#ffe9a8', Y: '#c9a23a', r: '#b01c28', R: '#6a0e16', s: '#d9b38f', b: '#5a3a24', p: '#d8d0b0', S: '#c8ccd6', d: '#2a1a1a' };
// 12 文字×の細かい絵。'.' はすきま
const ART = {
  torchOff: ['....GGGG....', '...GggggG...', '...GggggG...', '....gggg....', '.....gg.....', '.....kk.....', '.....kk.....', '.....kk.....', '.....kk.....', '.....kk.....', '.....kk.....', '.....kk.....'],
  torchOn: ['...yyyyyy...', '..yywwwwyy..', '..yywwwwyy..', '....gggg....', '.....gg.....', '.....kk.....', '.....kk.....', '.....kk.....', '.....kk.....', '.....kk.....', '.....kk.....', '.....kk.....'],
  salt: ['....kkkk....', '...kwwwwk...', '...GGGGGG...', '..GwwwwwwG..', '..GwrrrrwG..', '..GwrwwrwG..', '..GwrrrrwG..', '..GwwwwwwG..', '..GwwwwwwG..', '...GGGGGG...'],
  katana: ['.......SS...', '......SSw...', '.....SSw....', '....SSw.....', '...SSw......', '..SSw.......', '.YYw........', '.rRr........', 'rRr.........', 'kk..........'],
  medkit: ['....GGGG....', '...G....G...', '.wwwwwwwwww.', '.wwwwrrwwww.', '.wwwrrrrwww.', '.wwwwrrwwww.', '.wwwwrrwwww.', '.wwwwwwwwww.', '.GGGGGGGGGG.'],
  diary: ['..RRRRRRRR..', '.RrrrrrrrrR.', '.RrYYYYYYrR.', '.RrYrrrrYrR.', '.RrYrddrYrR.', '.RrYrrrrYrR.', '.RrYYYYYYrR.', '.RrrrrrrrrR.', '.RRRRRRRRRR.', '..pppppppp..'],
  ward: ['..pppppp....', '.ppppppp....', '.pprrrpp....', '.pprppppp...', '.pprrrpp....', '.ppppppp....', '.pprrrpp....', '.pprpppp....', '.pprrrpp....', '.ppppppp....', '..pppppp....'],
  rosary: ['.....SS.....', '.....SS.....', '...SSSSSS...', '...SSSSSS...', '.....SS.....', '..G..SS..G..', '.G...SS...G.', '.G........G.', '..G......G..', '...GGGGGG...'],
};
export function artCanvas(name, scale = 1) {
  const a = ART[name], w = Math.max(...a.map((r) => r.length)), c = document.createElement('canvas');
  c.width = w * scale; c.height = a.length * scale;
  const g = c.getContext('2d'); g.imageSmoothingEnabled = false;
  a.forEach((row, y) => [...row].forEach((ch, x) => { if (ch !== '.' && PAL[ch]) { g.fillStyle = PAL[ch]; g.fillRect(x * scale, y * scale, scale, scale); } }));
  return c;
}
export const toolSprite = (type) => (ART[type] ? artCanvas(type, 1) : null);

export function createHands(root) {
  root.innerHTML = '<canvas id="handL"></canvas><canvas id="handR"></canvas>';
  const L = root.querySelector('#handL'), R = root.querySelector('#handR');
  let curL = '', curR = '', swing = 0;
  const draw = (cv, name) => {
    const a = artCanvas(name, 1); cv.width = a.width; cv.height = a.height;
    const g = cv.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(a, 0, 0);
  };
  // st：{ show, torchLit, low, moving, running, tool }
  function update(dt, t, st) {
    root.style.display = st.show ? 'block' : 'none';
    if (!st.show) return;
    const nl = st.torchLit ? 'torchOn' : 'torchOff';
    if (nl !== curL) { draw(L, nl); curL = nl; }
    const nr = st.tool && ART[st.tool] ? st.tool : '';
    if (nr !== curR) { if (nr) draw(R, nr); curR = nr; }
    R.style.display = nr ? 'block' : 'none';
    const m = Math.min(1, (st.moving || 0) / 2), sp = st.running ? 9 : 6;
    const bx = Math.sin(t * sp) * 5 * m, by = Math.abs(Math.cos(t * sp)) * 7 * m;
    swing = Math.max(0, swing - dt * 2.4);
    const fl = st.low ? (Math.random() < 0.08 ? 0.3 : 0.85) : 1;
    L.style.transform = `translate(${bx}px, ${by}px) rotate(${-8 + Math.sin(t * 1.3) * 1.2}deg)`;
    L.style.filter = st.torchLit ? `drop-shadow(0 0 14px rgba(255,235,170,${0.7 * fl}))` : 'none';
    R.style.transform = `translate(${-bx}px, ${by - swing * 60}px) rotate(${10 - swing * 70}deg)`;
  }
  return { update, swing: () => { swing = 1; } };
}
