// 学校の七不思議のうち、音楽室のピアノと、二宮金次郎像。
// ・ピアノ：ときどき、ひとりでに鳴る。鳴っている間は、2階の影法師が寄ってくる。ふたを閉じれば、しばらく静かになる。
// ・金次郎像：夜の1階の廊下を歩きまわる。目が見えないので、止まっていれば通り過ぎる。音（足音）を聞くと寄ってきて、
//   動いている人にぶつかると、ハートが1つ減る。閉まった扉は開けられない。妖刀で斬ると、しばらく出てこない。
// 状態は world.piano / world.kinjiro（全員で同じ）。動かすのは親（simulate）、見た目と音は全員（sync）。
import * as THREE from '../vendor/three.module.js';
import { createPather } from './path.js';
import * as SND from './sound.js';

export const WONDER = {   // 数字は仮。ここだけ直せばよい
  piano: { first: 45, play: 10, every: [50, 90], closed: 120, lure: 18 },
  kinjiro: { first: 60, walk: 0.9, chase: 2.2, hearWalk: 5, hearRun: 11, gone: 25, slain: 180, warn: 9 },
  // 肖像画：ピアノが静かな間だけ目をさます。after はピアノがやんでから目をさますまで、tell は見つめられて影法師にばれるまでの秒、
  //         turn は視点を引っぱる速さ（ラジアン毎秒）、hold は引っぱりきったあと動かせる幅、lure は影法師が寄ってくる距離
  portrait: { after: 4, tell: 3, turn: 5, hold: 0.12, see: 20, lure: 30 },
  // 人体模型：walk は速さ、wake はこの距離に来たら動きだす、rest はぶつかったあと休む秒
  doll: { walk: 2.2, wake: 6, see: 13, rest: 30, slain: 180, giveUp: 8 },
};

// 1回のプレイで出る七不思議。ぜんぶ出すと多いので、この中から毎回ランダムに選ぶ
export const SEVEN = ['piano', 'kinjiro', 'doll', 'portrait', 'mirror'];   // ピアノ・金次郎像・人体模型・肖像画・鏡（花子さんは呪いの日記で出るので数えない。石こう像は飾りで毎回いる）
// いまは、人数に関係なくぜんぶ出す。増えてしぼりたくなったら、例：(players >= 3 ? 3 : 2)
export const sevenCount = (players) => SEVEN.length;
export const rollSeven = (players) => [...SEVEN].sort(() => Math.random() - 0.5).slice(0, sevenCount(players));

function cv(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
const rect = (g, col, x, y, w, h) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
// 二宮金次郎像（20×32）：はちまき、背中のまき、手に本。目は閉じたまま、黒い筋が流れている
export function drawKinjiro(step = 0) {
  const [c, g] = cv(20, 32);
  const S = '#7d8a80', D = '#56625a', L = '#9aa89c', K = '#111412', W = '#5a4a36', W2 = '#403426';
  for (let i = 0; i < 4; i++) { rect(g, i % 2 ? W : W2, 1, 8 + i * 3, 18, 2); rect(g, '#8a7658', 1, 8 + i * 3, 1, 2); rect(g, '#8a7658', 18, 8 + i * 3, 1, 2); }  // まき
  rect(g, D, 6, 0, 8, 4); rect(g, S, 6, 3, 8, 8); rect(g, L, 6, 2, 8, 1);            // 頭とはちまき
  rect(g, K, 8, 6, 2, 1); rect(g, K, 11, 6, 2, 1); rect(g, K, 8, 7, 1, 4); rect(g, K, 12, 7, 1, 3); rect(g, D, 9, 9, 3, 1);
  rect(g, S, 5, 11, 10, 11); rect(g, D, 9, 11, 1, 6); rect(g, D, 5, 19, 10, 1);       // 着物
  rect(g, S, 3, 12, 2, 6); rect(g, S, 15, 12, 2, 6);
  rect(g, '#c8c4b4', 5, 16, 10, 4); rect(g, K, 10, 16, 1, 4); rect(g, D, 6, 17, 3, 1); rect(g, D, 12, 18, 2, 1);   // 本
  rect(g, L, 4, 17, 2, 2); rect(g, L, 14, 17, 2, 2);
  rect(g, D, 6, 22, 3, step ? 6 : 8); rect(g, D, 11, 22, 3, step ? 8 : 6);            // 足
  rect(g, S, 5, step ? 28 : 30, 4, 2); rect(g, S, 11, step ? 30 : 28, 4, 2);
  return c;
}
// 人体模型（18×34）：左半分は肌、右半分は皮がなく、筋肉と内臓が見える。目は片方だけ、まぶたがない
export function drawDoll(step = 0) {
  const [c, g] = cv(18, 34);
  const S = '#d8b79a', S2 = '#b8937a', M = '#a83a32', M2 = '#6e201c', W = '#e8e2d4', K = '#120c0c', O = '#c8787a', L = '#7a2a3a', I = '#c9a05a';
  rect(g, S, 5, 1, 4, 8); rect(g, M, 9, 1, 4, 8); rect(g, M2, 11, 2, 1, 6);                 // 頭
  rect(g, K, 6, 4, 2, 1); rect(g, W, 10, 3, 3, 3); rect(g, K, 11, 4, 1, 1);                // 目
  rect(g, S2, 6, 7, 3, 1); rect(g, W, 9, 7, 3, 1); rect(g, K, 10, 7, 1, 1);                // 口（歯がむき出し）
  rect(g, S2, 7, 9, 2, 2); rect(g, M2, 9, 9, 2, 2);
  rect(g, S, 4, 11, 5, 11); rect(g, M2, 9, 11, 5, 11);                                     // 胴
  for (let y = 12; y < 17; y += 2) rect(g, W, 9, y, 4, 1);                                 // あばら
  rect(g, O, 10, 13, 2, 3); rect(g, L, 9, 17, 4, 2); rect(g, I, 9, 19, 4, 1); rect(g, O, 10, 20, 3, 1); rect(g, I, 11, 21, 2, 1);
  rect(g, S, 2, 11, 2, 10); rect(g, S2, 2, 21, 2, 2);                                      // 腕
  rect(g, M, 14, 11, 2, 10); rect(g, W, 15, 14, 1, 4); rect(g, M2, 14, 21, 2, 2);
  rect(g, S, 5, 22, 3, step ? 9 : 11); rect(g, M, 10, 22, 3, step ? 11 : 9); rect(g, M2, 11, 23, 1, 7);   // 足
  rect(g, S2, 4, step ? 31 : 33, 4, 1); rect(g, M2, 10, step ? 33 : 31, 4, 1);
  return c;
}
// 音楽室の肖像画（22×28）。look：黒目の向き（-1 左・0 正面・1 右）、null は眠っている（目を閉じている）
export function drawPortrait(look = null) {
  const [c, g] = cv(22, 28);
  rect(g, '#b08a3a', 0, 0, 22, 28); rect(g, '#6a5020', 1, 1, 20, 26); rect(g, '#1e1914', 2, 2, 18, 24);
  rect(g, '#8a8a90', 5, 4, 12, 13); rect(g, '#6c6c74', 4, 8, 2, 11); rect(g, '#6c6c74', 16, 8, 2, 11);   // 白いかつら
  rect(g, '#c8b090', 7, 7, 8, 11); rect(g, '#a89070', 10, 11, 2, 3);
  rect(g, '#14161a', 5, 19, 12, 7); rect(g, '#e8e0d0', 9, 19, 4, 4);                                        // 服とえり
  if (look === null) { rect(g, '#5a4636', 8, 10, 2, 1); rect(g, '#5a4636', 12, 10, 2, 1); rect(g, '#7a4a40', 9, 15, 4, 1); }
  else {
    rect(g, '#f4f0e6', 7, 9, 3, 3); rect(g, '#f4f0e6', 12, 9, 3, 3);
    rect(g, '#c01020', 8 + look, 10, 1, 2); rect(g, '#c01020', 13 + look, 10, 1, 2);
    rect(g, '#3a0c10', 9, 15, 4, 2);
  }
  return c;
}
// ピアノの鍵の上に出る、白い手（10×12）
export function drawHand() {
  const [c, g] = cv(10, 12);
  const S = '#d6d2cc', D = '#8e8a88';
  for (const [x, h] of [[1, 5], [3, 7], [5, 7], [7, 6]]) rect(g, S, x, 7 - h, 1, h);
  rect(g, S, 1, 6, 7, 4); rect(g, S, 8, 7, 2, 2); rect(g, D, 2, 10, 5, 2);
  return c;
}
const tex = (c) => { const t = new THREE.CanvasTexture(c); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace; return t; };

export function createWonders(scene, level, world, kage) {
  const T = WONDER;
  const on = (name) => (world.seven || []).includes(name);
  const P = level.landmarks.piano;
  const pather = createPather(level);
  // 金次郎像が歩く場所：1階の廊下
  const spots = [];
  for (let y = 0; y < level.H; y++) for (let x = 0; x < level.W; x++)
    if (level.floorOf(y) === 0 && level.at(x, y) === '.' && !level.roomAt(x + 0.5, y + 0.5) && pather.passable(x, y)) spots.push({ x: x + 0.5, z: y + 0.5 });
  const randomSpot = (players, minD) => {
    const ok = spots.filter((s) => players.every((p) => Math.hypot(s.x - p.x, s.z - p.z) >= minD));
    return ok[Math.floor(Math.random() * ok.length)] || null;
  };
  const piano = () => (world.piano ||= { until: 0, next: world.time + T.piano.first });
  const kin = () => (world.kinjiro ||= { form: 'wait', t: T.kinjiro.first });
  const playing = () => !!world.piano && world.time < world.piano.until;

  function play() { const s = piano(); s.until = world.time + T.piano.play; s.next = s.until + T.piano.every[0] + Math.random() * (T.piano.every[1] - T.piano.every[0]); }
  function appear(players, at) {
    const s = at || randomSpot(players, 12); if (!s) return;
    Object.assign(kin(), { form: 'walk', x: s.x, z: s.z, goal: null, chase: null });
  }
  let noiseT = 0, path = null, pathT = 0, pathKey = '';
  function simulate(dt, players, enabled) {
    const ev = [];
    if (!enabled) { if (world.kinjiro?.form === 'walk') world.kinjiro = { form: 'wait', t: 10 }; if (world.piano) world.piano.until = 0; return ev; }
    // ピアノ
    if (P && on('piano')) {
      const s = piano();
      if (world.time >= s.next) play();
      if (playing() && (noiseT -= dt) <= 0) { noiseT = 1; kage.noise(P.x, P.z + 1.5, T.piano.lure); }
    }
    if (on('doll')) simDoll(dt, players, ev); else if (world.doll) world.doll = null;
    if (on('portrait')) simPortrait(dt, players, ev);
    // 金次郎像
    const k = kin();
    if (!on('kinjiro')) { if (k.form === 'walk') world.kinjiro = { form: 'wait', t: 10 }; return ev; }
    if (k.form === 'wait') { k.t -= dt; if (k.t <= 0) appear(players); return ev; }
    const near = players.filter((p) => !p.down && !p.hidden && !String(p.id).startsWith('b') && level.floorOf(p.z) === 0);
    for (const p of near) {
      const d = Math.hypot(p.x - k.x, p.z - k.z);
      if ((p.mv === 2 && d < T.kinjiro.hearRun) || (p.mv === 1 && d < T.kinjiro.hearWalk)) {
        // 気づいた瞬間に叫ぶ（追っている間は、くり返さない）
        if (!k.chase && world.time - (k.shoutAt ?? -99) > 5) { k.shoutAt = world.time; ev.push({ type: 'kinshout', x: k.x, z: k.z, player: p.id }); }
        k.chase = { x: p.x, z: p.z, t: 3 };
      }
      if (p.mv && d < 0.8) { ev.push({ type: 'kinjiro', player: p.id }); world.kinjiro = { form: 'wait', t: T.kinjiro.gone }; return ev; }
    }
    if (k.chase && (k.chase.t -= dt) <= 0) k.chase = null;
    if (!k.goal || Math.hypot(k.goal.x - k.x, k.goal.z - k.z) < 0.6) k.goal = randomSpot([], 0);
    const goal = k.chase || k.goal;
    const key = Math.floor(goal.x) + ',' + Math.floor(goal.z);
    if ((pathT -= dt) <= 0 || pathKey !== key) { path = pather.field(goal.x, goal.z); pathT = 0.8; pathKey = key; }
    const n = pather.next(path, k.x, k.z);
    const gx = n ? n.x + 0.5 : goal.x, gz = n ? n.y + 0.5 : goal.z, l = Math.hypot(gx - k.x, gz - k.z);
    const reachable = n || Math.floor(k.x) + ',' + Math.floor(k.z) === key;
    if (!reachable) { k.goal = null; k.chase = null; return ev; }
    const step = Math.min(l, (k.chase ? T.kinjiro.chase : T.kinjiro.walk) * dt);
    if (l > 0.01) { k.x += (gx - k.x) / l * step; k.z += (gz - k.z) / l * step; }
    return ev;
  }
  // ---- 肖像画：音楽室の中で、絵が見える所にいると視点が絵に引っぱられる。見つめ続けると影法師にばれる ----
  const Q = level.landmarks.portrait, room = level.map.rooms.find((r) => r.id === 'music');
  const awake = () => !!Q && on('portrait') && !playing() && world.time - (world.piano?.until || 0) > T.portrait.after;
  function seenBy(p) {   // 絵からこの人が見えるか
    if (!Q || !room || p.hidden || p.down) return false;
    if (p.x < room.x || p.x > room.x + room.w || p.z < room.y || p.z > room.y + room.h) return false;
    const dx = p.x - Q.x, dz = p.z - Q.z, d = Math.hypot(dx, dz), n = Math.ceil(d / 0.2);
    if (d > T.portrait.see) return false;
    for (let i = 1; i < n; i++) { const x = Q.x + dx * i / n, z = Q.z + dz * i / n; if (level.landmarks.cover.some((b) => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1)) return false; }
    return true;
  }
  const stared = {};
  function simPortrait(dt, players, ev) {
    for (const p of players) {
      if (String(p.id).startsWith('b')) continue;
      stared[p.id] = awake() && seenBy(p) ? (stared[p.id] || 0) + dt : 0;
      if (stared[p.id] >= T.portrait.tell) { stared[p.id] = 0; kage.noise(p.x, p.z, T.portrait.lure); ev.push({ type: 'gaze', player: p.id }); }
    }
  }
  // 自分の視点の引っぱり（それぞれの画面で）。操作しても、絵の方へ戻される
  let held = false;
  function gaze(dt, me) {
    const now = awake() && seenBy({ x: me.x, z: me.z, hidden: !!me.hiding || me.life === 'ghost', down: me.life !== 'ok' });
    const first = now && !held; held = now;
    if (!now) return null;
    const dx = Q.x - me.x, dz = Q.z - me.z, yaw = Math.atan2(-dx, -dz), pitch = Math.atan2(0.2, Math.hypot(dx, dz));
    const diff = Math.atan2(Math.sin(yaw - me.yaw), Math.cos(yaw - me.yaw)), max = T.portrait.turn * dt;
    me.yaw += Math.sign(diff) * Math.min(Math.abs(diff), max);
    me.pitch += (pitch - me.pitch) * Math.min(1, dt * 6);
    return { first };
  }
  // ---- 人体模型：理科室に立っている。だれも見ていない間だけ、近づいてくる。閉まった扉は開けられない ----
  const sci = level.map.rooms.find((r) => r.id === 'science');
  const home = sci ? { x: sci.x + sci.w - 0.9, z: sci.y + sci.h - 1.6 } : null;
  const doll = () => (world.doll ||= { x: home.x, z: home.z, awake: false, moving: false, rest: 0, lost: 0 });
  const goHome = (rest) => { world.doll = { x: home.x, z: home.z, awake: false, moving: false, rest, lost: 0 }; };
  const clear = (a, b) => {   // 間に壁や閉まった扉がないか
    const d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(d / 0.3);
    for (let i = 1; i < n; i++) if (level.blocked(Math.floor(a.x + (b.x - a.x) * i / n), Math.floor(a.z + (b.z - a.z) * i / n))) return false;
    return true;
  };
  const watches = (p, m) => {
    const dx = m.x - p.x, dz = m.z - p.z, d = Math.hypot(dx, dz);
    return d < T.doll.see && level.floorOf(p.z) === level.floorOf(m.z) && (dx * p.fx + dz * p.fz) / (d || 1) > 0.5 && clear(p, m);
  };
  let dollPath = null, dollT = 0, dollKey = '';
  function simDoll(dt, players, ev) {
    if (!home) return;
    const m = doll();
    if (m.rest > 0) { m.rest -= dt; m.moving = false; return; }
    const people = players.filter((p) => !p.down && !p.hidden && !String(p.id).startsWith('b'));
    const near = people.filter((p) => level.floorOf(p.z) === level.floorOf(m.z)).map((p) => ({ p, d: Math.hypot(p.x - m.x, p.z - m.z) })).sort((a, b) => a.d - b.d)[0];
    if (!m.awake) { if (near && near.d < T.doll.wake && clear(m, near.p)) m.awake = true; return; }
    if (people.some((p) => watches(p, m))) { m.moving = false; return; }   // 見られている間は、ぴたりと止まる
    m.moving = false;
    let step = null;
    if (near) {
      const key = Math.floor(near.p.x) + ',' + Math.floor(near.p.z);
      if ((dollT -= dt) <= 0 || dollKey !== key) { dollPath = pather.field(near.p.x, near.p.z); dollT = 0.6; dollKey = key; }
      const n = pather.next(dollPath, m.x, m.z);
      if (n) step = { x: n.x + 0.5, z: n.y + 0.5 };
      else if (Math.floor(m.x) + ',' + Math.floor(m.z) === key) step = near.p;
    }
    if (!step) { if ((m.lost += dt) > T.doll.giveUp) goHome(0); return; }   // 道がない（扉が閉まっている）と、元の場所へ
    m.lost = 0; m.moving = true;
    const l = Math.hypot(step.x - m.x, step.z - m.z), s = Math.min(l, T.doll.walk * dt);
    if (l > 0.01) { m.x += (step.x - m.x) / l * s; m.z += (step.z - m.z) / l * s; }
    if (near.d < 0.8) { ev.push({ type: 'doll', player: near.p.id }); goHome(T.doll.rest); }
  }
  // 妖刀：目の前の金次郎像・人体模型を斬る
  function slash(a, range) {
    const inFront = (o) => { const dx = o.x - a.x, dz = o.z - a.z, d = Math.hypot(dx, dz); return d <= range + 0.5 && (dx * a.fx + dz * a.fz) / (d || 1) >= 0.2; };
    if (on('doll') && world.doll && inFront(world.doll)) { goHome(T.doll.slain); return '人体模型'; }
    const k = world.kinjiro; if (!k || k.form !== 'walk') return false;
    const dx = k.x - a.x, dz = k.z - a.z, d = Math.hypot(dx, dz);
    if (d > range + 0.5 || (dx * a.fx + dz * a.fz) / (d || 1) < 0.2) return false;
    world.kinjiro = { form: 'wait', t: T.kinjiro.slain }; return '金次郎像';
  }
  function interactables() {
    if (!P || !playing()) return [];
    return [{ x: P.x - 1.6, z: P.z, r: 1.9, key: 'piano', hold: 2, holdLabel: 'ふたを閉じている……', label: () => 'ピアノのふたを閉じる（長押し）',
      act: () => { const s = piano(); s.until = 0; s.next = world.time + T.piano.closed; return { sound: 'locked', msg: 'ふたを閉じた……　音がやんだ' }; } }];
  }

  // ---------- 見た目と音 ----------
  const frames = [tex(drawKinjiro(0)), tex(drawKinjiro(1))];
  const h = 1.6, body = new THREE.Mesh(new THREE.PlaneGeometry(h * 20 / 32, h), new THREE.MeshLambertMaterial({ map: frames[0], alphaTest: 0.5, side: THREE.DoubleSide, emissive: 0x151a16 }));
  body.visible = false; scene.add(body);
  const handTex = tex(drawHand());
  const hands = P ? [-0.3, 0.28].map((dz) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.24), new THREE.MeshBasicMaterial({ map: handTex, alphaTest: 0.5, side: THREE.DoubleSide, color: 0xb8bcc8 }));
    m.rotation.set(-Math.PI / 2, 0, -Math.PI / 2); m.position.set(P.x - 0.98, 0.82, P.z + dz); m.visible = false; scene.add(m); return m;
  }) : [];
  const faceTex = new Map([null, -1, 0, 1].map((v) => [v, tex(drawPortrait(v))]));
  const face = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.4), new THREE.MeshLambertMaterial({ map: faceTex.get(null), emissive: 0x141010 }));
  face.visible = !!Q; if (Q) face.position.set(Q.x, 1.8, Q.z); scene.add(face);
  function syncPortrait(me) {
    if (!Q) return;
    const look = awake() ? (me.x < Q.x - 1.2 ? -1 : me.x > Q.x + 1.2 ? 1 : 0) : null;
    face.material.map = faceTex.get(look);
    face.material.emissive.setHex(look === null ? 0x141010 : 0x4a3434);
  }
  const dollTex = [tex(drawDoll(0)), tex(drawDoll(1))];
  const dh = 1.75, dollMesh = new THREE.Mesh(new THREE.PlaneGeometry(dh * 18 / 34, dh), new THREE.MeshLambertMaterial({ map: dollTex[0], alphaTest: 0.5, side: THREE.DoubleSide, emissive: 0x1c1212 }));
  dollMesh.visible = false; scene.add(dollMesh);
  let rattleT = 0, dollSaid = false;
  function syncDoll(cam, t, dt, me, say) {
    const m = world.doll;
    dollMesh.visible = !!m && on('doll');
    if (!dollMesh.visible) return;
    const f = m.moving ? Math.floor(t * 6) % 2 : 0;
    dollMesh.material.map = dollTex[f];
    dollMesh.position.set(m.x, dh / 2, m.z);
    dollMesh.rotation.y = Math.atan2(cam.position.x - m.x, cam.position.z - m.z);
    const d = Math.hypot(m.x - me.x, m.z - me.z), same = level.floorOf(me.z) === level.floorOf(m.z);
    if (m.moving && same && d < 12 && (rattleT -= dt) <= 0) { rattleT = 0.22; SND.stone(Math.max(0.08, 0.5 - d / 24)); }
    if (m.awake && same && d < 6 && !dollSaid) { dollSaid = true; say('人体模型が、さっきと違う場所にある気がする……', 3.5); }
    if (!m.awake) dollSaid = false;
  }
  let phraseT = 0, stepT = 0, warned = false;
  const seen = { x: 0, z: 0, on: false };
  // me：自分の状態。say：画面に出す文
  function sync(cam, t, dt, me, say) {
    const ringing = playing();
    hands.forEach((m, i) => { m.visible = ringing; m.position.y = 0.8 + Math.abs(Math.sin(t * 7 + i * 2)) * 0.07; m.position.z = P.z + (i ? 0.28 : -0.3) + Math.sin(t * 2.3 + i) * 0.14; });
    if (ringing) {
      if ((phraseT -= dt) <= 0) {
        phraseT = 2.6;
        const d = Math.hypot(P.x - me.x, P.z - me.z), same = level.floorOf(me.z) === level.floorOf(P.z);
        SND.piano(same ? Math.max(0.12, 1 - d / 40) : 0.08);
        if (!warned) { say('……どこかで、ピアノが鳴っている', 3); warned = true; }
      }
    } else { phraseT = 0; warned = false; }
    syncDoll(cam, t, dt, me, say);
    syncPortrait(me);
    const k = world.kinjiro, walking = k?.form === 'walk' && on('kinjiro');
    body.visible = walking;
    if (!walking) { seen.on = false; return; }
    if (!seen.on || Math.hypot(k.x - seen.x, k.z - seen.z) > 2) Object.assign(seen, { x: k.x, z: k.z, on: true, warn: false });
    const a = Math.min(1, dt * 10); seen.x += (k.x - seen.x) * a; seen.z += (k.z - seen.z) * a;
    const f = Math.floor(t * (k.chase ? 4 : 1.8)) % 2;
    body.material.map = frames[f];
    body.position.set(seen.x, h / 2 + f * 0.015, seen.z);
    body.rotation.y = Math.atan2(cam.position.x - seen.x, cam.position.z - seen.z);
    const d = Math.hypot(seen.x - me.x, seen.z - me.z);
    if (level.floorOf(me.z) === 0 && d < 16) {
      if ((stepT -= dt) <= 0) { stepT = k.chase ? 0.5 : 1.1; SND.stone(Math.max(0.1, 1 - d / 16)); }
      if (d < T.kinjiro.warn && !seen.warn) { seen.warn = true; say('ゴトン……ゴトン……　近くに何かいる。止まっていれば、気づかれない', 4); }
    }
  }
  return { simulate, sync, interactables, slash, play, appear, gaze };
}
