// ボットの仲間。部屋を作った人（ひとり用は自分）の所で動かし、ほかのプレイヤーと同じ形の状態にする。
// ・だれか（人）についていく。閉まった扉は開ける。階段も使う。
// ・倒れた人がいれば、そばへ行って助け起こす。
// ・近くに影法師がいると、少し遅れて懐中電灯を向ける。
// ・自分も怪異に触れられる。倒れたら、人に助け起こしてもらう（時間切れなら、そばに戻ってくる）。
import { createPather } from './path.js';
import { TUNE } from './tools.js';

export const BOT_MAX = 3;
const HP = 3, WALK = 2.3, RUN = 3.8, EYE = 1.55, WAY = { doors: true, stairs: true };

export function createBots(level, world, hooks) {
  const pather = createPather(level), W = level.W, bots = [];
  let want = 0, humansNow = 1;

  const make = (i, at) => ({
    id: 'b' + (i + 1), name: 'ボット' + (i + 1), bot: true, x: at.x, y: EYE, z: at.z, fx: 0, fy: 0, fz: -1,
    torch: true, range: 12, angle: 0.42, hidden: false, down: false, hp: HP, curse: false, tool: null,
    path: null, pathT: 0, stuck: 0, invuln: 0, downT: 0, reviveT: 0, seeT: 0,
  });
  function resize(leader) {
    const n = Math.max(0, Math.min(want, BOT_MAX, 4 - humansNow));
    while (bots.length > n) bots.pop();
    while (bots.length < n) bots.push(make(bots.length, leader));
  }
  const find = (id) => bots.find((b) => b.id === id);
  function hurt(id, n = 1) {
    const b = find(id); if (!b || b.down || b.invuln > 0) return;
    b.hp -= n; b.invuln = 1.5;
    if (b.hp <= 0) { b.hp = 0; b.down = true; b.torch = false; b.downT = 0; }
  }
  function revive(id, hp = 1) { const b = find(id); if (b?.down) { b.down = false; b.hp = hp; b.invuln = 2; b.torch = true; } }
  function heal(id) { const b = find(id); if (b && !b.down) b.hp = HP; }
  function warp(b, to) { b.x = to.x; b.z = to.z; b.path = null; b.stuck = 0; }

  // goal のほうへ1コマぶん進む。進めたら true
  function walk(b, goal, speed, dt, events) {
    b.pathT -= dt;
    const key = Math.floor(goal.x) + ',' + Math.floor(goal.z);
    if (!b.path || b.pathT <= 0 || b.pathFor !== key) { b.path = pather.field(goal.x, goal.z, WAY); b.pathT = 0.5; b.pathFor = key; }
    const here = b.path[Math.floor(b.z) * W + Math.floor(b.x)], nx = pather.next(b.path, b.x, b.z, true);
    let tx, tz;
    if (nx?.warp) { warp(b, { x: nx.x + 0.5, z: nx.y + 0.5 }); return true; }
    if (nx) {
      const d = level.doorAtCell(nx.x, nx.y);
      if (d && d.open < 0.9) { if (!d.target) { d.target = 1; events.push({ type: 'door', id: d.id }); } return true; }
      tx = nx.x + 0.5; tz = nx.y + 0.5;
    } else if (here === 0) { tx = goal.x; tz = goal.z; }
    else return false;   // 道がない
    const l = Math.hypot(tx - b.x, tz - b.z);
    if (l < 0.02) return true;
    const step = Math.min(l, speed * dt);
    b.x += (tx - b.x) / l * step; b.z += (tz - b.z) / l * step;
    b.fx = (tx - b.x) / (l || 1); b.fz = (tz - b.z) / (l || 1); b.fy = 0;
    return true;
  }

  // humans：人のプレイヤーの状態（自分が先頭）。events に扉の音などを足す
  function update(dt, humans, events) {
    humansNow = humans.length;
    const leader = humans.find((p) => !p.down) || humans[0];
    resize(leader);
    const downed = humans.filter((p) => p.down && !p.ghost);
    bots.forEach((b, i) => {
      if (b.invuln > 0) b.invuln -= dt;
      if (b.down) {
        b.downT += dt;
        if (b.downT > 30) { warp(b, leader); revive(b.id, HP); }
        return;
      }
      const help = downed.length ? downed.reduce((a, c) => (Math.hypot(c.x - b.x, c.z - b.z) < Math.hypot(a.x - b.x, a.z - b.z) ? c : a)) : null;
      const goal = help || leader, dist = Math.hypot(goal.x - b.x, goal.z - b.z);
      const sameFloor = level.floorOf(goal.z) === level.floorOf(b.z);
      const near = help ? 1.2 : 1.7 + i * 0.8;
      if (!sameFloor || dist > near) {
        b.reviveT = 0;
        const ok = walk(b, goal, dist > 5 || !sameFloor ? RUN : WALK, dt, events);
        b.stuck = ok ? 0 : b.stuck + dt;
        if (!help && (b.stuck > 4 || (sameFloor && dist > 30))) warp(b, goal);   // 見失ったら、そばに戻ってくる
      } else if (help) {
        b.reviveT += dt;
        if (b.reviveT >= TUNE.reviveSec) { b.reviveT = -2; hooks.revive(help.id, b.id); }
      }
      b.torch = !leader.hidden;
      // 近くの影法師に、少し遅れて明かりを向ける
      let foe = null, fd = 6;
      for (const e of world.enemies) { if (e.dying) continue; const d = Math.hypot(e.x - b.x, e.z - b.z); if (d < fd) { fd = d; foe = e; } }
      b.seeT = foe ? b.seeT + dt : 0;
      if (foe && b.seeT > 1.2) {
        const y = -0.5 / Math.max(1, fd), l = Math.hypot(1, y);
        b.fx = (foe.x - b.x) / (fd || 1) / l; b.fz = (foe.z - b.z) / (fd || 1) / l; b.fy = y / l;
      }
    });
  }
  const list = () => bots.map(({ path, pathT, pathFor, stuck, invuln, downT, reviveT, seeT, ...s }) => ({ ...s }));
  return { update, list, hurt, revive, heal, has: (id) => !!find(id), count: () => bots.length, get want() { return want; }, set want(n) { want = n; } };
}
