// 影法師：どこにでも出る雑魚の怪異。
// ・暗がりに立っていて、こちらに気づくと近づいてくる（A は背が高くゆっくり、B は揺らめく、C は子どもで速い）。
// ・懐中電灯を当て続けると、ドットがくずれて消える。しばらくすると別の場所に、別の姿でまた出る。
// ・触れられると画面が赤くなって、影は消える（捕まったときの動きは、あとで作る）。
// 影法師の状態（位置・光の当たり具合・くずれ具合）は world.enemies に入れる（全員で共有）。
// simulate() が状態を動かし（マルチでは親だけ）、sync() が見た目を状態に合わせる（全員）。
// 懐中電灯は「プレイヤー全員の分」を受け取るので、あとで人数が増えてもそのまま使える。
import * as THREE from '../vendor/three.module.js';
import { KAGE } from './sprites.js';
import { TUNE } from './tools.js';
import { createPather } from './path.js';
import { shear, segPlane, ANIMS } from './anim.js';

const GLOW = { A: 'ex', B: 'e', C: 'ew' };   // 暗い中でも見える色の文字

function pad(a) { const w = Math.max(...a.map(r => r.length)); return a.map(r => r.padEnd(w, '.').slice(0, w)); }
function paint(def, only) {
  const a = pad(def.art), c = document.createElement('canvas');
  c.width = a[0].length; c.height = a.length;
  const g = c.getContext('2d');
  a.forEach((row, y) => [...row].forEach((ch, x) => {
    if (ch === '.' || !def.pal[ch]) return;
    if (only && !only.includes(ch)) return;
    g.fillStyle = def.pal[ch]; g.fillRect(x, y, 1, 1);
  }));
  return c;
}
function tex(c) {
  const t = new THREE.CanvasTexture(c);
  t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createKagebo(scene, level, world, hooks) {
  const views = new Map();   // id → 見た目（Three.js の物と、くずすための絵）
  const opt = { count: TUNE.kageCount, frozen: false, seeHidden: false };
  const mine = () => world.enemies.filter((e) => e.kind === 'kage');
  const repel = TUNE.curseRepel;
  // 音のした場所への道（同じ場所を目ざす影法師で使いまわす。扉が開け閉めされるので、1秒ごとに作り直す）
  const pather = createPather(level), fields = new Map();
  function wayTo(x, z) {
    const k = Math.floor(x) + ',' + Math.floor(z), f = fields.get(k);
    if (f && world.time - f.at < 1 && world.time >= f.at) return f.dist;
    if (fields.size > 8) fields.clear();
    const dist = pather.field(x, z); fields.set(k, { dist, at: world.time });
    return dist;
  }

  function hitsFurniture(x, z, r) {
    for (const b of level.aabbs) {
      const nx = Math.max(b.x0, Math.min(x, b.x1)), nz = Math.max(b.z0, Math.min(z, b.z1));
      if ((x - nx) ** 2 + (z - nz) ** 2 < r * r) return true;
    }
    return false;
  }
  // 怪異の通れないところ（鍵の部屋は安全地帯。閉じた扉は、開けられる怪異なら開けて通る）
  function blockedAt(x, z, r = 0.28, e = null) {
    for (let cy = Math.floor(z - r); cy <= Math.floor(z + r); cy++)
      for (let cx = Math.floor(x - r); cx <= Math.floor(x + r); cx++)
        if (level.enemyBlocked(cx, cy)) {
          const door = level.doorAtCell(cx, cy);
          if (e && door && !door.key && defOf(e).opensDoors) { if (!door.target) { door.target = 1; e.openedDoor = door.id; } continue; }
          const nx = Math.max(cx, Math.min(x, cx + 1)), nz = Math.max(cy, Math.min(z, cy + 1));
          if ((x - nx) ** 2 + (z - nz) ** 2 < r * r) return true;
        }
    return hitsFurniture(x, z, r);
  }
  // 壁や閉じた扉にさえぎられずに見通せるか
  function canSee(ax, az, bx, bz) {
    const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / 0.25);
    for (let i = 1; i < n; i++) {
      const x = ax + (bx - ax) * i / n, z = az + (bz - az) * i / n;
      if (level.blocked(Math.floor(x), Math.floor(z))) return false;
    }
    return true;
  }
  function freeSpot(players, minDist) {
    for (let tries = 0; tries < 200; tries++) {
      const x = Math.floor(Math.random() * level.W), y = Math.floor(Math.random() * level.H);
      if (level.at(x, y) !== '.' && level.at(x, y) !== 'P') continue;
      const r = level.roomAt(x + 0.5, y + 0.5);
      if (r && r.type === 'stairs') continue;
      if (level.enemyBlocked(x, y)) continue;
      const wx = x + 0.5, wz = y + 0.5;
      if (players.some((p) => Math.hypot(wx - p.x, wz - p.z) < minDist)) continue;
      if (hitsFurniture(wx, wz, 0.35)) continue;
      return { x: wx, z: wz };
    }
    return null;
  }
  const defOf = (e) => KAGE.find((k) => k.id === e.variant);

  // ---------- 状態 ----------
  function spawn(players, at, variant) {
    const spot = at || freeSpot(players, 12);
    if (!spot) return null;
    const e = {
      id: 'kage' + world.nextId++, kind: 'kage',
      variant: variant || KAGE[Math.floor(Math.random() * KAGE.length)].id,
      x: spot.x, z: spot.z, burn: 0, dying: 0, touched: false, aware: false,
      wander: Math.random() * 6.28, wt: 0, pause: false, seed: Math.random(),
    };
    world.enemies.push(e);
    return e;
  }
  function removeState(e) { world.enemies.splice(world.enemies.indexOf(e), 1); }

  function simulate(dt, players, enabled) {
    if (!enabled) { for (const e of mine()) removeState(e); world.respawn = world.respawn.filter((r) => r.kind !== 'kage'); return []; }
    const events = [];
    // また出る
    for (const r of world.respawn) if (r.kind === 'kage') r.t -= dt;
    const ready = world.respawn.filter((r) => r.kind === 'kage' && r.t <= 0);
    world.respawn = world.respawn.filter((r) => !(r.kind === 'kage' && r.t <= 0));
    ready.forEach(() => spawn(players));
    while (mine().length + world.respawn.filter((r) => r.kind === 'kage').length < opt.count) if (!spawn(players)) break;

    for (const e of mine()) {
      const def = defOf(e), h = pad(def.art).length * def.size;
      if (e.dying > 0) {
        e.dying += dt * (e.touched ? 2.5 : 1.2);
        if (e.dying >= 1) { removeState(e); world.respawn.push({ kind: 'kage', t: 15 + Math.random() * 25 }); }
        continue;
      }
      // だれかの懐中電灯が当たっているか
      let lit = false, litBy = null, rate = 1;
      for (const p of players) {
        if (!p.torch || Math.hypot(p.x - e.x, p.z - e.z) > p.range) continue;
        let tx = e.x - p.x, ty = h * 0.6 - p.y, tz = e.z - p.z; const l = Math.hypot(tx, ty, tz) || 1;
        if ((tx * p.fx + ty * p.fy + tz * p.fz) / l > Math.cos(p.angle * 0.85) && canSee(p.x, p.z, e.x, e.z) && (!lit || (p.burnRate || 1) > rate)) { lit = true; litBy = p.id; rate = p.burnRate || 1; }
      }
      e.lit = lit;
      if (lit) {
        if (e.burn === 0 || !e.wasLit) events.push({ type: 'lit', id: e.id });
        e.wasLit = true;
        e.burn += dt * rate; e.aware = true;
        if (e.burn > 1.3) { e.dying = 0.35; events.push({ type: 'kill', id: e.id, by: litBy }); }
        continue;
      }
      e.wasLit = false;
      e.burn = Math.max(0, e.burn - dt * 0.3);

      // いちばん近い、隠れていないプレイヤーを狙う
      let tgt = null, dist = 1e9;
      for (const p of players) {
        if ((p.hidden && !opt.seeHidden) || p.down || p.curse) continue;   // 隠れている人と倒れている人、呪いの日記を持つ人は狙わない
        const d = Math.hypot(p.x - e.x, p.z - e.z); if (d < dist) { dist = d; tgt = p; }
      }
      // 追っていた相手が隠れたら：近くで見ていた影は、隠れ場所の前でしばらく待ちぶせる
      if (!e.lurk && e.aware && (!tgt || dist > 8)) {
        const hid = players.find((p) => p.hidden && !p.ghost && Math.hypot(p.x - e.x, p.z - e.z) < 7);
        if (hid) { e.lurk = { x: hid.hideFront.x, z: hid.hideFront.z, t: 5 + Math.random() * 4 }; e.aware = false; events.push({ type: 'lurk', id: e.id }); }
      }
      if (e.lurk) {
        const lx = e.lurk.x - e.x, lz = e.lurk.z - e.z, ld = Math.hypot(lx, lz);
        if (ld > 0.4 && !opt.frozen) {
          const nx = e.x + lx / ld * def.speed * 0.7 * dt, nz = e.z + lz / ld * def.speed * 0.7 * dt;
          if (!blockedAt(nx, e.z, 0.28, e)) e.x = nx;
          if (!blockedAt(e.x, nz, 0.28, e)) e.z = nz;
        } else e.lurk.t -= dt;
        if (e.lurk.t < 0 || (tgt && dist < 6)) e.lurk = null;
        else continue;
      }
      // 呪いの日記を持つ人の近くからは、よけて離れていく
      const cur = players.find((p) => p.curse && Math.hypot(p.x - e.x, p.z - e.z) < repel);
      if (cur && !opt.frozen) {
        const dx = e.x - cur.x, dz = e.z - cur.z, d0 = Math.hypot(dx, dz) || 1;
        const nx = e.x + dx / d0 * def.speed * 0.8 * dt, nz = e.z + dz / d0 * def.speed * 0.8 * dt;
        if (!blockedAt(nx, e.z, 0.28, e)) e.x = nx;
        if (!blockedAt(e.x, nz, 0.28, e)) e.z = nz;
        e.aware = false; e.invest = null; continue;
      }
      // 音がしたほうを見に行く
      if (e.invest && !e.aware) {
        e.invest.t -= dt;
        const id0 = Math.hypot(e.invest.x - e.x, e.invest.z - e.z);
        if (e.invest.t < 0 || (id0 < 1.2 && !e.invest.stay)) e.invest = null;
        else if (!opt.frozen && id0 >= 1.2) {
          // 道があれば、角や開いた扉を通って向かう。なければ、まっすぐ近づく
          const n = pather.next(wayTo(e.invest.x, e.invest.z), e.x, e.z);
          const gx = n ? n.x + 0.5 : e.invest.x, gz = n ? n.y + 0.5 : e.invest.z, gl = Math.hypot(gx - e.x, gz - e.z) || 1;
          const nx = e.x + (gx - e.x) / gl * def.speed * 0.9 * dt, nz = e.z + (gz - e.z) / gl * def.speed * 0.9 * dt;
          if (!blockedAt(nx, e.z, 0.28, e)) e.x = nx; else e.invest.t -= dt * 3;
          if (!blockedAt(e.x, nz, 0.28, e)) e.z = nz; else e.invest.t -= dt * 3;
          if (e.openedDoor) { events.push({ type: 'door', id: e.openedDoor }); e.openedDoor = null; }
        }
        if (e.invest && !(tgt && dist < 5)) continue;
      }
      if (!tgt) { e.aware = false; tgt = { x: e.x, z: e.z }; dist = 99; }
      const sees = dist < 14 && canSee(e.x, e.z, tgt.x, tgt.z);
      if (sees || dist < 4) e.aware = true; else if (dist > 20) e.aware = false;

      let mx = 0, mz = 0, sp = 0;
      if (opt.frozen) sp = 0;
      else if (e.aware) { mx = (tgt.x - e.x) / dist; mz = (tgt.z - e.z) / dist; sp = def.speed; }
      else {
        e.wt -= dt;
        if (e.wt < 0) { e.wander = Math.random() * 6.28; e.wt = 2 + Math.random() * 4; e.pause = Math.random() < 0.4; }
        if (!e.pause) { mx = Math.cos(e.wander); mz = Math.sin(e.wander); sp = 0.4; }
      }
      if (sp) {
        const nx = e.x + mx * sp * dt, nz = e.z + mz * sp * dt;
        if (!blockedAt(nx, e.z, 0.28, e)) e.x = nx; else e.wt = 0;
        if (!blockedAt(e.x, nz, 0.28, e)) e.z = nz; else e.wt = 0;
        if (e.openedDoor) { events.push({ type: 'door', id: e.openedDoor }); e.openedDoor = null; }
      }
      if (dist < 0.6 && tgt.id) { e.dying = 0.2; e.touched = true; events.push({ type: 'touch', id: e.id, player: tgt.id }); }
    }
    return events;
  }

  // ---------- 見た目 ----------
  function makeView(e) {
    const def = defOf(e);
    const body = paint(def), glow = paint(def, GLOW[def.id]);
    const w = body.width * def.size, h = body.height * def.size;
    const bt = tex(body), gt = tex(glow);
    // 体は光の影響を受けない真っ黒な影（少し暗めの色にして、背景から浮かないように）
    const bm = new THREE.Mesh(segPlane(w, h), new THREE.MeshBasicMaterial({ map: bt, color: 0x606060, transparent: true, alphaTest: 0.5, side: THREE.DoubleSide }));
    // 目は霧の中でも光って見える
    const gm = new THREE.Mesh(segPlane(w, h), new THREE.MeshBasicMaterial({ map: gt, transparent: true, alphaTest: 0.5, fog: false, depthWrite: false }));
    gm.position.z = 0.01;
    const g = new THREE.Group(); g.add(bm, gm);
    scene.add(g);
    const pix = [];
    const d = body.getContext('2d').getImageData(0, 0, body.width, body.height).data;
    for (let i = 0; i < d.length / 4; i++) if (d[i * 4 + 3]) pix.push(i);
    pix.sort(() => Math.random() - 0.5);
    return { g, bm, gm, body, glow, bt, gt, h, pix, gone: 0, twitch: 0 };
  }
  function dropView(id) {
    const v = views.get(id);
    scene.remove(v.g); v.bm.geometry.dispose(); v.bm.material.dispose(); v.gm.material.dispose(); v.bt.dispose(); v.gt.dispose();
    views.delete(id);
  }
  // ドットを少しずつ消して、くずれていく（frac＝消えた割合）
  function crumble(v, frac) {
    const target = Math.floor(v.pix.length * frac);
    if (target <= v.gone) return;
    const bg = v.body.getContext('2d'), gg = v.glow.getContext('2d');
    while (v.gone < target) { const i = v.pix[v.gone++], x = i % v.body.width, y = (i / v.body.width) | 0; bg.clearRect(x, y, 1, 1); gg.clearRect(x, y, 1, 1); }
    v.bt.needsUpdate = true; v.gt.needsUpdate = true;
  }
  function sync(cam, dt) {
    const alive = new Set();
    for (const e of mine()) {
      alive.add(e.id);
      if (!views.has(e.id)) views.set(e.id, makeView(e));
      const v = views.get(e.id), def = defOf(e);
      v.g.rotation.y = Math.atan2(cam.position.x - e.x, cam.position.z - e.z);
      let ox = 0;
      if (e.dying > 0) { crumble(v, Math.min(1, e.dying)); ox = (Math.random() - 0.5) * 0.04; }
      else if (e.lit) { crumble(v, Math.min(0.35, e.burn * 0.3)); ox = (Math.random() - 0.5) * 0.06; }   // 光の中で震える
      else if (def.wobble) ox = Math.sin(performance.now() / 160 + e.seed * 9) * 0.05;
      else { v.twitch -= dt; if (v.twitch < 0) { ox = (Math.random() - 0.5) * 0.12; if (v.twitch < -0.08) v.twitch = 1 + Math.random() * 4; } }
      const spec = ANIMS[e.variant];
      if (spec && !opt.frozen && e.dying <= 0) { const tt = performance.now() / 1000, sd = e.seed * 20; shear(v.bm.geometry, tt, spec, sd); shear(v.gm.geometry, tt, spec, sd); }
      v.g.position.set(e.x + ox, v.h / 2, e.z);
    }
    for (const id of [...views.keys()]) if (!alive.has(id)) dropView(id);
  }

  // 音がした：近くの影法師が見に来る
  function noise(x, z, r) { for (const e of mine()) if (!e.dying && Math.hypot(e.x - x, e.z - z) < r) e.invest = { x, z, t: 8 }; }
  // 校内放送：いまいる階のスピーカーへ引きつけて、鳴っている間そこにいさせる
  function lure(spots, sec) {
    for (const e of mine()) {
      const s = spots.find((o) => o.floor === level.floorOf(e.z));
      if (!e.dying && s) { e.invest = { x: s.x, z: s.y, t: sec, stay: true }; e.aware = false; e.lurk = null; }
    }
  }
  // 前方の細い範囲にいる影法師を払う（お清め塩・妖刀）。払った数を返す
  function banishCone(u, range, cosMin) {
    let n = 0;
    for (const e of mine()) {
      if (e.dying) continue;
      const dx = e.x - u.x, dz = e.z - u.z, d = Math.hypot(dx, dz);
      if (d > range || d < 0.01) continue;
      const fl = Math.hypot(u.fx, u.fz) || 1;
      if ((dx * u.fx + dz * u.fz) / (d * fl) < cosMin || !canSee(u.x, u.z, e.x, e.z)) continue;
      e.dying = 0.35; e.touched = true; e.burn = 2; n++;
    }
    return n;
  }
  // 結界の部屋にいる怪異を追い出す
  function expel(rect) {
    for (const e of mine()) if (e.x >= rect.x && e.x < rect.x + rect.w && e.z >= rect.y && e.z < rect.y + rect.h) {
      const spot = freeSpot([{ x: e.x, z: e.z }], 10);
      if (spot) { e.x = spot.x; e.z = spot.z; e.aware = false; e.invest = null; e.lurk = null; }
    }
  }

  // 開発者モード用
  function spawnInFront(cam) {
    const fwd = new THREE.Vector3(); cam.getWorldDirection(fwd); fwd.y = 0; fwd.normalize();
    for (let d = 5; d > 1.5; d -= 0.5) {
      const x = cam.position.x + fwd.x * d, z = cam.position.z + fwd.z * d;
      if (!blockedAt(x, z, 0.3) && canSee(cam.position.x, cam.position.z, x, z)) return spawn([], { x, z });
    }
    return null;
  }
  function clear() { for (const e of mine()) removeState(e); world.respawn = world.respawn.filter((r) => r.kind !== 'kage'); }
  function setCount(n) {
    opt.count = n;
    while (mine().length > n) removeState(mine().at(-1));
    let extra = mine().length + world.respawn.filter((r) => r.kind === 'kage').length - n;
    world.respawn = world.respawn.filter((r) => !(r.kind === 'kage' && extra-- > 0));
  }
  const list = { get length() { return mine().length; }, map: (f) => mine().map(f), forEach: (f) => mine().forEach(f) };
  return { list, opt, simulate, sync, spawnInFront, clear, setCount, noise, lure, banishCone, expel };
}
