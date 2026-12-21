// 廃校（試作）：起動、描画のループ、画面の表示。
import * as THREE from '../vendor/three.module.js';
import { buildLevel } from './level.js';
import { createPlayer } from './player.js';
import { createMinimap } from './minimap.js';
import * as SND from './sound.js';
import { createDev } from './dev.js';
import { createKagebo } from './kagebo.js';
import { createWorld, snapshotWorld, applyWorld } from './world.js';

const $ = (id) => document.getElementById(id);
const MAP_URL = 'data/school-1f.json';   // マップを差し替えるときはここ（あとで階ごとに切り替える）

async function boot(saved) {
  $('go').textContent = '読み込み中…';
  const map = await (await fetch(MAP_URL)).json();

  const canvas = $('view');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
  const SCALE = 0.5;                          // 半分の解像度で描いて、ドットっぽく見せる
  const resize = () => {
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2) * SCALE);
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  };
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x000000);
  scene.fog = new THREE.FogExp2(0x000000, 0.1);
  const camera = new THREE.PerspectiveCamera(70, 1, 0.05, 60);
  scene.add(camera);
  resize(); addEventListener('resize', resize);

  const amb = new THREE.AmbientLight(0x6070a0, 0.11);   // ほとんど真っ暗
  scene.add(amb);
  const fog = scene.fog;

  // 懐中電灯：カメラに付いていて、少し右下から前を照らす
  const torch = new THREE.SpotLight(0xfff1d6, 14, 22, 0.42, 0.55, 1.4);
  torch.position.set(0.18, -0.2, 0);
  const torchTarget = new THREE.Object3D(); torchTarget.position.set(0.05, -0.1, -5);
  camera.add(torch, torchTarget); torch.target = torchTarget;
  const glow = new THREE.PointLight(0xffe0b0, 0.25, 2.5, 2);   // 手元のこぼれ光
  camera.add(glow);
  let torchOn = true, torchFlick = 0;

  const world = createWorld();          // 全員で共有する状態（扉・怪異・アイテム・クリア）
  const level = buildLevel(scene, map, world);
  const player = createPlayer(level, camera, canvas);
  const mini = createMinimap(level, $('mini'));
  const P = player.P;
  const kage = createKagebo(scene, level, world);
  // 怪異から届く出来事（マルチでは、親から全員に届く）
  function onEvent(ev) {
    if (ev.type === 'lit') SND.hiss();
    if (ev.type === 'touch' && ev.player === 'me') { SND.sting(); hurt(); }
  }
  // 懐中電灯など、怪異の判定に使うプレイヤーの情報（マルチでは、ほかの人の分もここに並ぶ）
  const fwdV = new THREE.Vector3();
  function playersForWorld() {
    camera.getWorldDirection(fwdV);
    return [{ id: 'me', x: P.x, y: camera.position.y, z: P.z, fx: fwdV.x, fy: fwdV.y, fz: fwdV.z,
      torch: torchOn && torch.intensity > 3, range: 12, angle: torch.angle }];
  }
  let shake = 0;
  function hurt() {
    shake = 0.5;
    const h = $('hurt'); h.style.transition = 'none'; h.style.opacity = 1;
    requestAnimationFrame(() => { h.style.transition = 'opacity 1.6s'; h.style.opacity = 0; });
    toast('……影に、触れられた', 2);
  }

  // 前回の続き（ページが新しくなったとき用）
  if (saved && saved.map === MAP_URL && typeof saved.x === 'number') {
    Object.assign(P, { x: saved.x, z: saved.z, yaw: saved.yaw, pitch: saved.pitch });
    applyWorld(world, saved.world);
    (saved.seen || []).forEach(i => { mini.seen[i] = 1; });
    torchOn = saved.torch !== false;
  }
  window.claude?.hot?.snapshot?.(() => ({
    map: MAP_URL, x: P.x, z: P.z, yaw: P.yaw, pitch: P.pitch, torch: torchOn,
    seen: [...mini.seen.keys()].filter(i => mini.seen[i]), world: snapshotWorld(world),
  }));

  // ---- 表示 ----
  let playing = false, toastT = 0, lastRoom = null, distantT = 25;
  const toast = (t, sec = 2.2) => { $('toast').textContent = t; $('toast').style.opacity = 1; toastT = sec; };
  const begin = async () => {
    SND.initSound();
    document.body.classList.remove('title', 'paused');
    playing = true;
    if (player.touch) return;
    try { await canvas.requestPointerLock(); } catch { /* 固定できなくてもドラッグで見回せる */ }
  };
  $('go').textContent = saved && saved.x ? 'つづける' : 'はじめる';
  $('go').onclick = begin;
  $('pause').onclick = begin;
  document.addEventListener('pointerlockchange', () => {
    if (document.pointerLockElement !== canvas && playing && !dev.isOpen()) { playing = false; document.body.classList.add('paused'); }
  });
  document.addEventListener('pointerlockerror', () => { $('hint2').textContent = 'マウスを固定できない画面なので、ドラッグで見回してね'; });

  // 調べる（E か 左クリック）
  let focus = null;
  function interact() {
    if (!focus) return;
    const res = focus.act();
    if (res === 'door-open' || res === 'door-close') SND.door(res === 'door-open');
    else { SND.locked(); toast(res); }
  }
  // ---- 開発者モード ----
  const dev = createDev(document.body, (open) => {
    document.body.classList.toggle('devopen', open);
    if (open) { if (document.pointerLockElement) document.exitPointerLock(); }
    else if (!player.touch && playing) canvas.requestPointerLock?.()?.catch?.(() => {});
  });
  const F = dev.flags;
  F.noFlicker = false; F.bright = false; F.noFog = false; F.info = false; F.monsters = true;
  const G = '動き', V = '見え方', K = '怪異', E = 'イベント', WP = 'ワープ';
  dev.toggle(G, '壁抜け', () => P.noclip, (v) => { P.noclip = v; });
  dev.toggle(G, '空を飛ぶ', () => P.fly, (v) => { P.fly = v; document.body.classList.toggle('flying', v); if (!v) P.y = P.eye; },
    player.touch ? '右下の↑↓で上下' : 'Space で上、C で下');
  dev.cycle(G, '速さ', ['×1', '×2', '×4'], () => '×' + P.speed, (v) => { P.speed = +v.slice(1); });
  dev.action(G, 'スタート地点へ戻る', () => { Object.assign(P, { x: level.start.x, z: level.start.z, y: P.eye }); });
  dev.toggle(V, '明るくする', () => F.bright, (v) => { F.bright = v; amb.intensity = v ? 1.6 : 0.11; });
  dev.toggle(V, '霧なし', () => F.noFog, (v) => { F.noFog = v; scene.fog = v ? null : fog; });
  dev.toggle(V, '懐中電灯のちらつきなし', () => F.noFlicker, (v) => { F.noFlicker = v; });
  dev.action(V, '地図をぜんぶ見せる', () => { mini.seen.fill(1); });
  dev.toggle(V, '位置と速さの表示', () => F.info, (v) => { F.info = v; $('devinfo').style.display = v ? 'block' : 'none'; });
  dev.toggle(K, '怪異', () => F.monsters, (v) => { F.monsters = v; }, 'OFF にすると、すべて消える');
  dev.action(K, '影法師を目の前に出す', () => { F.monsters = true; if (!kage.spawnInFront(camera)) toast('ここには出せない', 1); });
  dev.cycle(K, '影法師の数', ['0', '1', '3', '5', '8'], () => String(kage.opt.count), (v) => kage.setCount(+v));
  dev.toggle(K, '影法師を止める', () => kage.opt.frozen, (v) => { kage.opt.frozen = v; });
  dev.action(K, '影法師をぜんぶ消す', () => kage.clear());
  dev.cycle(E, '廊下の蛍光灯', ['ちらつく', '点けっぱなし', '消す'], () => ({ on: '点けっぱなし', off: '消す' })[level.lamps[0]?.force] || 'ちらつく',
    (v) => level.lamps.forEach(L => { L.force = v === '点けっぱなし' ? 'on' : v === '消す' ? 'off' : null; }));
  dev.action(E, '遠くの物音を鳴らす', () => { SND.initSound(); SND.distant(); });
  dev.action(E, '懐中電灯をちらつかせる', () => { torchFlick = 0.34; F.noFlicker = false; });
  dev.action(E, '鍵の扉もぜんぶ開ける', () => level.doors.forEach(d => { if (!d.glass) d.target = 1; }));
  dev.action(E, '扉をぜんぶ閉める', () => level.doors.forEach(d => { d.target = 0; }));
  for (const r of map.rooms) dev.action(WP, r.name, () => {
    // 部屋の中で、ぶつからない場所を探して移動する
    for (let rad = 0; rad < 5; rad += 0.5) for (let a = 0; a < 6.28; a += 0.5) {
      const x = r.x + r.w / 2 + Math.cos(a) * rad, z = r.y + r.h / 2 + Math.sin(a) * rad;
      if (!player.hits(x, z)) { Object.assign(P, { x, z }); return; }
    }
  });
  $('dv').addEventListener('click', (e) => { e.stopPropagation(); dev.setOpen(!dev.isOpen()); });
  $('dv').addEventListener('pointerdown', (e) => e.stopPropagation());
  for (const [id, key] of [['dUp', 'up'], ['dDn', 'down']]) {
    $(id).addEventListener('pointerdown', (e) => { e.stopPropagation(); P[key] = true; });
    for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) $(id).addEventListener(ev, () => { P[key] = false; });
  }
  window.__dev = dev;

  addEventListener('keydown', (e) => {
    if (e.code === 'KeyP' && (playing || dev.isOpen())) { dev.setOpen(!dev.isOpen()); return; }
    if (!playing) return;
    if (e.code === 'KeyE') interact();
    if (e.code === 'KeyF') { torchOn = !torchOn; SND.click(); }
    if (e.code === 'KeyM') $('hud').classList.toggle('hide');
    if (e.code === 'KeyV') { const m = SND.toggleMute(); toast(m ? '音：OFF' : '音：ON', 1); }
  });
  // スマホのボタン
  $('fl').addEventListener('pointerdown', (e) => { e.stopPropagation(); torchOn = !torchOn; SND.click(); });
  $('act').addEventListener('pointerdown', (e) => { e.stopPropagation(); interact(); });
  $('mp').addEventListener('pointerdown', (e) => { e.stopPropagation(); $('hud').classList.toggle('hide'); });
  canvas.addEventListener('click', () => { if (playing && document.pointerLockElement === canvas) interact(); });

  function findFocus() {
    const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw);
    let best = null, bestD = 9;
    for (const it of level.interactables) {
      const dx = it.x - P.x, dz = it.z - P.z, d = Math.hypot(dx, dz);
      if (d > (it.r || 1.7)) continue;
      if ((dx * fx + dz * fz) / (d || 1) < 0.45) continue;
      if (d < bestD) { bestD = d; best = it; }
    }
    return best;
  }

  // ---- ループ ----
  const timer = new THREE.Timer();
  let fps = 60, heartT = 0;
  function frame() {
    timer.update(); const dt = Math.min(timer.getDelta(), 0.05), t = timer.getElapsed();
    const ev = player.update(dt, playing);
    if (ev === 'step') SND.step(P.running);
    level.update(dt, t, camera);
    // 世界を動かす（マルチでは親だけ）→ 見た目を合わせる（全員）
    if (!F.monsters || playing || dev.isOpen()) kage.simulate(dt, playersForWorld(), F.monsters).forEach(onEvent);
    kage.sync(camera, dt);
    let near = 99;
    for (const e of world.enemies) if (!e.dying) near = Math.min(near, Math.hypot(e.x - P.x, e.z - P.z));
    const kk = { near };
    // 近くにいると、心臓の音とささやき
    if (playing && kk.near < 8) {
      heartT -= dt;
      if (heartT < 0) { const v = 1 - kk.near / 8; SND.heart(0.3 + v * 0.7); heartT = 1.1 - v * 0.6; if (Math.random() < 0.3) SND.whisper(Math.random() * 2 - 1); }
    }
    if (shake > 0) { shake -= dt; camera.position.x += (Math.random() - 0.5) * shake * 0.15; camera.position.y += (Math.random() - 0.5) * shake * 0.1; }

    // 懐中電灯はときどき弱くなる
    torchFlick -= dt;
    let k = 1;
    if (torchFlick < 0) torchFlick = 6 + Math.random() * 14;
    else if (torchFlick < 0.35 && !F.noFlicker) k = Math.random() < 0.5 ? 0.15 : 0.7;
    torch.intensity = torchOn ? 14 * k : 0;
    glow.intensity = torchOn ? 0.25 * k : 0;

    if (playing) {
      focus = findFocus();
      $('prompt').textContent = focus ? (player.touch ? focus.label() : `E / クリック：${focus.label()}`) : '';
      $('act').classList.toggle('on', !!focus);
      if (focus) $('act').textContent = focus.label().length > 4 ? '調べる' : focus.label();
      const room = mini.draw(P);
      const name = room ? room.name : '廊下';
      if (name !== lastRoom) { lastRoom = name; $('where').textContent = name; if (room && room.type !== 'stairs') toast(name, 1.6); }
      distantT -= dt;
      if (distantT < 0) { SND.distant(); distantT = 20 + Math.random() * 40; }
    }
    if (F.info) { fps = fps * 0.95 + (1 / Math.max(dt, 1e-3)) * 0.05; $('devinfo').textContent = `x ${P.x.toFixed(1)}  z ${P.z.toFixed(1)}  高さ ${P.y.toFixed(1)}  ${Math.round(fps)} fps`; }
    if (toastT > 0) { toastT -= dt; if (toastT <= 0) $('toast').style.opacity = 0; }
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }
  frame();
  window.__game = { P, kage, world, level, renderer, scene, camera, setPlaying: (v) => { playing = v; document.body.classList.toggle('title', !v); } };
}

const hot = window.claude?.hot;
if (hot?.ready) hot.ready((d) => boot(d)); else boot(hot?.data ?? {});
