// マルチ専用の、徘徊する花子さん（呪いの日記を使っていないときの姿）。
// 女子トイレの個室で一度見つけると、封を抜けて校内を歩きはじめ、見つけた人を追う。捕まった人はトイレの手前の個室に閉じ込められ、
// ほかの人が扉のノックのミニゲームをすると出られる。閉じ込められた人と、ノック中の人は、怪異に狙われない。
// 状態は world.lurker（全員で同じ）。動かすのは親（simulate）、見た目を合わせるのは全員（sync）。
import * as THREE from '../vendor/three.module.js';
import { createPather } from './path.js';
import { drawSeal } from './hanako.js';
import { shear, segPlane, ANIMS } from './anim.js';

export const LURK = {   // 数字は仮。ここだけ直せばよい
  find: 2.6,            // 3番目の個室にこれだけ近づくと「見つけた」
  first: 6,             // 見つけてから、最初に出るまで（秒）
  walk: 45,             // 一度に歩きまわる長さ
  rest: [90, 150],      // 次に出るまで
  roam: 1.4, chase: 2.8, sight: 5, far: 16,
  alone: 4,             // 助けに行ける人がいないとき、この秒で自然に開く（詰まないように）
};

export function createLurker(scene, level, world) {
  const seal = level.landmarks.hanako || { x: 57, z: 19.6 };
  const stall = { get x() { return seal.x; }, get z() { return seal.z - 2.6; } };          // 手前の個室の中
  const door = { get x() { return seal.x - 1.7; }, get z() { return seal.z - 2.6; } };     // その扉の前
  const pather = createPather(level), WAY = { doors: true, stairs: true };
  const state = () => (world.lurker ||= { form: 'wait', t: LURK.first, x: seal.x, z: seal.z, trapped: [], alone: 0 });
  const rest = () => Object.assign(state(), { form: 'wait', t: LURK.rest[0] + Math.random() * (LURK.rest[1] - LURK.rest[0]) });
  let path = null, pathT = 0, pathKey = '', goal = null;

  function farSpot(players) {
    for (let k = 0; k < 300; k++) {
      const x = Math.floor(Math.random() * level.W), y = Math.floor(Math.random() * level.H);
      if (!pather.passable(x, y) || level.at(x, y) !== '.' || level.roomAt(x + 0.5, y + 0.5)) continue;   // 廊下に出る
      if (players.some((p) => Math.hypot(x + 0.5 - p.x, y + 0.5 - p.z) < LURK.far)) continue;
      return { x: x + 0.5, z: y + 0.5 };
    }
    return null;
  }
  function appear(players, at) {
    const s = at || farSpot(players); const l = state(); if (!s) { l.t = 3; return; }
    Object.assign(l, { found: true, form: 'walk', x: s.x, z: s.z, t: LURK.walk }); goal = null;
  }
  const clear = (ax, az, bx, bz) => {
    const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / 0.3);
    for (let i = 1; i < n; i++) if (level.blocked(Math.floor(ax + (bx - ax) * i / n), Math.floor(az + (bz - az) * i / n))) return false;
    return true;
  };
  function release() { const l = state(), n = l.trapped.length; l.trapped = []; l.alone = 0; return n; }

  // humans：人のプレイヤーだけ。active：マルチで、呪いが起きていないとき
  function simulate(dt, humans, active) {
    const ev = [], l = state();
    l.trapped = l.trapped.filter((id) => humans.some((p) => p.id === id));   // 抜けた人は外す
    if (l.trapped.length) {
      const free = humans.some((p) => !p.down && !l.trapped.includes(p.id));
      l.alone = free ? 0 : l.alone + dt;
      if (l.alone > LURK.alone) { release(); ev.push({ type: 'free' }); }
    }
    if (!active) { if (l.form === 'walk') rest(); return ev; }
    if (!l.found) {
      const p = humans.find((q) => !q.down && level.roomAt(q.x, q.z)?.id === (world.hanakoRoom || 'toilet') && Math.hypot(q.x - seal.x, q.z - seal.z) < LURK.find);
      if (p) { l.found = true; l.t = LURK.first; ev.push({ type: 'found' }); }
      return ev;
    }
    if (l.form === 'wait') { l.t -= dt; if (l.t <= 0) appear(humans); return ev; }
    l.t -= dt;
    let seen = null;
    for (const p of humans) {
      if (p.down || p.hidden || l.trapped.includes(p.id)) continue;
      const d = Math.hypot(p.x - l.x, p.z - l.z);
      if (d < LURK.sight && clear(l.x, l.z, p.x, p.z) && (!seen || d < seen.d)) seen = { p, d };
    }
    if (!seen && l.t <= 0) { rest(); return ev; }
    if (seen && seen.d < 0.8) { l.trapped.push(seen.p.id); l.alone = 0; rest(); ev.push({ type: 'trap', player: seen.p.id }); return ev; }
    if (!seen && (!goal || Math.hypot(goal.x - l.x, goal.z - l.z) < 0.8)) goal = farSpot([]);
    const to = seen ? seen.p : goal; if (!to) return ev;
    const key = Math.floor(to.x) + ',' + Math.floor(to.z);
    if ((pathT -= dt) <= 0 || pathKey !== key) { path = pather.field(to.x, to.z, WAY); pathT = 0.6; pathKey = key; }
    const n = pather.next(path, l.x, l.z, true), sp = seen ? LURK.chase : LURK.roam;
    if (n?.warp) { l.x = n.x + 0.5; l.z = n.y + 0.5; return ev; }
    if (n) { const d = level.doorAtCell(n.x, n.y); if (d && d.open < 0.9) { if (!d.target) { d.target = 1; ev.push({ type: 'door', id: d.id }); } return ev; } }
    const tx = (n ? n.x + 0.5 : to.x) - l.x, tz = (n ? n.y + 0.5 : to.z) - l.z, len = Math.hypot(tx, tz);
    if (!n && !seen && len > 1.2) { goal = null; return ev; }
    if (len > 0.01) { l.x += tx / len * Math.min(len, sp * dt); l.z += tz / len * Math.min(len, sp * dt); }
    return ev;
  }

  // ---------- 見た目 ----------
  const c = drawSeal(), t = new THREE.CanvasTexture(c);
  t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace;
  const h = c.height * 0.05, body = new THREE.Mesh(segPlane(c.width * 0.05, h), new THREE.MeshLambertMaterial({ map: t, alphaTest: 0.5, side: THREE.DoubleSide, emissive: 0x241c1c }));
  body.visible = false; scene.add(body);
  function sync(cam, time) {
    const l = world.lurker;
    body.visible = l?.form === 'walk';
    if (!body.visible) return;
    body.position.set(l.x, h / 2 + 0.04 + Math.sin(time * 2) * 0.03, l.z);
    body.rotation.y = Math.atan2(cam.position.x - l.x, cam.position.z - l.z);
    shear(body.geometry, time, ANIMS.hanakoSeal, 1);
  }
  return { simulate, sync, release, appear, stall, door };
}
