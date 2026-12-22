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
};

// 1回のプレイで出る七不思議。ぜんぶ出すと多いので、この中から毎回ランダムに選ぶ
export const SEVEN = ['piano', 'kinjiro'];   // ピアノ・金次郎像（花子さんは呪いの日記で出るので数えない。石こう像は飾りで毎回いる）
// いまは候補が2つなので、人数に関係なく両方出す。増えてしぼりたくなったら、例：(players >= 3 ? 3 : 2)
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
  // 妖刀：目の前の金次郎像を斬る
  function slash(a, range) {
    const k = world.kinjiro; if (!k || k.form !== 'walk') return false;
    const dx = k.x - a.x, dz = k.z - a.z, d = Math.hypot(dx, dz);
    if (d > range + 0.5 || (dx * a.fx + dz * a.fz) / (d || 1) < 0.2) return false;
    world.kinjiro = { form: 'wait', t: T.kinjiro.slain }; return true;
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
  return { simulate, sync, interactables, slash, play, appear };
}
