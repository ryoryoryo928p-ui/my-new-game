// 鏡の七不思議。どこかの大鏡（回ごとにランダム）から、だれかとそっくりの偽物が出てくる。
// ・偽物に近づかれると、ハートが1つ減る。鏡を3回たたいて割ると、偽物は消える。
// ・見分け方：足もとに影がない／動きがカクカクしている／地図に出ない。
// 状態は world.mirror（全員で同じ）。動かすのは親（simulate）、姿は js/others.js が仲間と同じ描き方で出す（fake）。
import * as THREE from '../vendor/three.module.js';
import { createPather } from './path.js';
import * as SND from './sound.js';

export const MIRROR = {   // 数字は仮。ここだけ直せばよい
  first: 40,            // 始まってから、偽物が最初に出るまで（秒）
  again: 30,            // さわった・斬られたあと、また出るまで
  speed: 1.5, far: 12, hit: 0.9,
  hits: 3, noise: 20,   // 割るのに必要な回数と、その音が影法師に届く距離
};

// 大鏡の絵（32×48）。hits：ひびの数（3で割れている）
export function drawMirror(hits = 0) {
  const c = document.createElement('canvas'); c.width = 32; c.height = 48;
  const g = c.getContext('2d'), R = (col, x, y, w, h) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
  R('#3a2718', 0, 0, 32, 48); R('#6a4a2a', 1, 1, 30, 46); R('#2a1c10', 3, 3, 26, 42);
  if (hits < 3) {
    R('#38506a', 4, 4, 24, 40); R('#4a6888', 4, 4, 24, 14);
    for (let i = 0; i < 14; i++) { R('#b8d0e8', 7 + i, 30 - i * 2, 1, 2); if (i < 9) R('#8aa8c8', 17 + i, 40 - i * 2, 1, 2); }
    R('#1a2430', 13, 22, 7, 7); R('#1a2430', 11, 29, 11, 15);   // うっすら映る人影
  } else {
    R('#0a0c10', 4, 4, 24, 40);
    for (const [x, y, w, h] of [[4, 4, 6, 9], [22, 4, 6, 5], [4, 36, 5, 8], [20, 38, 8, 6], [25, 20, 3, 7]]) R('#4a6888', x, y, w, h);
  }
  const crack = (pts) => { for (let i = 1; i < pts.length; i++) { const [ax, ay] = pts[i - 1], [bx, by] = pts[i], n = Math.max(Math.abs(bx - ax), Math.abs(by - ay)); for (let k = 0; k <= n; k++) R('#e8f4ff', Math.round(ax + (bx - ax) * k / n), Math.round(ay + (by - ay) * k / n), 1, 1); } };
  if (hits >= 1) { crack([[16, 24], [10, 16], [5, 14]]); crack([[16, 24], [23, 20], [27, 12]]); }
  if (hits >= 2) { crack([[16, 24], [13, 34], [6, 40]]); crack([[16, 24], [22, 33], [26, 43]]); crack([[16, 24], [17, 12], [14, 5]]); }
  return c;
}
const tex = (c) => { const t = new THREE.CanvasTexture(c); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace; return t; };

export function createMirror(scene, level, world, kage) {
  const pather = createPather(level), WAY = { doors: true, stairs: true };
  // 置き場所の候補：1階と2階の、廊下の西と東のつきあたり
  const SPOTS = [];
  for (const f of level.floors) {
    const z = f.y0 + (f.corridor[0] + f.corridor[1]) / 2 + 0.5;
    SPOTS.push({ x: 1.04, z, ry: Math.PI / 2 }, { x: level.W - 1.04, z, ry: -Math.PI / 2 });
  }
  const state = () => (world.mirror ||= { spot: Math.floor(Math.random() * SPOTS.length), hits: 0, form: 'wait', t: MIRROR.first, x: 0, z: 0, fx: 0, fz: 1, of: null });
  const spot = () => SPOTS[world.mirror?.spot ?? 0];
  const broken = () => (world.mirror?.hits || 0) >= MIRROR.hits;
  let path = null, pathT = 0, pathKey = '', goal = null;

  function randomSpot(players, far) {
    for (let k = 0; k < 300; k++) {
      const x = Math.floor(Math.random() * level.W), y = Math.floor(Math.random() * level.H);
      if (!pather.passable(x, y) || level.at(x, y) !== '.' || level.roomAt(x + 0.5, y + 0.5)) continue;   // 廊下に出る
      if (players.some((p) => Math.hypot(x + 0.5 - p.x, y + 0.5 - p.z) < far)) continue;
      return { x: x + 0.5, z: y + 0.5 };
    }
    return null;
  }
  const vanish = () => Object.assign(state(), { form: 'wait', t: MIRROR.again });
  function appear(players, at) {
    const m = state(); if (broken()) return;
    const s = at || randomSpot(players, MIRROR.far), who = players.filter((p) => !p.ghost && !p.down);
    if (!s || !who.length) { m.t = 3; return; }
    Object.assign(m, { form: 'walk', x: s.x, z: s.z, of: who[Math.floor(Math.random() * who.length)].id }); goal = null;
  }
  function simulate(dt, players, enabled) {
    const ev = [], m = state();
    if (broken()) { m.form = 'wait'; return ev; }
    if (!enabled) { if (m.form === 'walk') vanish(); return ev; }
    if (m.form === 'wait') { m.t -= dt; if (m.t <= 0) appear(players); return ev; }
    // いちばん近い人に、仲間のふりをして寄っていく（ボットは追わない）
    const near = players.filter((p) => !p.down && !p.hidden && !String(p.id).startsWith('b'))
      .map((p) => ({ p, d: Math.hypot(p.x - m.x, p.z - m.z) })).sort((a, b) => a.d - b.d)[0];
    if (near && near.d < MIRROR.hit) { ev.push({ type: 'mirrorhit', player: near.p.id }); vanish(); return ev; }
    if (!near && (!goal || Math.hypot(goal.x - m.x, goal.z - m.z) < 0.8)) goal = randomSpot([], 0);
    const to = near ? near.p : goal; if (!to) return ev;
    const key = Math.floor(to.x) + ',' + Math.floor(to.z);
    if ((pathT -= dt) <= 0 || pathKey !== key) { path = pather.field(to.x, to.z, WAY); pathT = 0.6; pathKey = key; }
    const n = pather.next(path, m.x, m.z, true);
    if (n?.warp) { m.x = n.x + 0.5; m.z = n.y + 0.5; return ev; }
    if (n) { const d = level.doorAtCell(n.x, n.y); if (d && d.open < 0.9) { if (!d.target) { d.target = 1; ev.push({ type: 'door', id: d.id }); } return ev; } }
    const tx = (n ? n.x + 0.5 : to.x) - m.x, tz = (n ? n.y + 0.5 : to.z) - m.z, len = Math.hypot(tx, tz);
    if (!n && len > 1.2) { goal = null; return ev; }   // 行けない（扉に鍵など）
    if (len > 0.01) { const s = Math.min(len, MIRROR.speed * dt); m.x += tx / len * s; m.z += tz / len * s; m.fx = tx / len; m.fz = tz / len; }
    return ev;
  }
  // 仲間と同じ描き方で出すための、にせの「プレイヤー」。players はいま見えている全員（自分をふくむ）
  function fakePlayer(players) {
    const m = world.mirror; if (!m || m.form !== 'walk' || broken()) return null;
    const of = players.find((p) => p && p.id === m.of); if (!of) return null;
    return { id: 'mirror:' + of.id, fake: true, colorId: of.id === 'me' ? 'h' : of.id, name: of.name || (of.id === 'me' ? 'あなた' : ''), skin: of.skin, tool: of.tool, torch: of.torch,
      x: m.x, y: 1.55, z: m.z, fx: m.fx, fy: -0.08, fz: m.fz };
  }
  // 妖刀：目の前の偽物を斬る
  function slash(a, range) {
    const m = world.mirror; if (!m || m.form !== 'walk') return false;
    const dx = m.x - a.x, dz = m.z - a.z, d = Math.hypot(dx, dz);
    if (d > range + 0.5 || (dx * a.fx + dz * a.fz) / (d || 1) < 0.2) return false;
    vanish(); return '偽物';
  }
  let hitAt = -9;
  function interactables() {
    if (!world.mirror || broken()) return [];
    const s = spot();
    return [{ x: s.x + Math.sin(s.ry) * 0.6, z: s.z, r: 1.6, key: 'mirror', label: () => `鏡をたたいて割る（あと${MIRROR.hits - world.mirror.hits}回）`,
      act: () => {
        if (world.time - hitAt < 0.6) return {};
        hitAt = world.time; world.mirror.hits++;
        const noise = { x: s.x + Math.sin(s.ry), z: s.z, r: MIRROR.noise };
        if (broken()) vanish();
        return { sound: broken() ? 'slash' : 'locked', msg: broken() ? '鏡が割れた！　偽物は消えた' : 'ピシッ……　鏡にひびが入った', noise };
      } }];
  }
  // ---------- 見た目 ----------
  const texs = [0, 1, 2, 3].map((n) => tex(drawMirror(n)));
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 2.1), new THREE.MeshLambertMaterial({ map: texs[0], emissive: 0x10161c }));
  mesh.visible = false; scene.add(mesh);
  let cracks = 0, said = false;
  function sync(me, say, on) {
    const m = world.mirror;
    mesh.visible = !!m && on;
    if (!mesh.visible) return;
    const s = spot(), h = Math.min(3, m.hits);
    mesh.position.set(s.x, 1.3, s.z); mesh.rotation.y = s.ry; mesh.material.map = texs[h];
    const near = Math.hypot(me.x - s.x, me.z - s.z) < 7;
    if (h > cracks && near) SND.hiss();
    cracks = h;
    if (near && !said && h === 0) { said = true; say('廊下の奥に、大きな鏡がある……　映っているのは、だれ？', 4); }
  }
  return { simulate, sync, interactables, slash, appear, fakePlayer, vanish, spot, broken, SPOTS };
}
