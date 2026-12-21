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

// 拾える物（小さいので、きらっと光らせて見つけやすくする）
export const ITEM_ART = {
  key: { size: 0.035, pal: { y: '#e8c050', d: '#9a7820', w: '#fff6c0' },
    art: ['.yyy......', 'y...y.....', 'y.w.yyyyyy', 'y...y.d.d.', '.yyy..d.d.'] },
  battery: { size: 0.035, pal: { k: '#202020', g: '#3ab060', w: '#e0e0e0', y: '#d8c040' },
    art: ['..ww..', 'kkkkkk', 'kggggk', 'kgyygk', 'kgyygk', 'kggggk', 'kggggk', 'kkkkkk'] },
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

// 影法師（どこにでも出る雑魚。光を当てるとくずれて消える）。A・B・C の3種から、出るたびにランダム。
// e は暗い中でも光る色（目）。size は1ドットの大きさ（m）。絵は docs/kaii の見本と同じ。
// opensDoors：扉を開けられるか。影法師などの雑魚は開けられず、閉じた扉の前で止まる。
export const KAGE = [
  { id: 'A', name: '背の高い影', size: 0.078, speed: 0.9, wobble: false, opensDoors: false,
    pal: {k:'#030304',d:'#0c0c12',e:'#f4f4e8',r:'#b0141c',x:'#ff2a2a'},
    art: ['.....kkkk.....','....kkkkkk....','...kkkkkkkk...','...kkekkkekk..','...kkekkkekk..','...kkkkkkkkk..','...kkrxxxrkk..','...kkkrrrkkk..','....kkkkkkk...','.....kkkkk....','...kkkkkkkkk..','..kkkkkkkkkkk.','.kkkkkkkkkkkkk','.kk.kkkkkkk.kk','.kk.kkkkkkk.kk','.kk.kkkkkkk.kk','.kk.kkkkkkk.kk','.kk.kkkkkkk.kk','.kk..kkkkk..kk','.kk..kkkkk..kk','.kk..kkkkk..kk','.kk..kkkkk..kk','.kk..kk.kk..kk','.kd..kk.kk..dk','kkkk.kk.kk.kkkk','k.k..kk.kk..k.k','k.k..kk.kk..k.k','.....kk.kk.....','.....kk.kk.....','.....kk.kk.....','....kkk.kkk....'] },
  { id: 'B', name: '揺らめく影', size: 0.075, speed: 1.1, wobble: true, opensDoors: false,
    pal: {k:'#040406',d:'#101018',m:'#1c1c26',h:'#000000',r:'#2a2a36',e:'#d8d8cc'},
    art: ['......mdm......','.....dkkkd.....','....dkkkkkd....','...mkkkkkkkm...','...dkrrrrrkd...','...krhhhhhrk...','...krhehehrk...','...krhhhhhrk...','...dkrrrrrkd...','....mkkkkkm....','...dkkkkkkkd...','..dkkkkkkkkkd..','.mkkkkkkkkkkkm.','.dkkkkkkkkkkkd.','mkkkdkkkkkdkkkm','dkkm.kkkkk.mkkd','kkd..kkkkk..dkk','km...kkkkk...mk','k....dkkkd....k','m....kkkkk....m','.....kkkkk.....','.....dkkkd.....','....mkkkkkm....','....dkkkkkd....','...mkkkkkkkm...','...dkkkkkkkd...','..mkkkkkkkkkm..','..dkdkkkkkdkd..','.m.m.mkkkm.m.m.','m...m..m..m...m'] },
  { id: 'C', name: '子どもの影', size: 0.06, speed: 1.5, wobble: false, opensDoors: false,
    pal: {k:'#030304',d:'#0e0e14',e:'#ff3b3b',w:'#ece6d6'},
    art: ['....kkkkkk....','...kkkkkkkk...','kkkkkkkkkkkkkk','...kkkkkkkk...','...keekkeek...','...keekkeek...','...kkkkkkkk...','..wkwkwkwkwk..','...wkwkwkwk...','....kkkkkk....','.....kkkk.....','...kkkkkkkk...','..kkkkkkkkkk..','..kkkkkkkkkk..','.kk.kkkkkk.kk.','.kk.kkkkkk.kk.','.kd.kkkkkk.dk.','.k..kkkkkk..k.','....kkkkkk....','....kk..kk....','....kk..kk....','....kk..kk....','...kkk..kkk...'] },
];
