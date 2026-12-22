// アイテムボックスから出る「道具」。1人1つまで。通常の持ち物（P.inv の4枠）とは別枠で、P.box に入る。
// 数字は仮の値。ここだけ直せば、ゲーム全体に反映される。
export const TUNE = {
  boxExtra: 2,           // 箱の数＝参加人数＋この数
  rareChance: 0.10,      // 箱1個あたりのレア率（妖刀と日記が半分ずつ）
  rareMax: (players) => (players <= 2 ? 1 : 2),
  openSec: 2.5,          // 開封の長押し
  openNoise: 12,         // 開けた音が届く距離（m）
  saltUses: 3, saltRange: 10, saltCos: 0.93, saltCool: 1.2,
  katanaRange: 3.2, stunSec: 6,
  medUses: 3, reviveSec: 3,
  wardSec: 300,
  rosaryCool: 60,
  broadcast: { hold: 1.5, sec: 20, cool: 45 },   // 放送室：押し続ける秒数、怪異を引きつける秒数、次に流せるまで
  kageCount: 5,          // 影法師の数（1階と2階をあわせて）
  curseRepel: 9,         // 呪いの日記を持つ人から、雑魚がよける距離
  hanako: { first: 6, far: 20, roam: 1.3, chase: 3.0, sight: 6, lose: 5, hit: 2, gone: 25, retarget: [40, 70] },
};
export const TOOLS = {
  salt: { name: 'お清め塩', icon: '🧂', rare: false, uses: TUNE.saltUses, how: '右クリック（Q）：前の影法師を払う' },
  katana: { name: '妖刀', icon: '🗡️', rare: true, uses: 1, how: '右クリック（Q）：目の前を斬る（一度だけ）' },
  medkit: { name: '医療箱', icon: '🩹', rare: false, uses: TUNE.medUses, how: '右クリック（Q）：倒れた仲間を起こす／ハート全回復' },
  diary: { name: '呪いの日記', icon: '📕', rare: true, uses: 1, how: '右クリック（Q）：花子さんの封を解く（もどせない）' },
  ward: { name: '結界お札', icon: '📜', rare: false, uses: 1, how: '右クリック（Q）：扉に貼ると5分、その部屋に怪異が入れない' },
  rosary: { name: '銀のロザリオ', icon: '✝️', rare: false, uses: 1, how: '持っているだけで、怪異の攻撃を1回防ぐ（1分で復活）' },
};
const COMMON = ['salt', 'medkit', 'ward', 'rosary'];
// 箱ごとの中身を決める（null は空っぽの箱）。種類はかぶらない
export function rollBoxTools(n, players, diary = true) {   // diary=false の回は、呪いの日記が出ない（花子さんが出ない回）
  const pool = [...COMMON].sort(() => Math.random() - 0.5);
  let rare = 0; const out = [];
  for (let i = 0; i < n; i++) {
    if (rare < TUNE.rareMax(players) && Math.random() < TUNE.rareChance) {
      const t = Math.random() < 0.5 ? 'katana' : 'diary';
      if (t !== 'diary' || diary) { rare++; out.push(t); continue; }
    }
    out.push(pool.pop() || null);
  }
  // 同じレアが2つ出ないように
  const seen = new Set();
  return out.map((t) => { if (!t) return t; if (seen.has(t)) return null; seen.add(t); return t; });
}
export const newBox = (type) => ({ type, uses: TOOLS[type].uses, cd: 0 });
