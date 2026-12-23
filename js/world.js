// 世界の状態：全員で同じになるもの（扉・怪異・アイテム・クリア判定）。
// プレイヤー一人ひとりの状態（位置・向き・懐中電灯・持ち物・地図）は、ここには入れない（js/player.js の P）。
// いまは1人用だが、マルチのときは部屋を作った人（親）がこの world を動かし、ほかの人に配る。
// そのため world の中身は、絵や Three.js の物を持たない、ただのデータ（JSON にできる形）にしておく。
export function createWorld() {
  return {
    doors: [],      // { id, x, y, locked, glass, open, target }
    enemies: [],    // { id, kind, variant, x, z, ... }（怪異ごとの動きの状態）
    items: [],      // 拾える物 { id, type, key, name, x, z, taken, holder }
    boxes: [],      // アイテムボックス { id, x, z, yaw, tool, open, by }（開いたかは全員に同じ）
    wards: [],      // 結界 { x, y, w, h, until }（until は world.time の値）
    piano: null,    // ひとりでに鳴るピアノ { until, next }
    kinjiro: null,  // 二宮金次郎像 { form:'wait'|'walk', x, z, ... }
    doll: null,     // 人体模型 { x, z, awake, moving, rest, lost }
    lurker: null,   // 徘徊する花子さん（マルチ専用）{ form, t, x, z, trapped:[id] }
    mirror: null,   // 鏡の七不思議 { spot, hits, form, t, x, z, fx, fz, of }
    hanako: null,   // 花子さん { form:'sealed'|'roam', x, z, ... }
    hanakoRoom: null,   // この回に花子さんが出る女子トイレ（'toilet'=1階, 'toilet2'=2階）
    seven: null,    // この回に出る七不思議（数は js/wonders.js の sevenCount）
    time: 0,        // 親が進める、世界の時計（秒）
    hides: [],      // 隠れ場所 { id, occupant }（だれが入っているか）
    flags: { cleared: false, curse: false },   // これから：脱出できたか など
    respawn: [],    // 消えた怪異がまた出るまでの残り時間
    roles: {}, missions: {}, stats: {}, results: null,   // 役目・秘密ミッション・点数のもと（js/missions.js）
    betrayal: undefined, traitor: null, vote: null, log: [],   // 裏切り札・投票・出来事の記録
    nextId: 1,
  };
}
// 送ったり保存したりするための写し
export const snapshotWorld = (w) => JSON.parse(JSON.stringify(w));
export function applyWorld(w, data) {
  if (!data) return;
  if (typeof data.time === 'number') w.time = data.time;
  for (const k of ['enemies', 'items', 'respawn', 'boxes', 'wards']) if (Array.isArray(data[k])) w[k] = data[k];
  if (data.flags) Object.assign(w.flags, data.flags);
  if ('hanako' in data) w.hanako = data.hanako;
  if (data.hanakoRoom) w.hanakoRoom = data.hanakoRoom;
  if (Array.isArray(data.seven)) w.seven = data.seven;
  for (const k of ['piano', 'kinjiro', 'doll', 'lurker', 'mirror']) if (k in data) w[k] = data[k];
  for (const k of ['roles', 'missions', 'stats', 'results', 'betrayal', 'traitor', 'vote', 'log']) if (data[k] !== undefined) w[k] = data[k];
  if (data.nextId) w.nextId = data.nextId;
  (data.hides || []).forEach((h) => { const m = w.hides.find((x) => x.id === h.id); if (m) m.occupant = h.occupant; });
  (data.doors || []).forEach((d) => { const m = w.doors.find((x) => x.id === d.id); if (m) { m.locked = d.locked; m.target = d.target; if (d.open !== undefined && Math.abs(m.open - d.open) > 0.5) m.open = d.open; } });
}
