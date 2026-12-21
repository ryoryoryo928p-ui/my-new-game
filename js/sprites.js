// 小物のドット絵。1文字=1ドット。'.'は透明。色は各絵の pal。
// size は 1ドットの大きさ（m）。flat:true は床に寝かせて置く絵。
// 絵を描きかえるときは、このファイルの文字だけ直せばよい。
export const SPRITES = {
  extinguisher: {
    size: 0.05,
    pal: { r: '#b8261f', d: '#6e140f', k: '#202020', w: '#e8e0c8', g: '#888' },
    art: [
      '...kk...',
      '..kkkg..',
      '...rr.g.',
      '..rrrr.g',
      '.rrrrrr.',
      '.rrrrrr.',
      '.rwwwwr.',
      '.rwkkwr.',
      '.rwwwwr.',
      '.rrrrrr.',
      '.rrrrrd.',
      '.rrrrrd.',
      '.rrrrrd.',
      '.rrrrrd.',
      '.rrrrdd.',
      '..kkkk..',
    ],
  },
  bucket: {
    size: 0.05,
    pal: { b: '#3b67a8', d: '#24447a', g: '#999', k: '#1a1a1a' },
    art: [
      '.g......g.',
      'g........g',
      'bbbbbbbbbb',
      'bbbbbbbbbd',
      '.bbbbbbbd.',
      '.bbbbbbbd.',
      '.bbbbbbdd.',
      '..ddddd...',
    ],
  },
  // 理科室の骨格標本
  skeleton: {
    size: 0.06,
    pal: { w: '#e6e0cc', s: '#a8a290', k: '#111', m: '#555' },
    art: [
      '.....www.....',
      '....wwwww....',
      '....wkwkw....',
      '....wwwww....',
      '.....wsw.....',
      '......w......',
      '...wwwwwww...',
      '..ws.www.sw..',
      '..w.wwwww.w..',
      '..w.s.w.s.w..',
      '..w.wwwww.w..',
      '..w.s.w.s.w..',
      '..w.wwwww.w..',
      '..w...w...w..',
      '..w...w...w..',
      '.ww..www..ww.',
      '....wwwww....',
      '....w...w....',
      '....w...w....',
      '....w...w....',
      '....s...s....',
      '....w...w....',
      '....w...w....',
      '....w...w....',
      '...ww...ww...',
      '......m......',
      '......m......',
      '......m......',
      '....mmmmm....',
    ],
  },
  // 保健室のすみに座っている人形
  doll: {
    size: 0.045,
    pal: { k: '#0c0c0c', f: '#efe6da', r: '#a01c28', o: '#d9a441', d: '#5e0e16' },
    art: [
      '...kkkk...',
      '..kkkkkk..',
      '.kkffffkk.',
      '.kkfkfkkk.',
      '.kkffffkk.',
      '.kkkffkkk.',
      '.kk.ff.kk.',
      '..rrrrrr..',
      '.rrroorrr.',
      '.rrrrrrrr.',
      'frrrrrrrrf',
      '.rrrrrrrr.',
      '.drrrrrrd.',
      '..dddddd..',
    ],
  },
  // 落ちている上履き（床に寝かせる）
  slipper: {
    size: 0.04,
    flat: true,
    pal: { w: '#e8e6dc', b: '#3060c0', s: '#bdbab0' },
    art: [
      '.wwwwww.',
      'wwwwwwww',
      'wssssssw',
      'wssssssw',
      'wssssssw',
      'wwwwwwww',
      'bbbbbbbb',
      'wwwwwwww',
      'wwwwwwww',
      '.wwwwww.',
    ],
  },
};

export function spriteCanvas(def) {
  const h = def.art.length, w = def.art[0].length;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  def.art.forEach((row, y) => [...row].forEach((ch, x) => {
    if (ch === '.') return;
    g.fillStyle = def.pal[ch] || '#f0f';
    g.fillRect(x, y, 1, 1);
  }));
  return c;
}
