// 怪異の道さがし。目標のマスから、通れるマスまでの歩数を広げていく（幅優先）。
// doors：閉まった扉を開けて通れるか。stairs：階段で別の階へ行けるか。
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export function createPather(level) {
  const W = level.W, H = level.H;
  const furn = new Uint8Array(W * H);   // 家具でふさがったマス（家具は動かないので、最初に1回だけ調べる）
  for (const b of level.aabbs)
    for (let y = Math.max(0, Math.floor(b.z0 - 0.85)); y <= Math.min(H - 1, Math.floor(b.z1)); y++)
      for (let x = Math.max(0, Math.floor(b.x0 - 0.85)); x <= Math.min(W - 1, Math.floor(b.x1)); x++)
        if (b.x1 > x + 0.15 && b.x0 < x + 0.85 && b.z1 > y + 0.15 && b.z0 < y + 0.85) furn[y * W + x] = 1;
  const links = new Map();
  for (const s of level.stairs) links.set(s.foot.y * W + s.foot.x, s.to.foot.y * W + s.to.foot.x);

  function passable(cx, cy, doors) {
    if (cx < 0 || cy < 0 || cx >= W || cy >= H || furn[cy * W + cx]) return false;
    if (!level.enemyBlocked(cx, cy)) return true;
    const d = doors && level.doorAtCell(cx, cy);
    return !!d && !d.key;
  }
  function field(tx, tz, { doors = false, stairs = false } = {}) {
    const dist = new Int16Array(W * H).fill(-1), q = [Math.floor(tz) * W + Math.floor(tx)];
    dist[q[0]] = 0;
    const add = (n, d) => { if (dist[n] < 0) { dist[n] = d; q.push(n); } };
    for (let i = 0; i < q.length; i++) {
      const c = q[i], x = c % W, y = (c / W) | 0;
      for (const [dx, dy] of DIRS) if (passable(x + dx, y + dy, doors)) add((y + dy) * W + x + dx, dist[c] + 1);
      if (stairs && links.has(c)) add(links.get(c), dist[c] + 1);
    }
    return dist;
  }
  // いまの場所から、次に進むマス。warp：階段で別の階へ移る。null：道がない／もう着いている
  function next(dist, x, z, stairs = false) {
    const cx = Math.floor(x), cy = Math.floor(z), c = cy * W + cx;
    let best = null, bd = dist[c] < 0 ? 1e9 : dist[c];
    for (const [dx, dy] of DIRS) {
      const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const v = dist[ny * W + nx];
      if (v >= 0 && v < bd) { bd = v; best = { x: nx, y: ny }; }
    }
    if (stairs && links.has(c)) { const o = links.get(c), v = dist[o]; if (v >= 0 && v < bd) best = { x: o % W, y: (o / W) | 0, warp: true }; }
    return best;
  }
  return { passable, field, next };
}
