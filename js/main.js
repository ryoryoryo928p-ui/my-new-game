// 廃校（試作）：起動、描画のループ、画面の表示。
import * as THREE from '../vendor/three.module.js';
import { buildLevel } from './level.js';
import { createPlayer } from './player.js';
import { createMinimap } from './minimap.js';
import * as SND from './sound.js';
import { createDev } from './dev.js';
import { createKagebo } from './kagebo.js';
import { createItems } from './items.js';
import { createLife } from './life.js';
import { createWorld, snapshotWorld, applyWorld } from './world.js';
import { runTitle } from './title.js';
import { STAGES } from './stages.js';
import { createOthers, PLAYER_COLORS } from './others.js';
import * as KB from './keys.js';
import { openSettings, settingsOpen } from './settings.js';

const $ = (id) => document.getElementById(id);

async function boot(saved) {
  // タイトル画面で、ソロ／ステージを選ぶ（つづきからなら、前のステージのまま）
  const canContinue = !!(saved && saved.x && saved.map);
  const choice = await runTitle({ canContinue });
  if (choice.mode !== 'continue') saved = {};
  const net = choice.net || null;              // マルチのときだけ（host：部屋を作った人、guest：入った人）
  const isHost = net?.role === 'host', isGuest = net?.role === 'guest';
  const stage = choice.stage || STAGES.find(s => s.map === saved.map) || STAGES[0];
  const MAP_URL = stage.map;
  const map = await (choice.map || fetch(MAP_URL).then(r => r.json()));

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
  // 非常灯：電池が切れて、予備もないとき、足元だけがぼんやり見える（影法師を追い払う力はない）
  const emergency = new THREE.PointLight(0x9fb4d8, 0, 5.2, 1.6);
  emergency.position.set(0, -0.95, 0);
  camera.add(emergency);
  let torchOn = true, torchFlick = 0, emergencyOn = false;
  function toggleTorch() {
    if (P.hiding) { toast('ロッカーの中では、光がもれてしまう', 1.4); return; }
    if (!torchOn && P.battery <= 0 && !useBattery()) { toast('電池が切れている。電池を拾うと、また点けられる', 2); return; }
    torchOn = !torchOn; SND.click();
  }

  const world = createWorld();          // 全員で共有する状態（扉・怪異・アイテム・クリア）
  const level = buildLevel(scene, map, world);
  const player = createPlayer(level, camera, canvas);
  const mini = createMinimap(level, $('mini'));
  const P = player.P;
  // プレイヤー個人の状態（持ち物・電池）。world には入れない
  Object.assign(P, { id: net ? net.id : 'me', inv: [], invMax: 4, battery: 100 });
  const others = createOthers(scene);   // ほかのプレイヤーの姿（マルチ）
  const items = createItems(scene, level, world, map);
  let startTime = 0;   // はじめて「はじめる」を押した時から数える
  const kage = createKagebo(scene, level, world);
  // 怪異から届く出来事（マルチでは、親から全員に届く）
  function onEvent(ev) {
    if (ev.type === 'lit') SND.hiss();
    if (ev.type === 'lurk') SND.whisper(0);
    if (isHost) net.broadcast({ t: 'ev', ev });
    if (ev.type === 'touch' && ev.player === P.id) { if (life.damage(1, 'kage')) { SND.sting(); hurt(); } }
  }
  // 懐中電灯など、怪異の判定に使うプレイヤーの情報（マルチでは、ほかの人の分もここに並ぶ）
  const fwdV = new THREE.Vector3();
  function playersForWorld() {
    camera.getWorldDirection(fwdV);
    return [myState(), ...others.list().filter(Boolean)];
  }
  function myState() {
    camera.getWorldDirection(fwdV);
    return { id: P.id, x: P.x, y: camera.position.y, z: P.z, fx: fwdV.x, fy: fwdV.y, fz: fwdV.z,
      torch: torchOn && torch.intensity > 3, range: 12, angle: torch.angle,
      hidden: !!P.hiding, hideFront: P.hiding?.front, down: P.life !== 'ok' };
  }
  let shake = 0;
  function hurt() {
    shake = 0.5;
    const h = $('hurt'); h.style.transition = 'none'; h.style.opacity = 1;
    requestAnimationFrame(() => { h.style.transition = 'opacity 1.6s'; h.style.opacity = 0; });
    if (P.life === 'ok') toast('……影に、触れられた', 2);
  }
  // ---- 体力と、倒れたとき ----
  const drawHp = () => { $('hp').textContent = '♥'.repeat(P.hp) + '♡'.repeat(Math.max(0, P.hpMax - P.hp)); };
  const life = createLife(P, {
    onHurt: () => drawHp(),
    onForceExitHide: () => exitHide(),
    onDown: () => {
      drawHp(); SND.fall();
      document.body.classList.add('down');
      $('downmsg').textContent = '倒れた……';
      $('retry').style.display = 'none';
      if (document.pointerLockElement && !player.touch) {} // 見回しはそのまま
    },
    onDownTick: (t, wait, rule) => {
      if (rule === 'team' && t < wait) $('downsub').textContent = `仲間を待っている……　あと${Math.ceil(wait - t)}秒`;
      else if (t >= wait) { $('downsub').textContent = player.touch ? '' : 'クリック か E でも、やり直せる'; $('retry').style.display = 'inline-block'; }
      else $('downsub').textContent = '';
    },
    onRespawn: () => {
      Object.assign(P, { x: level.start.x, z: level.start.z, yaw: Math.PI / 2, pitch: 0, y: P.eye });
      document.body.classList.remove('down'); drawHp(); SND.rise();
      toast('……気がつくと、さっきの廊下にいた', 2.5);
    },
    onRevive: () => { document.body.classList.remove('down'); drawHp(); SND.rise(); toast('仲間に助け起こされた', 2); },
  });
  drawHp();
  $('retry').addEventListener('click', (e) => { e.stopPropagation(); life.respawn(); });
  $('retry').addEventListener('pointerdown', (e) => e.stopPropagation());

  // 前回の続き（ページが新しくなったとき用）
  if (saved && saved.map === MAP_URL && typeof saved.x === 'number') {
    Object.assign(P, { x: saved.x, z: saved.z, yaw: saved.yaw, pitch: saved.pitch });
    applyWorld(world, saved.world);
    if (Array.isArray(saved.inv)) P.inv = saved.inv;
    if (typeof saved.battery === 'number') P.battery = saved.battery;
    if (typeof saved.hp === 'number' && saved.hp > 0) P.hp = saved.hp;
    (saved.seen || []).forEach(i => { mini.seen[i] = 1; });
    torchOn = saved.torch !== false;
  }
  if (isGuest) applyWorld(world, choice.welcome.world);   // 入った人は、親の世界をもらう
  if (!world.items.length && !isGuest) items.placeAll(net ? net.conns.size + 1 : 1);   // 電池は、人数がふえた分だけふやす
  if (net) life.opt.rule = 'team';   // マルチでは、倒れたら仲間を待つ   // 鍵や電池を、毎回ちがう場所に置く
  let fresh = false;   // 「もう一度」を押したら、次は最初から
  window.claude?.hot?.snapshot?.(() => (fresh || net) ? {} : ({
    inv: P.inv, battery: P.battery, hp: P.hp,
    map: MAP_URL, x: P.x, z: P.z, yaw: P.yaw, pitch: P.pitch, torch: torchOn,
    seen: [...mini.seen.keys()].filter(i => mini.seen[i]), world: snapshotWorld(world),
  }));

  // ---- 表示 ----
  let playing = false, toastT = 0, lastRoom = null, distantT = 25;
  const toast = (t, sec = 2.2) => { $('toast').textContent = t; $('toast').style.opacity = 1; toastT = sec; };
  const begin = async () => {
    SND.initSound();
    if (!startTime) startTime = performance.now();
    document.body.classList.remove('title', 'paused');
    playing = true;
    if (player.touch) return;
    try { await canvas.requestPointerLock(); } catch { /* 固定できなくてもドラッグで見回せる */ }
  };
  begin();
  $('pause').onclick = begin;
  document.addEventListener('pointerlockchange', () => {
    if (document.pointerLockElement !== canvas && playing && !dev.isOpen()) { playing = false; document.body.classList.add('paused'); }
  });
  document.addEventListener('pointerlockerror', () => { $('hint2').textContent = 'マウスを固定できない画面なので、ドラッグで見回してね'; });

  // 調べる（E か 左クリック）
  let focus = null;
  function interact() {
    if (!focus || won) return;
    if (focus.player) { net && reviveFriend(focus.player); return; }
    if (isGuest && focus.key) { net.send({ t: 'act', key: focus.key, inv: P.inv }); return; }   // 子は親に頼む
    const res = focus.act(P) || {};
    showResult(res);
  }
  function showResult(res) {
    if (res.sound === 'door-open' || res.sound === 'door-close') SND.door(res.sound === 'door-open');
    else if (res.sound === 'unlock') { SND.unlock(); SND.door(true); }
    else if (res.sound === 'pickup') SND.pickup();
    else if (res.sound === 'locked') SND.locked();
    if (res.msg) toast(res.msg);
    if (res.escape) win();
    if (res.hide) enterHide(res.hide);
    if (res.hideKey) { const h = level.hides.find((x) => x.state.id === res.hideKey); if (h) enterHide(h); }
    drawInv();
  }
  // ---- ロッカーに隠れる ----
  let torchBeforeHide = true;
  function enterHide(h) {
    h.state.occupant = P.id;
    P.hiding = h; P.yaw = h.yaw; P.pitch = 0;
    torchBeforeHide = torchOn; torchOn = false;   // 光がもれないように消す
    h.mesh.visible = false;                         // 自分の入ったロッカーは、内側から見えないように
    document.body.classList.add('hiding');
    SND.door(false);
    toast(player.touch ? '隠れた。「出る」で外へ' : `隠れた。${KB.first('use')} か ${KB.first('exit')} で外へ`, 2);
  }
  function exitHide() {
    const h = P.hiding; if (!h) return;
    h.state.occupant = null;
    if (isGuest) net.send({ t: 'unhide', id: h.state.id });
    P.hiding = null; P.x = h.front.x; P.z = h.front.z; P.y = P.eye;
    h.mesh.visible = true;
    torchOn = torchBeforeHide && P.battery > 0;
    document.body.classList.remove('hiding');
    SND.door(true);
  }
  // 持ち物と電池の表示
  function drawInv() {
    $('inv').innerHTML = P.inv.map((it) => `<span class="${it.type}">${it.type === 'key' ? '🔑' : '🔋'} ${it.name}</span>`).join('') || '<span class="none">持ち物なし</span>';
  }
  drawInv();
  // 電池：つけている間だけ減る。切れたら、持っている電池に自動で入れかえる
  function useBattery() {
    const i = P.inv.findIndex((it) => it.type === 'battery');
    if (i < 0) return false;
    P.inv.splice(i, 1); P.battery = 100; drawInv(); SND.click(); toast('電池を入れかえた', 1.5);
    return true;
  }
  // 脱出
  let won = false;
  function win() {
    if (won) return;
    won = true; playing = false;
    const sec = Math.round((performance.now() - startTime) / 1000);
    $('wintime').textContent = `かかった時間　${Math.floor(sec / 60)}分${sec % 60}秒`;
    document.body.classList.add('won');
    if (document.pointerLockElement) document.exitPointerLock();
  }
  $('again').addEventListener('click', () => { fresh = true; location.reload(); });
  // 画面の下の操作の一覧は、キー配置にあわせて書きかえる
  const drawHint = () => { $('hint').textContent = KB.hintLine(); };
  drawHint(); KB.subscribe(drawHint);
  $('pause-set').addEventListener('click', (e) => { e.stopPropagation(); openSettings(); });
  $('pause-set').addEventListener('pointerdown', (e) => e.stopPropagation());
  $('gear').addEventListener('click', (e) => { e.stopPropagation(); if (playing && !won) { playing = false; document.body.classList.add('paused'); } openSettings(); });
  $('gear').addEventListener('pointerdown', (e) => e.stopPropagation());
  // 地図：M（スマホは「地図」）で 小 → 大（部屋名つき）→ なし の順に切りかえる
  let mapMode = 1;   // 0 なし　1 小　2 大
  function cycleMap() {
    mapMode = (mapMode + 1) % 3;
    $('hud').classList.toggle('hide', mapMode === 0);
    mini.setBig(mapMode === 2);
    $('mini').classList.toggle('big', mapMode === 2);
  }
  // ---- 開発者モード ----
  const dev = createDev(document.body, (open) => {
    document.body.classList.toggle('devopen', open);
    if (open) { if (document.pointerLockElement) document.exitPointerLock(); }
    else if (!player.touch && playing) canvas.requestPointerLock?.()?.catch?.(() => {});
  });
  const F = dev.flags;
  F.noFlicker = false; F.infBattery = false; F.showItems = false; F.bright = false; F.noFog = false; F.info = false; F.monsters = true; F.emergencyI = 3;
  const G = '動き', V = '見え方', K = '怪異', E = 'イベント', WP = 'ワープ';
  dev.toggle(G, '壁抜け', () => P.noclip, (v) => { P.noclip = v; });
  dev.toggle(G, '空を飛ぶ', () => P.fly, (v) => { P.fly = v; document.body.classList.toggle('flying', v); if (!v) P.y = P.eye; },
    player.touch ? '右下の↑↓で上下' : `${KB.first('flyUp')} で上、${KB.first('flyDown')} で下`);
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
  const LF = '体力';
  dev.action(LF, '体力を満タン', () => { life.heal(); drawHp(); });
  dev.action(LF, '体力を1つ減らす', () => { P.invulnT = 0; if (life.damage(1, 'dev')) { SND.sting(); hurt(); } });
  dev.toggle(LF, '無敵', () => life.opt.godMode, (v) => { life.opt.godMode = v; });
  dev.action(LF, '今すぐ倒れる', () => { P.invulnT = 0; life.down(); });
  dev.action(LF, '仲間に助け起こされる', () => life.revive('dev'), 'マルチの助け起こしの確認用');
  dev.cycle(LF, '倒れたあと', ['一人用：やり直し', 'マルチ用：仲間を待つ'], () => life.opt.rule === 'team' ? 'マルチ用：仲間を待つ' : '一人用：やり直し', (v) => { life.opt.rule = v.startsWith('マルチ') ? 'team' : 'solo'; });
  dev.toggle(K, '隠れていても見つかる', () => kage.opt.seeHidden, (v) => { kage.opt.seeHidden = v; }, '隠れる仕組みの確認用');
  dev.action(WP, 'いちばん近いロッカー', () => {
    let best = null, bd = 1e9;
    for (const h of level.hides) { const d = Math.hypot(h.front.x - P.x, h.front.z - P.z); if (d < bd && !h.state.occupant) { bd = d; best = h; } }
    if (best) { if (P.hiding) exitHide(); Object.assign(P, { x: best.front.x, z: best.front.z, yaw: Math.atan2(best.fx, best.fz) }); }
  });
  dev.toggle(V, 'ロッカーの場所を地図に出す', () => F.showHides, (v) => { F.showHides = v; });
  dev.cycle(E, '廊下の蛍光灯', ['ちらつく', '点けっぱなし', '消す'], () => ({ on: '点けっぱなし', off: '消す' })[level.lamps[0]?.force] || 'ちらつく',
    (v) => level.lamps.forEach(L => { L.force = v === '点けっぱなし' ? 'on' : v === '消す' ? 'off' : null; }));
  dev.action(E, '遠くの物音を鳴らす', () => { SND.initSound(); SND.distant(); });
  dev.action(E, '懐中電灯をちらつかせる', () => { torchFlick = 0.34; F.noFlicker = false; });
  dev.action(E, '鍵の扉もぜんぶ開ける', () => level.doors.forEach(d => { if (!d.glass) d.target = 1; }));
  dev.action(E, '扉をぜんぶ閉める', () => level.doors.forEach(d => { d.target = 0; }));
  const IT = '持ち物';
  dev.action(IT, '鍵をぜんぶ持つ', () => {
    for (const it of world.items) if (it.type === 'key' && !it.taken) { it.taken = true; it.holder = 'me'; P.inv.push({ type: it.type, key: it.key, name: it.name, id: it.id }); }
    drawInv();
  });
  dev.action(IT, '電池を満タン', () => { P.battery = 100; });
  dev.action(IT, '電池を切らす（非常灯の確認）', () => { P.inv = P.inv.filter((it) => it.type !== 'battery'); P.battery = 0; torchOn = false; drawInv(); });
  dev.toggle(IT, '電池が減らない', () => F.infBattery, (v) => { F.infBattery = v; });
  dev.toggle(IT, '落ちている物を光らせる', () => F.showItems, (v) => { F.showItems = v; });
  dev.action(IT, '持ち物を捨てる', () => { P.inv = []; drawInv(); });
  dev.action(IT, '落ちている物を置きなおす', () => { items.placeAll(); });
  dev.action(WP, '玄関の前', () => { Object.assign(P, { x: 25.5, z: 20.6 }); });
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
    if (settingsOpen()) return;
    if (KB.is(e.code, 'dev') && !e.repeat && (playing || dev.isOpen())) { dev.setOpen(!dev.isOpen()); return; }
    if (!playing) return;
    if (P.life === 'down') { if ($('retry').style.display !== 'none' && (KB.is(e.code, 'use') || KB.is(e.code, 'exit') || e.code === 'KeyR')) life.respawn(); return; }
    if (P.hiding && (KB.is(e.code, 'use') || KB.is(e.code, 'exit'))) { exitHide(); return; }
    if (KB.is(e.code, 'use') && !e.repeat) { if (focus?.player) holding = true; else interact(); }
    if (KB.is(e.code, 'torch') && !e.repeat) toggleTorch();
    if (KB.is(e.code, 'map') && !e.repeat) cycleMap();
    if (KB.is(e.code, 'mute') && !e.repeat) { const m = SND.toggleMute(); toast(m ? '音：OFF' : '音：ON', 1); }
  });
  addEventListener('keyup', (e) => { if (KB.is(e.code, 'use')) holding = false; });
  addEventListener('blur', () => { holding = false; });
  // スマホのボタン
  $('fl').addEventListener('pointerdown', (e) => { e.stopPropagation(); toggleTorch(); });
  $('act').addEventListener('pointerdown', (e) => { e.stopPropagation(); if (P.life === 'down') return; if (P.hiding) exitHide(); else if (focus?.player) holding = true; else interact(); });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) $('act').addEventListener(ev, () => { holding = false; });
  $('mp').addEventListener('pointerdown', (e) => { e.stopPropagation(); cycleMap(); });
  // 左クリック：懐中電灯のオン／オフ（調べるのは E）
  canvas.addEventListener('click', () => {
    if (P.life === 'down' && $('retry').style.display !== 'none') { life.respawn(); return; }
    if (playing && document.pointerLockElement === canvas && P.life === 'ok') { if (KB.options.clickTorch) toggleTorch(); else if (P.hiding) exitHide(); else interact(); } });

  function findFocus() {
    const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw);
    let best = null, bestD = 9;
    for (const it of [...level.interactables, ...items.interactables(), ...friendTargets()]) {
      const dx = it.x - P.x, dz = it.z - P.z, d = Math.hypot(dx, dz);
      if (d > (it.r || 1.7)) continue;
      if ((dx * fx + dz * fz) / (d || 1) < 0.45) continue;
      if (d < bestD) { bestD = d; best = it; }
    }
    return best;
  }

  // ---- マルチ ----
  let netPlayers = [];          // 自分以外も入った、全員の状態（親が配る）
  const remote = new Map();     // 親：子の id → 最後に届いた状態
  const heard = new Map();      // 親：子から最後に届いた時刻（しばらく何も来なければ、抜けたことにする）
  let hostHeard = performance.now();
  let sendT = 0, worldT = 0;
  function friendTargets() {   // 倒れた仲間を「助け起こす」
    if (!net) return [];
    return others.list().filter((s) => s && s.down && !s.hidden).map((s) => ({ x: s.x, z: s.z, r: 1.6, player: s.id, label: () => '助け起こす（長押し）', act: () => ({}) }));
  }
  const REVIVE_SEC = 3;       // 助け起こすのに、押し続ける秒数（すぐ起こせてしまわないように）
  let holding = false, holdT = 0, holdOf = null;
  function updateHold(dt) {
    const f = (P.life === 'ok' && !P.hiding && playing) ? focus : null;
    if (holding && f?.player) {
      if (holdOf !== f.player) { holdOf = f.player; holdT = 0; }
      holdT += dt;
      if (holdT >= REVIVE_SEC) { reviveFriend(f.player); holding = false; holdT = 0; holdOf = null; }
    } else { holdT = 0; holdOf = null; if (!f?.player) holding = false; }
    const on = holdT > 0;
    $('hold').style.display = on ? 'block' : 'none';
    if (on) $('holdbar').style.width = Math.min(100, holdT / REVIVE_SEC * 100) + '%';
  }
  function reviveFriend(id) {
    if (isHost) net.send(id, { t: 'revive', by: P.id }); else net.send({ t: 'revive', target: id });
    SND.rise(); toast('仲間を助け起こした', 1.6);
  }
  function hostAct(id, m) {   // 親：子から届いた「調べる」を、親の世界でおこなう
    const it = [...level.interactables, ...items.interactables()].find((x) => x.key === m.key);
    if (!it) return;
    const p = { id, inv: Array.isArray(m.inv) ? m.inv.slice(0, 4) : [], invMax: 4 };
    const res = it.act(p) || {};
    const out = { sound: res.sound, msg: res.msg, escape: res.escape };
    if (res.hide) { res.hide.state.occupant = id; out.hideKey = res.hide.state.id; }
    net.send(id, { t: 'actres', res: out, inv: p.inv });
  }
  if (isHost) {
    $('room').textContent = '部屋コード ' + net.code + '　1人';
    const count = () => { $('room').textContent = '部屋コード ' + net.code + '　' + (net.conns.size + 1) + '人'; };
    const welcome = (id) => net.send(id, { t: 'welcome', id, stage: stage.id, world: snapshotWorld(world) });
    net.on('join', (id) => { welcome(id); toast('仲間が入ってきた', 2); count(); });
    for (const id of net.conns.keys()) { welcome(id); heard.set(id, performance.now()); }   // ロビーにいた仲間も、いっしょに始める
    count();
    net.on('leave', (id) => {
      remote.delete(id);
      for (const h of world.hides) if (h.occupant === id) h.occupant = null;
      toast('仲間が抜けた', 2); count();
    });
    net.on('msg', (id, m) => {
      if (m.t === 'me') { remote.set(id, { ...m.s, id }); heard.set(id, performance.now()); }
      else if (m.t === 'act') hostAct(id, m);
      else if (m.t === 'bye') { heard.delete(id); net.conns.get(id)?.close(); if (net.conns.delete(id)) net.emit('leave', id); }
      else if (m.t === 'unhide') { const h = world.hides.find((x) => x.id === m.id); if (h && h.occupant === id) h.occupant = null; }
      else if (m.t === 'revive') { if (m.target === P.id) life.revive(id); else net.send(m.target, { t: 'revive', by: id }); }
    });
  }
  if (isGuest) {
    $('room').textContent = '部屋コード ' + net.code;
    net.on('msg', (m) => {
      hostHeard = performance.now();
      if (m.t === 'world') {
        const keep = P.hiding?.state.id;
        applyWorld(world, m.w);
        netPlayers = m.players;
        if (keep) { const h = world.hides.find((x) => x.id === keep); if (h) h.occupant = P.id; }
        $('room').textContent = '部屋コード ' + net.code + '　' + m.players.length + '人';
      } else if (m.t === 'actres') { P.inv = m.inv; showResult(m.res); }
      else if (m.t === 'ev') onEvent(m.ev);
      else if (m.t === 'revive') life.revive(m.by);
      else if (m.t === 'bye') net.emit('lost');
    });
    net.on('lost', () => { playing = false; document.body.classList.add('lost'); if (document.pointerLockElement) document.exitPointerLock(); });
  }
  if (net) addEventListener('pagehide', () => { if (isGuest) net.send({ t: 'bye' }); else net.broadcast({ t: 'bye' }); });
  $('lostback').addEventListener('click', () => { fresh = true; location.reload(); });
  if (net) document.body.classList.add('net');
  function netTick(dt) {
    sendT -= dt; worldT -= dt;
    const now = performance.now();
    if (isGuest && sendT <= 0) { sendT = 1 / 15; net.send({ t: 'me', s: myState() }); }
    if (isGuest && now - hostHeard > 30000 && !document.body.classList.contains('lost')) net.emit('lost');
    if (isHost) for (const [id, t0] of heard) if (now - t0 > 30000) { heard.delete(id); net.conns.get(id)?.close(); if (net.conns.delete(id)) net.emit('leave', id); }
    if (isHost) {
      netPlayers = [myState(), ...remote.values()];
      if (worldT <= 0) { worldT = 1 / 10; net.broadcast({ t: 'world', w: snapshotWorld(world), players: netPlayers }); }
    }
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
    if (!isGuest && (!F.monsters || playing || dev.isOpen() || isHost)) kage.simulate(dt, playersForWorld(), F.monsters).forEach(onEvent);
    if (net) netTick(dt);
    others.update(netPlayers, P.id, camera, dt);
    if (world.flags.cleared && !won) win();   // だれかが玄関を開けたら、全員で脱出
    kage.sync(camera, dt);
    items.sync(camera, t, F.showItems);
    let near = 99;
    for (const e of world.enemies) if (!e.dying) near = Math.min(near, Math.hypot(e.x - P.x, e.z - P.z));
    const kk = { near };
    // 近くにいると、心臓の音とささやき
    if (playing && kk.near < 8) {
      heartT -= dt;
      if (heartT < 0) { const v = 1 - kk.near / 8; SND.heart(0.3 + v * 0.7); heartT = 1.1 - v * 0.6; if (Math.random() < 0.3) SND.whisper(Math.random() * 2 - 1); }
    }
    updateHold(dt);
    if (shake > 0) { shake -= dt; camera.position.x += (Math.random() - 0.5) * shake * 0.15; camera.position.y += (Math.random() - 0.5) * shake * 0.1; }

    // 懐中電灯はときどき弱くなる
    torchFlick -= dt;
    let k = 1;
    if (torchFlick < 0) torchFlick = 6 + Math.random() * 14;
    else if (torchFlick < 0.35 && !F.noFlicker) k = Math.random() < 0.5 ? 0.15 : 0.7;
    if (torchOn && playing && !F.infBattery) {
      P.battery -= dt * 100 / 240;   // 満タンで約4分
      if (P.battery <= 0) { P.battery = 0; if (!useBattery()) { torchOn = false; toast('懐中電灯の電池が切れた……', 2.5); SND.click(); } }
    }
    if (P.battery < 20 && torchOn) { k *= 0.45 + P.battery / 40; if (Math.random() < 0.02) k *= 0.2; }   // 電池が少ないと暗く、ちらつく
    torch.intensity = torchOn ? 14 * k : 0;
    glow.intensity = torchOn ? 0.25 * k : 0;
    const eOn = !torchOn && P.battery <= 0 && !P.hiding && P.life === 'ok';
    if (eOn && !emergencyOn && playing) toast('非常灯が、足元をぼんやり照らしている……', 3);
    emergencyOn = eOn;
    emergency.intensity += ((eOn ? F.emergencyI : 0) - emergency.intensity) * Math.min(1, dt * 4);
    $('batbar').style.width = P.battery + '%';
    $('bat').classList.toggle('low', P.battery < 20);

    if (playing) {
      life.update(dt);
      focus = (P.hiding || P.life !== 'ok') ? null : findFocus();
      const lb = focus ? focus.label(P) : '';
      $('prompt').textContent = focus ? (player.touch ? lb : `${KB.first('use')}${focus.player ? ' 長押し：助け起こす' : '：' + lb}`) : '';
      $('act').classList.toggle('on', !!focus);
      if (focus) $('act').textContent = focus.player ? '助ける' : lb.startsWith('拾う') ? '拾う' : lb.startsWith('ロッカー') ? '隠れる' : lb.length > 4 ? '調べる' : lb;
      if (P.hiding) { $('act').textContent = '出る'; $('act').classList.add('on'); $('prompt').textContent = player.touch ? '' : `${KB.first('use')} / ${KB.first('exit')}：出る`; }
      const room = mini.draw(P, { hides: F.showHides, friends: others.list().map((f) => ({ x: f.x, z: f.z, fx: f.fx, fz: f.fz, down: f.down, color: PLAYER_COLORS[f.id] || '#888' })) });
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
  window.__game = { torchOn: () => torchOn, P, others, net, reviveFriend, life, exitHide, kage, items, world, interact: () => interact(), drawInv, level, renderer, scene, camera, setPlaying: (v) => { playing = v; document.body.classList.toggle('title', !v); } };
}

const hot = window.claude?.hot;
if (hot?.ready) hot.ready((d) => boot(d)); else boot(hot?.data ?? {});
