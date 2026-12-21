// 世界の状態：全員で同じになるもの（扉・怪異・アイテム・クリア判定）。
// プレイヤー一人ひとりの状態（位置・向き・懐中電灯・持ち物・地図）は、ここには入れない（js/player.js の P）。
// いまは1人用だが、マルチのときは部屋を作った人（親）がこの world を動かし、ほかの人に配る。
// そのため world の中身は、絵や Three.js の物を持たない、ただのデータ（JSON にできる形）にしておく。
export function createWorld() {
  return {
    doors: [],      // { id, x, y, locked, glass, open, target }
    enemies: [],    // { id, kind, variant, x, z, ... }（怪異ごとの動きの状態）
    items: [],      // 拾える物 { id, type, key, name, x, z, taken, holder }
    hides: [],      // 隠れ場所 { id, occupant }（だれが入っているか）
    flags: { cleared: false },   // これから：脱出できたか など
    respawn: [],    // 消えた怪異がまた出るまでの残り時間
    nextId: 1,
  };
}
// 送ったり保存したりするための写し
export const snapshotWorld = (w) => JSON.parse(JSON.stringify(w));
export function applyWorld(w, data) {
  if (!data) return;
  for (const k of ['enemies', 'items', 'respawn']) if (Array.isArray(data[k])) w[k] = data[k];
  if (data.flags) Object.assign(w.flags, data.flags);
  if (data.nextId) w.nextId = data.nextId;
  (data.hides || []).forEach((h) => { const m = w.hides.find((x) => x.id === h.id); if (m) m.occupant = h.occupant; });
  (data.doors || []).forEach((d) => { const m = w.doors.find((x) => x.id === d.id); if (m) { m.locked = d.locked; m.target = d.target; if (d.open !== undefined && Math.abs(m.open - d.open) > 0.5) m.open = d.open; } });
}
