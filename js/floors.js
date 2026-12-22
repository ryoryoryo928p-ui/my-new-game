// 階ごとのマップ（data/school-1f.json など）を読み込み、1枚の大きなマップにまとめる。
// 2階は、同じ平面のずっと南（z の大きいほう）に置く。怪異の道さがし・当たり判定・マルチの同期は、階を気にせず同じしくみのまま動く。
// 階段は、対になる階段（link）の前へ移るだけ。階を増やすときは、stages.js の maps に JSON を足す。
const GAP = 17;   // 階と階のあいだ（足音や気配が、となりの階に届かないだけはなす）

export async function loadStageMap(stage) {
  // no-cache：古いマップがブラウザに残っていても、新しいかどうかを必ず確かめる
  const list = await Promise.all(stage.maps.map((u) => fetch(u, { cache: 'no-cache' }).then((r) => r.json())));
  return mergeFloors(list);
}
export function mergeFloors(list) {
  const W = Math.max(...list.map((m) => m.rows[0].length));
  const out = { ...list[0], rows: [], floors: [] };
  const LISTS = ['rooms', 'stairs', 'props', 'signs', 'lights', 'locks', 'hides', 'speakers'];
  for (const k of LISTS) out[k] = [];
  out.items = []; out.safeRooms = [];
  list.forEach((m, i) => {
    if (i) for (let k = 0; k < GAP; k++) out.rows.push('#'.repeat(W));
    const y0 = out.rows.length;
    out.floors.push({ label: m.label || `${i + 1}階`, y0, h: m.rows.length, corridor: m.corridor || [9, 13] });
    for (const r of m.rows) out.rows.push(r.padEnd(W, '#'));
    for (const k of LISTS) for (const o of m[k] || []) out[k].push({ ...o, y: o.y + y0, floor: i });
    out.items.push(...(m.items || []));
    out.safeRooms.push(...(m.safeRooms || []));
    if (m.exit) out.exit = m.exit;
  });
  return out;
}
