// トイレの花子さん：七不思議と、呪いの日記の固有敵をかねる。
// ・ふだんは、トイレの3番目の個室にいる小さい姿（sealed）。
// ・呪いの日記を使うと封が解け、少したってから、遠くに徘徊の姿（roam）で現れる。
// ・状態は world.hanako（全員で同じ）。動かすのは親（simulate）、見た目を合わせるのは全員（sync）。
import * as THREE from '../vendor/three.module.js';
import { TUNE } from './tools.js';
import { createPather } from './path.js';
import { segPlane, shear, ANIMS } from './anim.js';

const C = { hair: '#08080a', hair2: '#16161a', skin: '#c9c3ba', skin2: '#a9a49c', white: '#d8d6cf', red: '#a30c18', red2: '#6c0812', blood: '#c01020', black: '#050506', teeth: '#e8e4da' };

function cv(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function rect(g, col, x, y, w, h) { g.fillStyle = col; g.fillRect(x, y, w, h); }
// 赤いところだけを光る絵（暗がりでも見える）に分ける
function glowOf(c) {
  const [o, g] = cv(c.width, c.height), d = c.getContext('2d').getImageData(0, 0, c.width, c.height), q = g.createImageData(c.width, c.height);
  for (let i = 0; i < d.data.length; i += 4) if (d.data[i + 3] && d.data[i] > 120 && d.data[i + 1] < 50 && d.data[i + 2] < 60) { q.data[i] = d.data[i]; q.data[i + 1] = d.data[i + 1]; q.data[i + 2] = d.data[i + 2]; q.data[i + 3] = 255; }
  g.putImageData(q, 0, 0); return o;
}
// 徘徊の姿（28×64）：伸びた体、腰までの髪が顔の半分をかくす、長い首と腕、耳まで裂けた口、破れた赤いスカート、つま先立ち
export function drawRoam() {
  const [c, g] = cv(28, 64);
  // うしろ髪（腰まで）
  rect(g, C.hair, 8, 2, 12, 40); rect(g, C.hair2, 9, 14, 2, 28); rect(g, C.hair, 7, 22, 2, 20); rect(g, C.hair, 19, 22, 2, 16);
  // 首（長い）と顔
  rect(g, C.skin2, 13, 14, 3, 12);
  rect(g, C.skin, 10, 3, 9, 12); rect(g, C.skin2, 10, 13, 9, 2);
  // 顔の左半分は、前髪でかくす
  rect(g, C.hair, 9, 1, 11, 4); rect(g, C.hair, 8, 4, 6, 13); rect(g, C.hair2, 11, 5, 1, 10);
  // 右の目（白目に、赤い筋と小さい黒目）
  rect(g, C.teeth, 15, 6, 3, 2); rect(g, C.black, 16, 6, 1, 2); rect(g, C.blood, 15, 8, 1, 6); rect(g, C.blood, 17, 8, 1, 4);
  // 口：耳まで裂けて、中は真っ赤。歯がならぶ
  rect(g, C.black, 11, 10, 9, 1); rect(g, C.blood, 11, 11, 9, 3); rect(g, C.red2, 13, 12, 5, 2); rect(g, C.teeth, 12, 11, 1, 1); rect(g, C.teeth, 14, 11, 1, 1); rect(g, C.teeth, 16, 11, 1, 1); rect(g, C.teeth, 18, 11, 1, 1);
  rect(g, C.black, 19, 9, 1, 1); rect(g, C.black, 20, 8, 1, 1);
  // 白い上着（短い）
  rect(g, C.white, 10, 26, 9, 8); rect(g, '#bdbbb4', 10, 32, 9, 2);
  // 長い腕（ひざより下まで）と、細く長い指
  rect(g, C.skin2, 8, 27, 2, 20); rect(g, C.skin2, 19, 27, 2, 22);
  for (const x of [7, 8, 9]) rect(g, C.skin, x, 47, 1, 4);
  for (const x of [19, 20, 21]) rect(g, C.skin, x, 49, 1, 4);
  // 赤いスカート（花子さんの目印）：下に向かって広がり、すそはやぶれてギザギザ
  for (let y = 34; y < 54; y++) { const k = (y - 34) / 20, l = Math.round(10 - k * 4), r = Math.round(19 + k * 5); rect(g, (y % 5 === 0) ? C.red2 : C.red, l, y, r - l, 1); }
  for (let x = 6; x < 25; x++) { const len = 54 + ((x * 7) % 5); for (let y = 54; y < len; y++) rect(g, C.red, x, y, 1, 1); }
  rect(g, C.red2, 12, 40, 1, 12); rect(g, C.red2, 17, 38, 1, 14);
  // 細い足（つま先立ち）
  rect(g, C.skin2, 12, 58, 2, 5); rect(g, C.skin2, 16, 58, 2, 5); rect(g, C.skin, 12, 62, 1, 2); rect(g, C.skin, 16, 62, 1, 2);
  return c;
}
// 七不思議の姿（16×26）：おかっぱ、白い服、赤いスカート、目から赤い筋
export function drawSeal() {
  const [c, g] = cv(16, 26);
  rect(g, C.hair, 3, 1, 10, 9); rect(g, C.hair, 2, 4, 2, 6); rect(g, C.hair, 12, 4, 2, 6);
  rect(g, C.skin, 4, 4, 8, 7); rect(g, C.hair, 4, 3, 8, 2);
  rect(g, C.black, 5, 6, 2, 2); rect(g, C.black, 9, 6, 2, 2);
  rect(g, C.blood, 5, 8, 1, 7); rect(g, C.blood, 10, 8, 1, 6);
  rect(g, C.red2, 7, 10, 2, 1);
  rect(g, C.white, 4, 11, 8, 6); rect(g, C.skin, 3, 12, 1, 5); rect(g, C.skin, 12, 12, 1, 5);
  rect(g, C.red, 3, 16, 10, 7); rect(g, C.red2, 5, 17, 1, 6); rect(g, C.red2, 10, 17, 1, 6);
  rect(g, C.skin2, 5, 23, 2, 3); rect(g, C.skin2, 9, 23, 2, 3);
  return c;
}
const tex = (c) => { const t = new THREE.CanvasTexture(c); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace; return t; };

export function createHanako(scene, level, world, hooks = {}) {
  const T = TUNE.hanako, opt = { enabled: true };
  const SEAL = level.landmarks.hanako || { x: 57, z: 19.6 };   // 3番目の個室
  let path = null, pathT = 0, pathFor = '';
  const make = (c, size, lift) => {
    const w = c.width * size, h = c.height * size, gl = glowOf(c);
    const bm = new THREE.Mesh(segPlane(w, h), new THREE.MeshLambertMaterial({ map: tex(c), alphaTest: 0.5, side: THREE.DoubleSide, emissive: 0x1a1a1a }));
    const gm = new THREE.Mesh(segPlane(w, h), new THREE.MeshBasicMaterial({ map: tex(gl), transparent: true, alphaTest: 0.5, fog: false, depthWrite: false }));
    gm.position.z = 0.01;
    const g = new THREE.Group(); g.add(bm, gm); g.visible = false; scene.add(g);
    return { g, bm, gm, h, lift };
  };
  const seal = make(drawSeal(), 0.045, 0), roam = make(drawRoam(), 0.043, 0.28);

  function reset() { world.hanako = { form: 'sealed', x: SEAL.x, z: SEAL.z }; world.flags.curse = false; }
  // ---- 経路（path.js）：扉を開けて、階段も使う。0.6秒ごとに作り直す ----
  const W = level.W, H = level.H, pather = createPather(level), WAY = { doors: true, stairs: true };
  function farSpot(players, minD) {
    for (let k = 0; k < 300; k++) {
      const x = Math.floor(Math.random() * W), y = Math.floor(Math.random() * H);
      if (!pather.passable(x, y, true) || level.at(x, y) === 'D') continue;
      const r = level.roomAt(x + 0.5, y + 0.5); if (r && r.type === 'stairs') continue;
      if (level.enemyBlocked(x, y)) continue;
      if (players.some((p) => Math.hypot(x + 0.5 - p.x, y + 0.5 - p.z) < minD)) continue;
      return { x: x + 0.5, z: y + 0.5 };
    }
    return null;
  }
  function pickTarget(h, players) {
    const c = players.filter((p) => !p.down);
    h.tg = c.length ? c[Math.floor(Math.random() * c.length)].id : null;
    h.tt = T.retarget[0] + Math.random() * (T.retarget[1] - T.retarget[0]);
  }
  function release() {   // 呪いの日記
    world.flags.curse = true;
    world.hanako = { form: 'gone', x: SEAL.x, z: SEAL.z, goneT: T.first };
  }
  function spawn(players) {
    const h = world.hanako, s = farSpot(players, T.far); if (!s) { h.goneT = 3; return; }
    Object.assign(h, { form: 'roam', x: s.x, z: s.z, mode: 'roam', lost: 0, stun: 0 }); pickTarget(h, players);
  }
  function stun(sec) { const h = world.hanako; if (h && h.form === 'roam') h.stun = Math.max(h.stun || 0, sec); }
  function lure(spots, sec) {   // 放送：いまいる階のスピーカーへ
    const h = world.hanako; if (!h || h.form !== 'roam') return;
    const s = spots.find((o) => o.floor === level.floorOf(h.z)); if (s) h.lure = { x: s.x, z: s.y, t: sec };
  }
  // 個室をノックする音。near：まちがえたときは、すぐ近くまで来る
  function knock(at, near) {
    const h = world.hanako; if (!h || !world.flags.curse) return;
    if (h.form === 'gone') { h.goneT = Math.min(h.goneT, near ? 1 : 4); return; }
    h.lure = { x: at.x, z: at.z, t: 25, touch: true };
    if (!near || Math.hypot(h.x - at.x, h.z - at.z) < 9) return;
    const dist = pather.field(at.x, at.z, WAY), cells = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const d = dist[y * W + x]; if (d >= 7 && d <= 10 && level.floorOf(y) === level.floorOf(at.z) && !level.enemyBlocked(x, y)) cells.push({ x, y }); }
    const c = cells[Math.floor(Math.random() * cells.length)];
    if (c) { h.x = c.x + 0.5; h.z = c.y + 0.5; path = null; }
  }
  function banish(sec = T.gone) { const h = world.hanako; if (h && h.form === 'roam') { h.form = 'gone'; h.goneT = sec; } }

  function simulate(dt, players, enabled) {
    const h = world.hanako, ev = [];
    if (!h || !enabled || !world.flags.curse) return ev;
    if (h.form === 'gone') { h.goneT -= dt; if (h.goneT <= 0) spawn(players); return ev; }
    if (h.form !== 'roam') return ev;
    if (h.stun > 0) { h.stun -= dt; return ev; }
    h.tt -= dt;
    let tg = players.find((p) => p.id === h.tg);
    if (!tg || tg.down || h.tt <= 0) { pickTarget(h, players); tg = players.find((p) => p.id === h.tg); }
    if (!tg) return ev;
    // 見える範囲（せまい）に、隠れていない人がいたら追いかける
    let seen = null;
    for (const p of players) {
      if (p.down || p.hidden) continue;
      const d = Math.hypot(p.x - h.x, p.z - h.z);
      if (d < T.sight && los(h.x, h.z, p.x, p.z) && (!seen || d < seen.d)) seen = { p, d };
    }
    if (seen) { h.mode = 'chase'; h.lost = 0; h.chaseId = seen.p.id; }
    else if (h.mode === 'chase') { h.lost += dt; if (h.lost > T.lose) h.mode = 'roam'; }
    // 校内放送が流れている間は、そちらへ引きつけられる（目の前の人を追っているときは別）
    if (h.lure) { h.lure.t -= dt; if (h.lure.t <= 0) h.lure = null; }
    const goal = h.mode !== 'chase' && h.lure ? h.lure : h.mode === 'chase' ? (players.find((p) => p.id === h.chaseId) || tg) : tg;
    // 経路
    pathT -= dt;
    const key = Math.floor(goal.x) + ',' + Math.floor(goal.z);
    if (!path || pathT <= 0 || pathFor !== key) { path = pather.field(goal.x, goal.z, WAY); pathT = 0.6; pathFor = key; }
    const here = path[Math.floor(h.z) * W + Math.floor(h.x)], best = pather.next(path, h.x, h.z, true);
    const sp = h.mode === 'chase' ? T.chase : T.roam;
    if (best?.warp) { h.x = best.x + 0.5; h.z = best.y + 0.5; }   // 階段で別の階へ
    else if (best) {
      const d = level.doorAtCell(best.x, best.y);
      if (d && d.open < 0.9) { if (!d.target) { d.target = 1; ev.push({ type: 'door', id: d.id }); } }
      else {
        const tx = best.x + 0.5 - h.x, tz = best.y + 0.5 - h.z, l = Math.hypot(tx, tz) || 1;
        h.x += tx / l * sp * dt; h.z += tz / l * sp * dt; h.face = Math.atan2(tx, tz);
      }
    } else if ((here === 0 || Math.hypot(goal.x - h.x, goal.z - h.z) < 1.2) && (goal !== h.lure || h.lure.touch)) {
      const tx = goal.x - h.x, tz = goal.z - h.z, l = Math.hypot(tx, tz) || 1; h.x += tx / l * sp * dt; h.z += tz / l * sp * dt;
    }
    // 触れた
    for (const p of players) if (!p.down && !p.hidden && Math.hypot(p.x - h.x, p.z - h.z) < 0.8) { ev.push({ type: 'hanako', id: 'hanako', player: p.id }); break; }
    return ev;
  }
  const los = (ax, az, bx, bz) => {
    const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / 0.3);
    for (let i = 1; i < n; i++) { const x = ax + (bx - ax) * i / n, z = az + (bz - az) * i / n; if (level.blocked(Math.floor(x), Math.floor(z))) return false; }
    return true;
  };
  function sync(cam, t) {
    const h = world.hanako;
    const showSeal = !!h && h.form === 'sealed' && world.lurker?.form !== 'walk', showRoam = !!h && h.form === 'roam' && opt.enabled;
    seal.g.visible = showSeal; roam.g.visible = showRoam;
    if (showSeal) {
      seal.g.position.set(SEAL.x, seal.h / 2, SEAL.z);
      seal.g.rotation.y = Math.atan2(cam.position.x - SEAL.x, cam.position.z - SEAL.z);
      shear(seal.bm.geometry, t, ANIMS.hanakoSeal, 1); shear(seal.gm.geometry, t, ANIMS.hanakoSeal, 1);
    }
    if (showRoam) {
      roam.g.position.set(h.x, roam.h / 2 + roam.lift + Math.sin(t * 1.4) * 0.04, h.z);
      roam.g.rotation.y = Math.atan2(cam.position.x - h.x, cam.position.z - h.z);
      const sp = h.stun > 0 ? { sway: [0.03, 9], head: [0.8, 0.05, 14] } : ANIMS.hanakoRoam;
      shear(roam.bm.geometry, t, sp, 3); shear(roam.gm.geometry, t, sp, 3);
    }
  }
  return { reset, release, spawn, stun, banish, lure, knock, simulate, sync, opt, SEAL };
}
