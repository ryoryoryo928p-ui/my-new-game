// 一人称の移動。PC：WASD＋マウス（クリックでマウスを固定）。固定できないときはドラッグで見回す。
// スマホ：画面の左をなぞって移動（スティック）、右をなぞって見回し。闇夜商店のタッチ操作と同じ作り。
import { down as keyDown } from './keys.js';
import { prefs } from './prefs.js';

export function createPlayer(level, camera, canvas) {
  const P = {
    x: level.start.x, z: level.start.z, yaw: Math.PI / 2, pitch: 0,
    r: 0.25, eye: 1.55, bob: 0, moving: 0, running: false, stepDist: 0,
    // 開発者モード用：noclip＝壁抜け、fly＝空を飛ぶ（y＝目の高さ）、speed＝速さの倍率、up/down＝スマホの上下ボタン
    hiding: null, noclip: false, fly: false, y: 1.55, speed: 1, up: false, down: false,
  };
  const keys = new Set();
  let dragging = false, lastX = 0, lastY = 0;
  const SENS = 0.0022;

  addEventListener('keydown', (e) => { keys.add(e.code); if (e.code === 'Tab') e.preventDefault(); });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());

  const look = (dx, dy) => {
    P.yaw -= dx * SENS * prefs.sens;
    P.pitch = Math.max(-1.35, Math.min(1.35, P.pitch - dy * SENS * prefs.sens));
  };
  addEventListener('mousemove', (e) => {
    if (document.pointerLockElement === canvas) look(e.movementX, e.movementY);
    else if (dragging) { look(e.clientX - lastX, e.clientY - lastY); lastX = e.clientX; lastY = e.clientY; }
  });
  canvas.addEventListener('mousedown', (e) => { dragging = true; lastX = e.clientX; lastY = e.clientY; });
  addEventListener('mouseup', () => { dragging = false; });

  // ---- タッチ ----
  const touch = matchMedia('(pointer:coarse)').matches || 'ontouchstart' in window;
  if (touch) document.body.classList.add('touch');
  const stick = { x: 0, y: 0 };
  const $ = (id) => document.getElementById(id);
  const sk = $('stick'), kb = $('knob');
  let sid = null, sx = 0, sy = 0, lid = null, lx = 0, ly = 0;
  $('zl').addEventListener('pointerdown', (e) => { sid = e.pointerId; sx = e.clientX; sy = e.clientY; e.target.setPointerCapture(sid); sk.style.display = 'block'; sk.style.left = sx + 'px'; sk.style.top = sy + 'px'; });
  $('zl').addEventListener('pointermove', (e) => {
    if (e.pointerId !== sid) return;
    let dx = e.clientX - sx, dy = e.clientY - sy; const l = Math.hypot(dx, dy), m = 45;
    if (l > m) { dx *= m / l; dy *= m / l; }
    stick.x = dx / m; stick.y = dy / m; kb.style.left = (30 + dx) + 'px'; kb.style.top = (30 + dy) + 'px';
  });
  const endS = (e) => { if (e.pointerId !== sid) return; sid = null; stick.x = stick.y = 0; sk.style.display = 'none'; kb.style.left = kb.style.top = '30px'; };
  $('zl').addEventListener('pointerup', endS); $('zl').addEventListener('pointercancel', endS);
  $('zr').addEventListener('pointerdown', (e) => { lid = e.pointerId; lx = e.clientX; ly = e.clientY; e.target.setPointerCapture(lid); });
  $('zr').addEventListener('pointermove', (e) => { if (e.pointerId !== lid) return; look((e.clientX - lx) * 2.4, (e.clientY - ly) * 2.4); lx = e.clientX; ly = e.clientY; });
  const endL = (e) => { if (e.pointerId === lid) lid = null; };
  $('zr').addEventListener('pointerup', endL); $('zr').addEventListener('pointercancel', endL);

  // ---- 当たり判定 ----
  function hits(x, z) {
    const r = P.r;
    for (let cy = Math.floor(z - r); cy <= Math.floor(z + r); cy++)
      for (let cx = Math.floor(x - r); cx <= Math.floor(x + r); cx++)
        if (level.blocked(cx, cy) && circleBox(x, z, r, cx, cy, cx + 1, cy + 1)) return true;
    for (const b of level.aabbs) {
      if (b.x1 < x - 1 || b.x0 > x + 1 || b.z1 < z - 1 || b.z0 > z + 1) continue;
      if (circleBox(x, z, r, b.x0, b.z0, b.x1, b.z1)) return true;
    }
    return false;
  }
  function circleBox(x, z, r, x0, z0, x1, z1) {
    const nx = Math.max(x0, Math.min(x, x1)), nz = Math.max(z0, Math.min(z, z1));
    return (x - nx) ** 2 + (z - nz) ** 2 < r * r;
  }

  function update(dt, active) {
    // 倒れている：床に倒れた視点。動けない。少しだけ見回せる
    if (P.life === 'down') {
      P.pitch = Math.max(-0.2, Math.min(0.5, P.pitch));
      P.y = 0.28;
      camera.position.set(P.x, 0.28 + Math.sin(performance.now() / 700) * 0.01 * prefs.shake, P.z);
      camera.rotation.set(P.pitch, P.yaw, 0.2 + 0.95 * prefs.shake, 'YXZ');
      P.moving = 0;
      return null;
    }
    // ロッカーの中：動けない。すき間から見える範囲だけ見回せる
    if (P.hiding) {
      const h = P.hiding;
      let dy = P.yaw - h.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      P.yaw = h.yaw + Math.max(-0.55, Math.min(0.55, dy));
      P.pitch = Math.max(-0.35, Math.min(0.25, P.pitch));
      P.x = h.x + h.fx * 0.05; P.z = h.z + h.fz * 0.05; P.y = 1.5;
      camera.position.set(P.x, 1.5 + Math.sin(performance.now() / 900) * 0.006 * prefs.shake, P.z);   // 息づかいで少しだけ揺れる
      camera.rotation.set(P.pitch, P.yaw, 0, 'YXZ');
      P.moving = 0;
      return null;
    }
    let f = 0, s = 0;
    if (active) {
      if (keyDown(keys, 'forward')) f += 1;
      if (keyDown(keys, 'back')) f -= 1;
      if (keyDown(keys, 'right')) s += 1;
      if (keyDown(keys, 'left')) s -= 1;
    }
    P.running = keyDown(keys, 'run');
    if (active && (stick.x || stick.y)) {   // スティック：端まで倒すと走る
      f = -stick.y; s = stick.x;
      if (Math.hypot(f, s) > 0.95) P.running = true;
    }
    const len = Math.max(Math.hypot(f, s), (stick.x || stick.y) ? 1 : 0);
    let moved = 0;
    if (len > 0) {
      const sp = (P.running ? 3.6 : 1.9) * P.speed * (P.life === 'ghost' ? 1.6 : 1) * dt / len;
      // 前 = (-sin yaw, -cos yaw)、右 = (cos yaw, -sin yaw)
      const dx = (-Math.sin(P.yaw) * f + Math.cos(P.yaw) * s) * sp;
      const dz = (-Math.cos(P.yaw) * f - Math.sin(P.yaw) * s) * sp;
      const ox = P.x, oz = P.z;
      if (P.noclip || !hits(P.x + dx, P.z)) P.x += dx;
      if (P.noclip || !hits(P.x, P.z + dz)) P.z += dz;
      moved = Math.hypot(P.x - ox, P.z - oz);
    }
    P.moving = moved / Math.max(dt, 1e-4);
    P.stepDist += moved;
    P.bob += moved * (P.running ? 4.2 : 5.2);
    const bobY = Math.sin(P.bob) * (P.running ? 0.05 : 0.03) * Math.min(1, P.moving) * prefs.shake;
    if (P.fly) {
      const v = ((active && keyDown(keys, 'flyUp')) || P.up ? 1 : 0) - ((active && keyDown(keys, 'flyDown')) || P.down ? 1 : 0);
      P.y = Math.max(0.3, Math.min(40, P.y + v * 3 * P.speed * dt));
    } else P.y = P.eye;
    camera.position.set(P.x, P.y + (P.fly ? 0 : bobY), P.z);
    camera.rotation.set(P.pitch, P.yaw, Math.sin(P.bob * 0.5) * 0.004 * Math.min(1, P.moving) * prefs.shake, 'YXZ');
    // 1歩ぶん進んだら足音
    const stride = P.running ? 0.95 : 0.7;
    if (P.stepDist > stride) { P.stepDist = 0; return P.fly ? null : 'step'; }
    return null;
  }

  return { P, keys, update, touch, hits };
}
