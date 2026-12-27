// 廃校（試作）：起動、描画のループ、画面の表示。
import * as THREE from '../vendor/three.module.js';
import { buildLevel } from './level.js';
import { createPlayer } from './player.js';
import { createMinimap } from './minimap.js';
import * as SND from './sound.js';
import { createDev } from './dev.js';
import { createKagebo } from './kagebo.js';
import { createItems } from './items.js';
import { createBoxes } from './boxes.js';
import { createHanako } from './hanako.js';
import { createWonders, rollSeven } from './wonders.js';
import { createMirror } from './mirror.js';
import { mySkin } from './skin.js';
import { createHands } from './hands.js';
import { TOOLS, TUNE, newBox } from './tools.js';
import { createLife } from './life.js';
import { createWorld, snapshotWorld, applyWorld } from './world.js';
import { runTitle } from './title.js';
import { STAGES } from './stages.js';
import { loadStageMap } from './floors.js';
import { cleanName, myName } from './name.js';
import { createBots } from './bots.js';
import { createKnock } from './knock.js';
import { createLurker } from './lurker.js';
import { ROLES, EFFECT, MISSIONS, strength, freeRole, bump, deal, progress, results, BETRAY, RULE, dealTraitor, watchTraitor, activeTraitor, addLog } from './missions.js';
import { createOthers, torchShadow, PLAYER_COLORS, PLAYER_NAMES } from './others.js';
import * as KB from './keys.js';
import { openSettings, settingsOpen } from './settings.js';
import { createTutorial, seenTutorial } from './tutorial.js';
import { prefs, onPrefs } from './prefs.js';

const $ = (id) => document.getElementById(id);

async function boot(saved) {
  // タイトル画面で、ソロ／ステージを選ぶ（つづきからなら、前のステージのまま）
  const canContinue = !!(saved && saved.x && saved.map);
  const choice = await runTitle({ canContinue });
  if (choice.mode !== 'continue') saved = {};
  const net = choice.net || null;              // マルチのときだけ（host：部屋を作った人、guest：入った人）
  const isHost = net?.role === 'host', isGuest = net?.role === 'guest';
  const stage = choice.stage || STAGES.find(s => s.maps?.join('+') === saved.map) || STAGES[0];
  const MAP_URL = stage.maps.join('+');   // 続きから始めるときの目印
  const map = await (choice.map || loadStageMap(stage));

  const canvas = $('view');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
  renderer.shadowMap.enabled = true;           // 懐中電灯の光を、壁や扉でさえぎる
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const SCALE = 0.5;                          // 半分の解像度で描いて、ドットっぽく見せる
  const resize = () => {
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2) * (prefs.smooth ? 0.85 : SCALE));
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
  const lift = new THREE.AmbientLight(0x8890b8, 0);   // 明るさの設定で足す光
  scene.add(lift);
  onPrefs((p) => {
    lift.intensity = Math.max(0, p.bright - 1) * 0.9;
    canvas.style.filter = p.bright < 1 ? `brightness(${p.bright})` : p.bright > 1 ? `brightness(${1 + (p.bright - 1) * 0.35})` : '';
    camera.fov = p.fov; resize();
    document.body.classList.toggle('dot', p.dot);
  });
  const fog = scene.fog;

  // 懐中電灯：カメラに付いていて、少し右下から前を照らす
  const torch = new THREE.SpotLight(0xfff1d6, 14, 22, 0.42, 0.55, 1.4);
  torch.position.set(0.18, -0.2, 0);
  const torchTarget = new THREE.Object3D(); torchTarget.position.set(0.05, -0.1, -5);
  camera.add(torch, torchTarget); torch.target = torchTarget;
  torchShadow(torch);
  const glow = new THREE.PointLight(0xffe0b0, 0.25, 2.5, 2);   // 手元のこぼれ光
  camera.add(glow);
  // 非常灯：電池が切れて、予備もないとき、足元だけがぼんやり見える（影法師を追い払う力はない）
  const emergency = new THREE.PointLight(0x9fb4d8, 0, 6.5, 1.3);
  emergency.position.set(0, -0.5, 0);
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
  Object.assign(P, { id: net ? net.id : 'me', inv: [], invMax: 4, battery: 100, box: null, curse: false });
  // 床・壁・扉・家具は、光をさえぎって影を受ける
  scene.traverse((o) => {
    if (!o.isMesh || !o.material?.isMeshLambertMaterial) return;
    o.castShadow = o.receiveShadow = true;
    o.material.shadowSide = THREE.DoubleSide;
  });
  // (x,z) から (dx,dz) の向きに、壁か閉まった扉までの距離（仲間の光の筋を、そこで切る）
  const reach = (x, z, dx, dz, max) => {
    for (let d = 0.2; d < max; d += 0.2) {
      const cx = Math.floor(x + dx * d), cy = Math.floor(z + dz * d), c = level.at(cx, cy), door = level.doorAtCell(cx, cy);
      if (c === '#' || c === 'W' || (door && door.open < 0.5)) return d - 0.2;
    }
    return max;
  };
  const others = createOthers(scene, reach);   // ほかのプレイヤーの姿（マルチ）
  const items = createItems(scene, level, world, map);
  const boxes = createBoxes(scene, level, world, map);
  const hanako = createHanako(scene, level, world);
  const hands = createHands($('hands'));
  let startTime = 0;   // はじめて「はじめる」を押した時から数える
  const kage = createKagebo(scene, level, world);
  // 怪異から届く出来事（マルチでは、親から全員に届く）
  const wonders = createWonders(scene, level, world, kage);
  const mirror = createMirror(scene, level, world, kage);
  // ボットの仲間（部屋を作った人か、ひとり用の自分の所で動かす）
  const bots = createBots(level, world, {
    revive: (id, by) => {
      if (id === P.id) { life.revive(by); toast('ボットが助け起こしてくれた', 2); }
      else net?.send(id, { t: 'revive', by });
    },
  });
  bots.want = isGuest ? 0 : (choice.bots || 0);
  // ---- 花子さんの封印（3番目の個室をノックするミニゲーム）----
  const stall = { get x() { return hanako.SEAL.x - 1.1; }, get z() { return hanako.SEAL.z; } };
  const lurker = createLurker(scene, level, world);
  let knockMode = 'seal';
  const trapped = () => world.lurker?.trapped || [];
  const knockSpots = () => {
    if (P.trapped) return [];
    const list = [];
    if (world.flags.curse) list.push({ x: stall.x, z: stall.z, r: 1.3, label: () => '三番目の扉をノックする（花子さんを封じる）', act: () => ({ knock: 'seal' }) });
    if (trapped().length) list.push({ x: lurker.door.x + 0.6, z: lurker.door.z, r: 1.3, label: () => '手前の扉をノックする（仲間を出す）', act: () => ({ knock: 'rescue' }) });
    return list;
  };
  const knock = createKnock({
    send: (r) => { if (isGuest) net.send({ t: 'knock', r, mode: knockMode }); else hostKnock(r, knockMode); },
    onClose: () => { if (!player.touch && playing) canvas.requestPointerLock?.()?.catch?.(() => {}); },
  });
  function openKnock(mode) { knockMode = mode === 'rescue' ? 'rescue' : 'seal'; knock.show(knockMode === 'rescue'); if (document.pointerLockElement) document.exitPointerLock(); }
  function hostKnock(r, mode) {   // 親：ノックの結果を世界におこなう
    if (mode === 'rescue') { if (r === 'done' && lurker.release()) onEvent({ type: 'free' }); return; }
    if (!world.flags.curse) return;
    if (r === 'done') { hanako.reset(); onEvent({ type: 'sealed' }); return; }
    hanako.knock(stall, r === 'fail');
    kage.noise(stall.x, stall.z, 12);
  }
  function onEvent(ev) {
    if (ev.type === 'sealed') {   // 呪いが終わる：日記は消える
      P.curse = false;
      if (P.box?.type === 'diary') P.box = null;
      SND.ward(); toast('花子さんは、三番目の個室に封じられた', 4);
    }
    if ((ev.type === 'touch' || ev.type === 'hanako') && bots.has(ev.player)) bots.hurt(ev.player, ev.type === 'hanako' ? TUNE.hanako.hit : 1);
    if (ev.type === 'lit') SND.hiss();
    if (ev.type === 'kill' && ev.by && !isGuest) bump(world, ev.by, 'kills');
    if (ev.type === 'found') { SND.whisper(0); toast('花子さんと目が合った……。個室から出てくる', 4); }
    if (ev.type === 'lurk') SND.whisper(0);
    if (isHost) net.broadcast({ t: 'ev', ev });
    if (ev.type === 'door') SND.creak();
    if (ev.type === 'trap') { SND.sting(); if (ev.player !== P.id) toast('仲間が、花子さんにトイレへ連れていかれた！', 4); }
    if (ev.type === 'free') SND.creak();
    if (ev.type === 'broadcast') { SND.chime(); toast(`キーンコーン……　${ev.name}の廊下で放送が鳴っている`, 3); }
    if (ev.type === 'hanako') { if (isHost || !net) hanako.banish(); }   // 触れたら、しばらく消える（あとで別の場所に出る）
    if (ev.type === 'touch' && ev.player === P.id) {
      if (guardHit(false)) return;
      if (life.damage(1, 'kage')) { SND.sting(); hurt(); knock.close(); }
    }
    if (ev.type === 'kinshout' && level.floorOf(ev.z) === level.floorOf(P.z)) {   // 金次郎像が気づいた：同じ階にだけ聞こえる。近いほど大きい
      const d = Math.hypot(ev.x - P.x, ev.z - P.z);
      SND.shout(Math.max(0.45, 1 - d / 40));
      const el = $('shout'); el.textContent = ev.player === P.id ? 'はあっ！！' : 'はあっ！'; el.classList.toggle('far', ev.player !== P.id && d > 12);
      el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
      if (ev.player === P.id) toast('気づかれた！　止まれ！', 2);
    }
    if (ev.type === 'gaze' && ev.player === P.id) { SND.whisper(0); toast('肖像画に見られた……　影法師に、場所を知られた', 3); }
    if (ev.type === 'doll' && ev.player === P.id) {
      if (life.damage(1, 'doll')) { SND.sting(); hurt(); knock.close(); toast('……人体模型に、つかまれた', 2.5); }
    }
    if (ev.type === 'mirrorhit' && ev.player === P.id) {
      if (life.damage(1, 'mirror')) { SND.sting(); hurt(); knock.close(); toast('……仲間じゃない！　偽物にさわられた', 2.5); }
    }
    if (ev.type === 'kinjiro' && ev.player === P.id) {
      if (life.damage(1, 'kinjiro')) { SND.sting(); hurt(); knock.close(); toast('……金次郎像に、ぶつかられた', 2.5); }
    }
    if (ev.type === 'hanako' && ev.player === P.id) {
      if (guardHit(true)) return;
      if (life.damage(TUNE.hanako.hit, 'hanako')) { knock.close(); SND.sting(); hurt(); toast('……花子さんに、触れられた', 2.5); }
    }
  }
  // 懐中電灯など、怪異の判定に使うプレイヤーの情報（マルチでは、ほかの人の分もここに並ぶ）
  const fwdV = new THREE.Vector3();
  function playersForWorld() {
    camera.getWorldDirection(fwdV);
    // 閉じ込められた人と、助けるノック中の人は、怪異から見えない扱いにする
    return [myState(), ...others.list().filter(Boolean)].map((p) => (p.safe ? { ...p, hidden: true } : p));
  }
  function myState() {
    camera.getWorldDirection(fwdV);
    return { mv: P.life === 'ok' && P.moving > 0.3 ? (P.running ? 2 : 1) : 0, burnRate: 1 + EFFECT.burnBoost * power('light'), bat: P.inv.filter((it) => it.type === 'battery').length, usedBat: !!P.usedBattery, skin: mySkin(), id: P.id, name: myName(), x: P.x, y: camera.position.y, z: P.z, fx: fwdV.x, fy: fwdV.y, fz: fwdV.z,
      torch: torchOn && torch.intensity > 3, range: 12, angle: torch.angle,
      safe: !!P.trapped || (knock.isOpen() && knockMode === 'rescue'),
      hidden: !!P.hiding || P.life === 'ghost', ghost: P.life === 'ghost', hideFront: P.hiding?.front, down: P.life !== 'ok', hp: P.hp, curse: !!P.curse, tool: P.box?.type || null };
  }
  // ---- 役目と秘密ミッション ----
  const power = (role) => strength(world, P.id, role);
  const authority = !isGuest;
  function reportStat(k) { if (authority) bump(world, P.id, k); else net.send({ t: 'stat', k }); }
  const wasDown = new Set();
  function missionTick(states) {   // 親：倒れた回数、倉庫の一番乗り、配り忘れ、脱出の結果
    const humans = states.filter((p) => !String(p.id).startsWith('b'));
    if (world.betrayal === undefined && world.time > RULE.dealAfter) dealTraitor(world, humans.map((p) => p.id), choice.setting || 'random');
    watchTraitor(world, states);
    const ids = states.map((p) => p.id);
    for (const id of ids) if (!(id in world.roles) && net) { const r = freeRole(world.roles); if (r) world.roles[id] = r; }
    deal(world, ids, !!net);
    for (const p of states) {
      if (p.ghost) continue;
      const who = p.name || PLAYER_NAMES[p.id] || 'だれか';
      if (p.down && !wasDown.has(p.id)) { wasDown.add(p.id); bump(world, p.id, 'downs'); addLog(world, `${who}が倒れた`); } else if (!p.down && wasDown.delete(p.id)) addLog(world, `${who}が起き上がった`);
      if (!world.flags.firstStorage && !p.ghost && level.roomAt(p.x, p.z)?.id === 'storage') world.flags.firstStorage = p.id;
    }
    const early = world.flags.early;
    if (early && !world.flags.cleared) {   // 先に脱出：のこりは時間内に玄関へ
      if (!early.logged) { early.logged = true; const by = states.find((p) => p.id === early.by); addLog(world, `${by?.name || PLAYER_NAMES[early.by] || 'だれか'}が、先に外へ出た`); }
      for (const p of humans) if (!p.down && Math.hypot(p.x - level.exit.x, p.z - level.exit.y) < RULE.outRange) early.out[p.id] = 1;
      if (world.time > early.until || humans.every((p) => early.out[p.id] || p.down)) world.flags.cleared = true;
      else if (Math.random() < 0.02) kage.noise(level.exit.x, level.exit.y - 2, 40);   // 怪異が玄関に集まる
    }
    if (!world.flags.cleared || world.results) return;
    // 脱出の前に「裏切り者はだれ？」の投票（裏切りありえる回で、先に脱出がなかったとき）
    if (world.betrayal && !early && humans.length >= 2) {
      const v = (world.vote ||= { until: world.time + RULE.voteSec, votes: {} });
      if (world.time < v.until && !humans.every((p) => p.id in v.votes)) return;
    }
    world.results = results(world, humans, level.exit, world.vote?.votes);
  }
  // 投票の画面（全員）
  let voteShown = false, myVote = null;
  function voteHud() {
    if (!world.vote || world.results) return;
    if (!voteShown) {
      voteShown = true; playing = false; holding = false; knock.close(); document.body.classList.add('voting');
      if (document.pointerLockElement) document.exitPointerLock();
      const list = [...netPlayers.filter((p) => p.id !== P.id && !String(p.id).startsWith('b')).map((p) => [p.id, p.name || PLAYER_NAMES[p.id] || 'なかま']), ['none', 'いない']];
      $('vote-list').replaceChildren(...list.map(([id, name]) => {
        const b = document.createElement('button'); b.textContent = name;
        b.onclick = () => {
          myVote = id;
          if (authority) world.vote.votes[P.id] = id; else net.send({ t: 'vote', to: id });
          for (const o of $('vote-list').children) o.classList.toggle('on', o === b);
          $('vote-msg').textContent = '投票した。みんなを待っている……';
        };
        return b;
      }));
    }
    $('vote-time').textContent = `あと${Math.max(0, Math.ceil(world.vote.until - world.time))}秒`;
  }
  // 裏切り：お知らせ、やめるボタン、先に脱出のカウントダウン
  let btTold = false, earlyTold = false;
  function betrayHud() {
    const mine = activeTraitor(world)?.id === P.id;
    document.body.classList.toggle('traitor', mine && !world.flags.cleared);
    if (world.betrayal && playing && !btTold) { btTold = true; setTimeout(() => toast('この部屋には、裏切り者がいるかも（ゲームの中の裏切りです）', 4), 4500); }
    const early = world.flags.early;
    $('countdown').style.display = early && !world.flags.cleared ? 'block' : 'none';
    if (!early) return;
    const out = !!early.out[P.id];
    if (!earlyTold) { earlyTold = true; SND.sting(); toast(out ? '先に外へ出た……' : `${nameOf(early.by)}が、先に外へ出た！　玄関へ急いで！`, 4); }
    $('countdown').textContent = out ? `外に出た。のこり ${Math.max(0, Math.ceil(early.until - world.time))}秒` : `玄関へ！　あと ${Math.max(0, Math.ceil(early.until - world.time))}秒`;
    if (out && !world.flags.cleared) { life.leave(); $('ghostinfo').firstChild.textContent = '🚪 外に出た（観戦中）'; }
  }
  function quitBetray() {
    if (activeTraitor(world)?.id !== P.id) return;
    if (authority) world.traitor.quit = true; else net.send({ t: 'quit' });
    toast('裏切りをやめた。ふつうのミッションにもどる', 2.5);
  }
  for (const id of ['quit-bt', 'quit-hud']) {
    $(id).addEventListener('click', (e) => { e.stopPropagation(); quitBetray(); });
    $(id).addEventListener('pointerdown', (e) => e.stopPropagation());
  }
  let senseT = 0, missionShown = false;
  function roleHud(dt) {
    const role = world.roles?.[P.id], mine = progress(world, P.id);
    const txt = `${role ? '役目：' + ROLES[role].name + '　' : ''}${mine ? '🎯 ' + mine : ''}`;
    if ($('mission').textContent !== txt) $('mission').textContent = txt;
    if (mine && !missionShown && playing && (!net || world.betrayal !== undefined)) { missionShown = true; toast(activeTraitor(world)?.id === P.id ? mine : 'あなたの秘密ミッション：' + MISSIONS[world.missions[P.id]].text, 4); }
    // 鍵係：近くに鍵や電池があると知らせる
    const range = EFFECT.senseRange * power('key');
    const found = range > 0 && playing && P.life === 'ok' && world.items.some((it) => !it.taken && level.floorOf(it.z) === level.floorOf(P.z) && Math.hypot(it.x - P.x, it.z - P.z) < range);
    $('sense').style.display = found ? 'block' : 'none';
    senseT -= dt;
    if (found && senseT <= 0) { senseT = 2.2; SND.ping(); }
  }
  // 救護係：保健室でハートを1つ回復（自分が満タンなら、そばの仲間）
  function nurseSpot() {
    const at = level.landmarks.nurse, max = Math.round(EFFECT.nurseUses * power('medic'));
    if (!at || max <= 0) return [];
    const left = max - (P.nurseUsed || 0);
    return [{ x: at.x, z: at.z, r: 1.7, hid: 'nurse', hold: 2, holdLabel: '手当てをしている……', label: () => (left > 0 ? `保健室で手当てする（長押し・あと${left}回）` : '手当ての道具は、使いきった'), act: () => {
      if (left <= 0) return { sound: 'locked' };
      const friend = P.hp < P.hpMax ? null : others.list().find((f) => f && !f.down && f.hp < P.hpMax && Math.hypot(f.x - P.x, f.z - P.z) < 3);
      if (P.hp >= P.hpMax && !friend) return { sound: 'locked', msg: 'いまは、手当てはいらなさそうだ' };
      if (!friend) { life.heal(1); drawHp(); } else if (bots.has(friend.id)) bots.heal(friend.id); else sendTo(friend.id, { t: 'mheal', from: P.id });
      P.nurseUsed = (P.nurseUsed || 0) + 1; reportStat('heals');
      return { sound: 'heal', msg: friend ? '仲間の手当てをした' : 'ハートが1つ回復した' };
    } }];
  }
  function showScores(list) {
    const esc = (t) => cleanName(t);
    $('scores').innerHTML = list.map((r, i) => `<li class="${r.id === P.id ? 'me' : ''}"><strong>${list.length > 1 && i === 0 ? '👑MVP ' : ''}${esc(r.name) || PLAYER_NAMES[r.id] || 'あなた'}</strong>`
      + `<span>${r.role ? ROLES[r.role].name : '役目なし'}</span><span>${r.betray ? '【裏切り】' + (r.done ? '○ ' : '× ') + BETRAY[r.betray].text : r.mission ? (r.done ? '○ ' : '× ') + MISSIONS[r.mission].text : ''}${r.titles?.length ? `　<span class="title">《${r.titles.join('・')}》</span>` : ''}</span><em>${r.score}点</em></li>`).join('');
    const bad = list.find((r) => r.betray);
    $('verdict').textContent = !world.betrayal ? '' : bad ? `裏切り者は ${cleanName(bad.name) || PLAYER_NAMES[bad.id]}　―　${bad.done ? '裏切り者の勝ち' : 'チームの勝ち'}` : '裏切り者は、いなかった';
    $('events').replaceChildren(...(list.length > 1 ? world.log || [] : []).slice(-8).map((e) => { const li = document.createElement('li'); li.textContent = `${Math.floor(e.t / 60)}分${e.t % 60}秒　${e.text}`; return li; }));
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
      if (rule === 'team' && net && t >= wait) { life.ghost(); return; }   // マルチ：時間切れで幽霊になる
      if (rule === 'team' && t < wait) $('downsub').textContent = `仲間を待っている……　あと${Math.ceil(wait - t)}秒`;
      else if (t >= wait) { $('downsub').textContent = player.touch ? '' : 'クリック か E でも、やり直せる'; $('retry').style.display = 'inline-block'; }
      else $('downsub').textContent = '';
    },
    onGhost: () => {
      document.body.classList.remove('down'); document.body.classList.add('ghost');
      // 持ち物はその場に落ちる（鍵がなくなって、仲間が詰まないように）
      const ids = P.inv.map((it) => it.id);
      if (isGuest) net.send({ t: 'drop', ids, x: P.x, z: P.z }); else items.drop(ids, P.x, P.z);
      P.inv = []; P.box = null; P.curse = false; torchOn = false;
      ghostClip = P.noclip; P.noclip = true; holding = false;
      drawInv(); toolHud(); SND.whisper(0);
      if (!world.flags.early?.out[P.id]) toast('……体が、軽い。幽霊になった', 3);
    },
    onRespawn: () => {
      if (document.body.classList.contains('ghost')) { document.body.classList.remove('ghost'); P.noclip = ghostClip; torchOn = P.battery > 0; drawInv(); }
      Object.assign(P, { x: level.start.x, z: level.start.z, yaw: Math.PI / 2, pitch: 0, y: P.eye });
      document.body.classList.remove('down'); drawHp(); SND.rise();
      toast('……気がつくと、さっきの廊下にいた', 2.5);
    },
    onRevive: () => { document.body.classList.remove('down'); drawHp(); SND.rise(); toast('仲間に助け起こされた', 2); },
  });
  drawHp();
  // 幽霊：仲間のところへ順番に飛ぶ（階段は使えないので、これで別の階にも行ける）
  let ghostClip = false, watchI = 0;
  function spectate() {
    const alive = others.list().filter((f) => f && !f.ghost);
    if (!alive.length) { toast('見に行ける仲間がいない', 1.4); return; }
    const f = alive[watchI++ % alive.length];
    const l = Math.hypot(f.fx || 0, f.fz || 0) || 1, fx = (f.fx || 0) / l, fz = (f.fz || 0) / l;
    Object.assign(P, { x: f.x - fx * 2, z: f.z - fz * 2, yaw: Math.atan2(-fx, -fz), pitch: 0 });
    toast(nameOf(f.id) + 'を見ている', 1.4);
  }
  // 全員がやられたら（親が判断）、みんなスタートからやり直し
  let wipeT = 0;
  function wipeCheck(dt) {
    const all = [myState(), ...remote.values()];
    if (world.flags.early || world.flags.cleared) return;
    const botUp = bots.list().some((b) => !b.down);
    if (!all.every((p) => p.down) || (botUp && !all.every((p) => p.ghost))) { wipeT = 0; return; }
    if ((wipeT += dt) < 5) return;
    wipeT = 0; net.broadcast({ t: 'wipe' }); wiped();
  }
  function wiped() { life.respawn(); toast('全員がやられた……　スタートからやり直し', 3.5); }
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
  if (!world.items.length && !isGuest) items.placeAll(net ? net.conns.size + 1 : 1);
  if (!world.seven && !isGuest) world.seven = rollSeven((net ? net.conns.size + 1 : 1) + bots.want);   // この回の七不思議（箱より先に決める）
  if (!world.boxes.length && !isGuest) boxes.placeAll(net ? net.conns.size + 1 : 1);
  if (!world.hanakoRoom && !isGuest) { const rooms = Object.keys(level.landmarks.hanakoSpots); world.hanakoRoom = rooms[Math.floor(Math.random() * rooms.length)]; }   // 1階か2階の女子トイレ
  level.useHanako(world.hanakoRoom);
  if (!world.hanako && !isGuest) hanako.reset();   // 電池は、人数がふえた分だけふやす
  if (authority && !Object.keys(world.roles).length) world.roles = { ...(choice.roles || {}) };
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
    if (!seenTutorial()) { tutorial.show(); return; }
    playing = true;
    if (player.touch) return;
    try { await canvas.requestPointerLock(); } catch { /* 固定できなくてもドラッグで見回せる */ }
  };
  const tutorial = createTutorial(player.touch, {
    state: () => ({ x: P.x, z: P.z, yaw: P.yaw, torch: torchOn, doors: world.doors.map((d) => d.target || 0).join(''), map: mapMode }),
    onCard: (open) => { if (open) { playing = false; document.body.classList.remove('paused'); if (document.pointerLockElement) document.exitPointerLock(); } },
    onSteps: (on) => { if (!net) F.monsters = !on; },   // 1人のときは、練習の間は怪異を出さない
    close: () => begin(),
  });
  queueMicrotask(begin);   // 下の準備が終わってから始める
  $('pause').onclick = begin;
  $('pause-tut').addEventListener('click', (e) => { e.stopPropagation(); tutorial.show(); });
  $('pause-tut').addEventListener('pointerdown', (e) => e.stopPropagation());
  document.addEventListener('pointerlockchange', () => {
    if (document.pointerLockElement !== canvas && playing && !dev.isOpen() && !knock.isOpen()) { playing = false; document.body.classList.add('paused'); }
  });
  document.addEventListener('pointerlockerror', () => { $('hint2').textContent = 'マウスを固定できない画面なので、ドラッグで見回してね'; });

  // 調べる（E か 左クリック）
  let focus = null;
  function interact() {
    if (!focus || won) return;
    if (focus.player) { net && reviveFriend(focus.player); return; }
    if (focus.hold) { toast(player.touch ? 'ボタンを押し続ける' : `${KB.first('use')} を長押し`, 1.2); return; }
    doAct(focus);
  }
  function doAct(f) {
    if (isGuest && f.key) { net.send({ t: 'act', key: f.key, inv: P.inv, box: P.box }); return; }   // 子は親に頼む
    const res = f.act(P) || {};
    if (res.noise && !isGuest) kage.noise(res.noise.x, res.noise.z, res.noise.r);
    if (res.broadcast) startBroadcast(res.broadcast);
    if (res.knock) openKnock(res.knock);
    showResult(res);
  }
  // 放送室：スピーカーのある廊下へ、怪異を引きつける（世界を動かす親だけがする。音は全員に届く）
  function startBroadcast(b) {
    const spots = level.speakers.filter((s) => s.side === b.side);
    kage.lure(spots, TUNE.broadcast.sec); hanako.lure(spots, TUNE.broadcast.sec);
    onEvent({ type: 'broadcast', name: b.name });
  }
  // 長押し（助け起こす・箱を開ける）を始める。医療箱があれば、倒れた仲間はワンタッチで起こせる
  function startUse() {
    if (focus?.player) { if (P.box?.type === 'medkit' && P.box.uses > 0) { useTool(); return; } holding = true; }
    else if (focus?.hold) holding = true;
    else interact();
  }
  function showResult(res) {
    if (res.sound === 'door-open' || res.sound === 'door-close') SND.door(res.sound === 'door-open');
    else if (res.sound === 'unlock') { SND.unlock(); SND.door(true); }
    else if (res.sound === 'pickup') SND.pickup();
    else if (res.sound === 'locked') SND.locked();
    else if (res.sound === 'box') SND.box();
    if (res.msg) toast(res.msg);
    if (res.warp) takeStairs(res.warp);
    if (res.escape) win();
    if (res.hide) enterHide(res.hide);
    if (res.hideKey) { const h = level.hides.find((x) => x.state.id === res.hideKey); if (h) enterHide(h); }
    drawInv();
  }
  // 階段：暗転して、別の階の階段の前へ
  function takeStairs(w) {
    Object.assign(P, { x: w.x, z: w.z, yaw: w.yaw, pitch: 0 });
    for (let k = 0; k < 4; k++) setTimeout(() => SND.step(false), k * 170);
    const f = $('fade'); f.style.transition = 'none'; f.style.opacity = 1;
    setTimeout(() => { f.style.transition = 'opacity .5s'; f.style.opacity = 0; }, 420);
    toast(level.floors[level.floorOf(w.z)].label, 1.6);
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
    P.inv.splice(i, 1); P.battery = 100; P.usedBattery = true; drawInv(); SND.click(); toast('電池を入れかえた', 1.5);
    return true;
  }
  // 脱出
  let won = false;
  function win() {
    if (won) return;
    if (authority && !world.results) { world.flags.cleared = true; missionTick([myState(), ...remote.values()]); }
    if (!world.results) return;   // 入った人は、親から結果が届くのを待つ
    document.body.classList.remove('voting');
    if (world.flags.early && !world.flags.early.out[P.id]) { document.querySelector('#win h2').textContent = '取り残された'; document.querySelector('#win p').textContent = '玄関の戸が、目の前で閉まった。'; }
    showScores(world.results);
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
  let devUsed = false;
  const dev = createDev(document.body, (open) => {
    // 開発者モードを一度開いたら無敵にする（「体力」の「無敵」で切れる）
    if (open && !devUsed) { devUsed = true; life.opt.godMode = true; toast('開発者モード：無敵', 2); }
    document.body.classList.toggle('devopen', open);
    if (open) { if (document.pointerLockElement) document.exitPointerLock(); }
    else if (!player.touch && playing) canvas.requestPointerLock?.()?.catch?.(() => {});
  });
  const F = dev.flags;
  F.noFlicker = false; F.infBattery = false; F.showItems = false; F.bright = false; F.noFog = false; F.info = false; F.monsters = true; F.emergencyI = 9;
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
  dev.cycle(K, 'ボットの仲間', ['0', '1', '2', '3'], () => String(bots.want), (v) => { bots.want = +v; }, '人とあわせて4人まで');
  dev.action(K, '影法師を目の前に出す', () => { F.monsters = true; if (!kage.spawnInFront(camera)) toast('ここには出せない', 1); });
  dev.cycle(K, '影法師の数', ['0', '1', '3', '5', '8', '12'], () => String(kage.opt.count), (v) => kage.setCount(+v));
  dev.toggle(K, '影法師を止める', () => kage.opt.frozen, (v) => { kage.opt.frozen = v; });
  dev.action(K, '影法師をぜんぶ消す', () => kage.clear());
  const setSeven = (name, v) => { world.seven = (world.seven || []).filter((n) => n !== name).concat(v ? [name] : []); };   // 開発者モードで出し入れ
  const hasSeven = (name) => (world.seven || []).includes(name);
  dev.toggle(K, '二宮金次郎像', () => hasSeven('kinjiro'), (v) => setSeven('kinjiro', v));
  dev.action(K, '金次郎像を目の前に出す', () => { F.monsters = true; setSeven('kinjiro', true); const x = P.x - Math.sin(P.yaw) * 5, z = P.z - Math.cos(P.yaw) * 5; if (level.floorOf(z) !== 0 || level.blocked(Math.floor(x), Math.floor(z))) { toast('1階の、前が5mあいている所で使ってね', 2); return; } wonders.appear([], { x, z }); });
  dev.toggle(K, '音楽室の肖像画', () => hasSeven('portrait'), (v) => setSeven('portrait', v));
  dev.toggle(K, '人体模型', () => hasSeven('doll'), (v) => setSeven('doll', v));
  dev.action(K, '人体模型を後ろに出す', () => { const x = P.x + Math.sin(P.yaw) * 4, z = P.z + Math.cos(P.yaw) * 4; if (level.blocked(Math.floor(x), Math.floor(z))) { toast('後ろが4mあいている所で使ってね', 2); return; } F.monsters = true; setSeven('doll', true); world.doll = { x, z, awake: true, moving: false, rest: 0, lost: 0 }; });
  dev.toggle(K, '勝手に鳴るピアノ', () => hasSeven('piano'), (v) => { setSeven('piano', v); if (!v && world.piano) world.piano.until = 0; });
  dev.toggle(K, '鏡の偽物', () => hasSeven('mirror'), (v) => setSeven('mirror', v));
  dev.action(K, '偽物を近くに出す', () => { F.monsters = true; setSeven('mirror', true); const x = P.x - Math.sin(P.yaw) * 5, z = P.z - Math.cos(P.yaw) * 5; if (level.blocked(Math.floor(x), Math.floor(z))) { toast('前が5mあいている所で使ってね', 2); return; } mirror.appear(playersForWorld(), { x, z }); });
  dev.action(WP, '鏡の前', () => { const s = mirror.spot(); Object.assign(P, { x: s.x + Math.sin(s.ry) * 2.5, z: s.z, yaw: s.ry, pitch: 0 }); });
  dev.action(E, 'ピアノを鳴らす', () => { F.monsters = true; setSeven('piano', true); wonders.play(); });
  const LF = '体力';
  dev.action(LF, '体力を満タン', () => { life.heal(); drawHp(); });
  dev.action(LF, '体力を1つ減らす', () => { P.invulnT = 0; if (life.damage(1, 'dev')) { SND.sting(); hurt(); } });
  dev.toggle(LF, '無敵', () => life.opt.godMode, (v) => { life.opt.godMode = v; });
  dev.action(LF, '今すぐ倒れる', () => { P.invulnT = 0; life.down(); });
  dev.action(LF, '幽霊になる／戻る', () => { if (P.life === 'ghost') { life.respawn(); return; } P.invulnT = 0; life.down(); life.ghost(); }, 'マルチで時間切れになった人の状態');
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
  dev.action(E, '校内放送（西側）', () => { SND.initSound(); startBroadcast({ side: 'west', name: '西側' }); });
  dev.action(E, '校内放送（東側）', () => { SND.initSound(); startBroadcast({ side: 'east', name: '東側' }); });
  dev.action(E, '遠くの物音を鳴らす', () => { SND.initSound(); SND.distant(); });
  dev.action(E, '懐中電灯をちらつかせる', () => { torchFlick = 0.34; F.noFlicker = false; });
  dev.action(E, '鍵の扉もぜんぶ開ける', () => level.doors.forEach(d => { if (!d.glass) d.target = 1; }));
  dev.action(E, '扉をぜんぶ閉める', () => level.doors.forEach(d => { d.target = 0; }));
  const TL = '道具・花子さん';
  for (const id of Object.keys(TOOLS)) dev.action(TL, `${TOOLS[id].icon} ${TOOLS[id].name}をもらう`, () => { P.box = newBox(id); toolHud(); });
  dev.action(TL, '道具を捨てる', () => { P.box = null; toolHud(); });
  dev.action(TL, 'すべての箱を開ける（中身は出ない）', () => { world.boxes.forEach((b) => { b.open = true; }); });
  dev.action(TL, '箱を置きなおす', () => { boxes.placeAll(net ? net.conns.size + 1 : 1); });
  dev.action(TL, '花子さんを出す（封を解く・すぐ出現）', () => { world.flags.curse = true; world.hanako = { form: 'gone', goneT: 0 }; hanako.spawn(playersForWorld()); });
  dev.action(TL, '徘徊する花子さんを出す（マルチ用）', () => { F.monsters = true; lurker.appear(playersForWorld()); });
  dev.action(TL, '花子さんを個室にもどす', () => { hanako.reset(); P.curse = false; });
  dev.action(TL, '花子さんをひるませる（6秒）', () => hanako.stun(TUNE.stunSec));
  dev.action(TL, '花子さんの個室へワープ', () => { Object.assign(P, { x: hanako.SEAL.x - 2.2, z: hanako.SEAL.z, yaw: -Math.PI / 2, pitch: 0 }); });
  dev.action(TL, '呪い（雑魚がよける）をオフ', () => { P.curse = false; });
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
  dev.action(WP, '玄関の前', () => { Object.assign(P, { x: 31.5, z: 26.5 }); });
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
    if (knock.isOpen()) {   // ノック中は、数字の1〜4で押せる。ほかの操作はできない
      const n = ['1', '2', '3', '4'].indexOf(e.key);
      if (n >= 0 && !e.repeat) knock.press(n);
      if (e.key === 'Escape') knock.close();
      return;
    }
    if (P.life === 'down') { if ($('retry').style.display !== 'none' && (KB.is(e.code, 'use') || KB.is(e.code, 'exit') || e.code === 'KeyR')) life.respawn(); return; }
    if (P.life === 'ghost') {
      if ((KB.is(e.code, 'use') || KB.is(e.code, 'exit')) && !e.repeat) spectate();
      if (KB.is(e.code, 'map') && !e.repeat) cycleMap();
      if (KB.is(e.code, 'mute') && !e.repeat) { const m = SND.toggleMute(); toast(m ? '音：OFF' : '音：ON', 1); }
      return;
    }
    if (P.hiding && (KB.is(e.code, 'use') || KB.is(e.code, 'exit'))) { exitHide(); return; }
    if (KB.is(e.code, 'use') && !e.repeat) startUse();
    if (KB.is(e.code, 'tool') && !e.repeat) useTool();
    if (KB.is(e.code, 'give') && !e.repeat) giveBattery();
    if (KB.is(e.code, 'torch') && !e.repeat) toggleTorch();
    if (KB.is(e.code, 'map') && !e.repeat) cycleMap();
    if (KB.is(e.code, 'mute') && !e.repeat) { const m = SND.toggleMute(); toast(m ? '音：OFF' : '音：ON', 1); }
  });
  addEventListener('keyup', (e) => { if (KB.is(e.code, 'use')) holding = false; });
  addEventListener('blur', () => { holding = false; });
  // スマホのボタン
  $('fl').addEventListener('pointerdown', (e) => { e.stopPropagation(); toggleTorch(); });
  $('act').addEventListener('pointerdown', (e) => { e.stopPropagation(); if (P.life === 'down') return; if (P.life === 'ghost') spectate(); else if (P.hiding) exitHide(); else startUse(); });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) $('act').addEventListener(ev, () => { holding = false; });
  $('mp').addEventListener('pointerdown', (e) => { e.stopPropagation(); cycleMap(); });
  // 左クリック：懐中電灯のオン／オフ（調べるのは E）
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('mousedown', (e) => { if (e.button === 2 && playing && document.pointerLockElement === canvas) useTool(); });
  $('tl').addEventListener('pointerdown', (e) => { e.stopPropagation(); useTool(); });
  $('gv').addEventListener('pointerdown', (e) => { e.stopPropagation(); giveBattery(); });
  canvas.addEventListener('click', () => {
    if (P.life === 'down' && $('retry').style.display !== 'none') { life.respawn(); return; }
    if (playing && document.pointerLockElement === canvas && P.life === 'ghost') { spectate(); return; }
    if (playing && document.pointerLockElement === canvas && P.life === 'ok') { if (KB.options.clickTorch) toggleTorch(); else if (P.hiding) exitHide(); else interact(); } });

  function findFocus() {
    const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw);
    let best = null, bestD = 9;
    for (const it of [...level.interactables, ...items.interactables(), ...boxes.interactables(), ...wonders.interactables(), ...mirror.interactables(), ...knockSpots(), ...nurseSpot(), ...friendTargets()]) {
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
    if (!net && !bots.count()) return [];
    return others.list().filter((s) => s && s.down && !s.hidden).map((s) => ({ x: s.x, z: s.z, r: 1.6, player: s.id, label: () => '助け起こす（長押し）', act: () => ({}) }));
  }
    let holding = false, holdT = 0, holdOf = null;
  function updateHold(dt) {
    const f0 = (P.life === 'ok' && !P.hiding && playing) ? focus : null;
    const f = f0 && (f0.player || f0.hold) ? f0 : null;
    const need = f ? (f.player ? TUNE.reviveSec * (1 - EFFECT.reviveCut * power('medic')) : f.hold) : 1, id = f ? (f.player || f.key || f.hid) : null;
    if (holding && f) {
      if (holdOf !== id) { holdOf = id; holdT = 0; }
      holdT += dt;
      if (holdT >= need) { holding = false; holdT = 0; holdOf = null; if (f.player) reviveFriend(f.player); else doAct(f); }
    } else { holdT = 0; holdOf = null; if (!f) holding = false; }
    const on = holdT > 0;
    $('hold').style.display = on ? 'block' : 'none';
    if (on) { $('holdbar').style.width = Math.min(100, holdT / need * 100) + '%'; $('holdtxt').textContent = f.player ? '助け起こしている……' : f.holdLabel; }
  }
  function reviveFriend(id) {
    if (authority) bump(world, P.id, 'revives');
    if (bots.has(id)) bots.revive(id); else if (isHost) net.send(id, { t: 'revive', by: P.id }); else net.send({ t: 'revive', target: id });
    SND.rise(); toast('仲間を助け起こした', 1.6);
  }


  // ---- 電池をわたす（マルチ）----
  function sendTo(id, msg) {
    if (isHost && msg.t === 'giveres' && msg.ok) bump(world, id, 'gives');
    if (id === P.id) { routeGive(msg); return; }
    if (isHost) net.send(id, msg); else net.send({ t: 'fwd', to: id, m: msg });
  }
  const nameOf = (id) => cleanName(netPlayers.find((p) => p.id === id)?.name) || PLAYER_NAMES[id] || '仲間';
  function routeGive(m) {
    if (m.t === 'give') {
      if (P.inv.length >= P.invMax) { sendTo(m.from, { t: 'giveres', ok: false, item: m.item, from: P.id }); toast('持ち物がいっぱいで、受け取れなかった', 2); return; }
      P.inv.push(m.item); drawInv(); SND.pickup(); toast(`${nameOf(m.from)}から「${m.item.name}」をもらった`, 2.4);
      sendTo(m.from, { t: 'giveres', ok: true, from: P.id });
    } else if (m.t === 'mheal') { life.heal(1); drawHp(); SND.heal(); toast('仲間が手当てしてくれた', 2); }
    else if (m.t === 'giveres') {
      if (m.ok) toast('わたした', 1.4); else { P.inv.push(m.item); drawInv(); toast('相手の持ち物がいっぱいで、わたせなかった', 2.2); }
    }
  }
  function giveBattery() {
    if (!net) { toast('仲間がいないので、わたせない', 1.4); return; }
    if (!playing || P.life !== 'ok' || P.hiding) return;
    const f = others.list().filter((q) => q && !q.bot && !q.hidden && Math.hypot(q.x - P.x, q.z - P.z) < 2.4).sort((a, b) => Math.hypot(a.x - P.x, a.z - P.z) - Math.hypot(b.x - P.x, b.z - P.z))[0];
    if (!f) { toast('近くに、わたせる仲間がいない', 1.6); return; }
    const i = P.inv.findIndex((it) => it.type === 'battery');
    if (i < 0) { toast('わたせる電池がない', 1.4); return; }
    const item = P.inv.splice(i, 1)[0]; drawInv();
    sendTo(f.id, { t: 'give', item, from: P.id });
    toast(`${nameOf(f.id)}に電池をわたした`, 1.6);
  }
  // ---- 箱でもらった道具 ----
  const toolHud = () => {
    const el = $('tool'), b = P.box;
    el.style.display = b ? 'block' : 'none';
    if (!b) return;
    const T = TOOLS[b.type];
    const st = b.type === 'diary' ? (b.active ? '発動中' : '未使用') : b.type === 'rosary' ? (b.cd > 0 ? `回復まで${Math.ceil(b.cd)}秒` : '守っている') : `残り${b.uses}`;
    const txt = `${T.icon} ${T.name} <b>${st}${b.cd > 0 && b.type !== 'rosary' ? '…' : ''}</b>`;
    if (el.dataset.t !== txt) { el.innerHTML = txt; el.dataset.t = txt; }
    el.classList.toggle('cool', b.cd > 0);
  };
  function guardHit(boss) {   // 銀のロザリオ：攻撃を1回防ぐ（固有敵には1回だけ）
    const b = P.box;
    if (!b || b.type !== 'rosary' || b.cd > 0 || (boss && b.bossUsed)) return false;
    b.cd = TUNE.rosaryCool; if (boss) b.bossUsed = true;
    SND.guard(); toast('銀のロザリオが、攻撃を払った', 2.4); return true;
  }
  const aimState = () => { camera.getWorldDirection(fwdV); return { x: P.x, z: P.z, fx: fwdV.x, fy: fwdV.y, fz: fwdV.z }; };
  function useTool() {
    if (!playing || P.life !== 'ok' || won) return;
    const b = P.box;
    if (!b) { toast('道具を持っていない（古い木箱をさがそう）', 1.8); return; }
    if (P.hiding) { toast('ロッカーの中では使えない', 1.4); return; }
    if (b.type === 'rosary') { toast('ロザリオは、持っているだけで守ってくれる', 2); return; }
    if (b.cd > 0) return;
    const req = { aim: aimState() };
    if (b.type === 'medkit') {
      const near = others.list().filter((f) => f && !f.ghost && Math.hypot(f.x - P.x, f.z - P.z) < 2.2).sort((a, c) => (c.down ? 1 : 0) - (a.down ? 1 : 0));
      const f = near.find((q) => q.down) || near.find((q) => q.hp < P.hpMax);
      if (f) { req.friend = f.id; req.friendDown = !!f.down; } else if (P.hp < P.hpMax) req.self = true;
      else { toast('いまは使わなくてよさそうだ', 1.5); return; }
    } else if (b.type === 'ward') {
      let dd = null, bestD = 2.6;
      for (const d of level.doors) { const dist = Math.hypot(d.x + 0.5 - P.x, d.y + 0.5 - P.z); if (dist < bestD) { bestD = dist; dd = d; } }
      let room = null;
      if (dd) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const r = level.roomAt(dd.x + 0.5 + dx, dd.y + 0.5 + dy); if (r && r.type !== 'stairs' && !(map.safeRooms || []).includes(r.id)) { room = { x: r.x, y: r.y, w: r.w, h: r.h, id: r.id }; break; } }
      if (!room) { toast('扉の前で使う（その部屋に怪異が入れなくなる）', 2); return; }
      req.room = room;
    } else if (b.type === 'diary' && b.active) { toast('日記の封は、もう解けている……', 1.8); return; }
    b.cd = 0.4;
    if (isGuest) { net.send({ t: 'tool', box: { ...b }, req }); return; }
    const out = resolveTool(P.id, { ...b }, req);
    dispatchTarget(P.id, out); applyToolRes(out);
  }
  // 親（ひとり用は自分）が、道具の効き目を世界におこなう
  function resolveTool(uid, box, req) {
    const a = req.aim, out = { ok: true, box };
    const use = () => { box.uses--; if (box.uses <= 0) out.box = null; };
    switch (box.type) {
      case 'salt': {
        const n = kage.banishCone(a, TUNE.saltRange, TUNE.saltCos); if (n) bump(world, uid, 'kills', n); box.cd = TUNE.saltCool; out.sound = 'salt';
        if (n > 0) { use(); out.msg = `塩で影法師を払った${out.box ? `（残り${box.uses}）` : '（塩がなくなった）'}`; } else out.msg = '塩をまいた……何もいない';
        break;
      }
      case 'katana': {
        out.sound = 'slash'; out.box = null;
        const n = kage.banishCone(a, TUNE.katanaRange, 0.3); if (n) bump(world, uid, 'kills', n);
        const h = world.hanako;
        let stunned = false;
        if (h?.form === 'roam') { const dx = h.x - a.x, dz = h.z - a.z, d = Math.hypot(dx, dz); if (d < TUNE.katanaRange + 0.5 && (dx * a.fx + dz * a.fz) / (d || 1) > 0.2) { hanako.stun(TUNE.stunSec); stunned = true; } }
        const cut = wonders.slash(a, TUNE.katanaRange) || mirror.slash(a, TUNE.katanaRange);
        out.msg = cut ? `妖刀が、${cut}を斬った。しばらくは出てこない` : stunned ? '妖刀が花子さんをひるませた！　逃げろ！' : n ? `妖刀で${n}体を斬った` : '妖刀を振った……（なにもいない）';
        break;
      }
      case 'medkit': {
        out.sound = 'heal';
        if (req.friend) { if (req.friendDown) out.reviveId = req.friend; else out.healId = req.friend; out.msg = '医療箱で仲間を助けた'; }
        else { out.healId = uid; out.msg = 'ハートが全回復した'; }
        use(); break;
      }
      case 'diary': {
        if (world.flags.curse) { out.msg = '日記の封は、もう解けている'; break; }
        hanako.release(); box.active = true; box.uses = 0; out.curse = true; out.sound = 'curse';
        out.msg = '日記が開いた……強い呪いで影は寄ってこないが、「何か」が目を覚ました'; break;
      }
      case 'ward': {
        const r = req.room;
        world.wards = world.wards.filter((w) => w.until > world.time);
        world.wards.push({ x: r.x, y: r.y, w: r.w, h: r.h, until: world.time + TUNE.wardSec });
        kage.expel(r); out.sound = 'ward'; out.msg = '結界を張った。5分間、怪異は入れない'; out.box = null; break;
      }
    }
    return out;
  }
  function dispatchTarget(uid, out) {   // 親が、ほかの人への効き目を届ける
    for (const [k, t] of [['reviveId', 'revive'], ['healId', 'heal']]) {
      const to = out[k]; if (!to || to === uid) continue;
      if (t === 'revive') bump(world, uid, 'revives');
      if (bots.has(to)) { if (t === 'revive') bots.revive(to); else bots.heal(to); }
      else if (to === P.id) { if (t === 'revive') life.revive(uid); else { life.heal(life.MAX); drawHp(); } }
      else net?.send(to, t === 'revive' ? { t: 'revive', by: uid } : { t: 'heal' });
    }
  }
  function applyToolRes(out) {   // 使った本人の画面
    if (out.box !== undefined) P.box = out.box;
    if (out.healId === P.id) { life.heal(life.MAX); drawHp(); }
    if (out.curse) P.curse = true;
    if (out.sound) SND[out.sound]?.();
    hands.swing();
    if (out.msg) toast(out.msg, 2.6);
    toolHud();
  }
  function hostAct(id, m) {   // 親：子から届いた「調べる」を、親の世界でおこなう
    const it = [...level.interactables, ...items.interactables(), ...boxes.interactables(), ...wonders.interactables(), ...mirror.interactables()].find((x) => x.key === m.key);
    if (!it) return;
    const p = { id, inv: Array.isArray(m.inv) ? m.inv.slice(0, 4) : [], invMax: 4, box: m.box || null };
    const res = it.act(p) || {};
    if (res.noise) kage.noise(res.noise.x, res.noise.z, res.noise.r);
    if (res.broadcast) startBroadcast(res.broadcast);
    const out = { sound: res.sound, msg: res.msg, escape: res.escape };
    if (res.hide) { res.hide.state.occupant = id; out.hideKey = res.hide.state.id; }
    net.send(id, { t: 'actres', res: out, inv: p.inv, box: p.box });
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
      else if (m.t === 'stat') { if (['heals'].includes(m.k)) bump(world, id, m.k); }
      else if (m.t === 'fwd') { if (m.m.t === 'giveres' && m.m.ok) bump(world, m.to, 'gives'); if (m.to === P.id) routeGive(m.m); else net.send(m.to, m.m); }
      else if (m.t === 'tool') { if (m.box && TOOLS[m.box.type] && m.req) { const out = resolveTool(id, m.box, m.req); dispatchTarget(id, out); net.send(id, { t: 'toolres', res: out }); } }
      else if (m.t === 'bye') { heard.delete(id); net.conns.get(id)?.close(); if (net.conns.delete(id)) net.emit('leave', id); }
      else if (m.t === 'knock') hostKnock(m.r, m.mode);
      else if (m.t === 'vote') { if (world.vote) world.vote.votes[id] = String(m.to); }
      else if (m.t === 'quit') { if (world.traitor?.id === id) world.traitor.quit = true; }
      else if (m.t === 'drop') items.drop(m.ids, m.x, m.z);
      else if (m.t === 'unhide') { const h = world.hides.find((x) => x.id === m.id); if (h && h.occupant === id) h.occupant = null; }
      else if (m.t === 'revive') { bump(world, id, 'revives'); if (bots.has(m.target)) bots.revive(m.target); else if (m.target === P.id) life.revive(id); else net.send(m.target, { t: 'revive', by: id }); }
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
      } else if (m.t === 'actres') { P.inv = m.inv; P.box = m.box || null; showResult(m.res); toolHud(); }
      else if (m.t === 'toolres') applyToolRes(m.res);
      else if (m.t === 'give' || m.t === 'giveres' || m.t === 'mheal') routeGive(m);
      else if (m.t === 'heal') { life.heal(life.MAX); drawHp(); SND.heal(); toast('仲間の医療箱で、ハートが回復した', 2); }
      else if (m.t === 'ev') onEvent(m.ev);
      else if (m.t === 'revive') life.revive(m.by);
      else if (m.t === 'wipe') wiped();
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
      netPlayers = [myState(), ...remote.values(), ...bots.list()];
      if (worldT <= 0) { worldT = 1 / 10; net.broadcast({ t: 'world', w: snapshotWorld(world), players: netPlayers }); }
    }
  }

  // ---- ループ ----
  const timer = new THREE.Timer();
  let fps = 60, heartT = 0;
  function frame() {
    timer.update(); const dt = Math.min(timer.getDelta(), 0.05), t = timer.getElapsed();
    const ev = player.update(dt, playing && !knock.isOpen());
    // 徘徊する花子さんに捕まった・出してもらった（世界の状態に合わせて、自分を動かす）
    const caught = trapped().includes(P.id);
    if (caught && !P.trapped) {
      P.trapped = true; knock.close(); if (P.hiding) exitHide();
      Object.assign(P, { x: lurker.stall.x, z: lurker.stall.z, yaw: Math.PI / 2, pitch: 0 }); hurt();
      toast('トイレに閉じ込められた！　仲間に手前の扉をノックしてもらおう', 6);
    } else if (!caught && P.trapped) {
      P.trapped = false; Object.assign(P, { x: lurker.door.x, z: lurker.door.z, yaw: Math.PI / 2 }); toast('扉が開いた', 2);
    }
    const spot = knockMode === 'rescue' ? lurker.door : stall;
    if (knock.isOpen() && (!playing || P.life !== 'ok' || !(knockMode === 'rescue' ? trapped().length : world.flags.curse) || Math.hypot(P.x - spot.x, P.z - spot.z) > 2.6)) knock.close();
    if (P.life === 'ghost') { P.x = Math.max(1, Math.min(level.W - 1, P.x)); P.z = Math.max(1, Math.min(level.H - 1, P.z)); }
    if (ev === 'step' && P.life !== 'ghost') SND.step(P.running);
    level.update(dt, t, camera);
    // 世界を動かす（マルチでは親だけ）→ 見た目を合わせる（全員）
    if (!isGuest) world.time += dt;
    if (!isGuest && !world.flags.cleared && (!F.monsters || playing || dev.isOpen() || isHost)) {
      const pl = playersForWorld();
      kage.simulate(dt, pl, F.monsters).forEach(onEvent);
      if (playing || isHost) hanako.simulate(dt, pl, F.monsters).forEach(onEvent);
      if (playing || isHost) wonders.simulate(dt, pl, F.monsters).forEach(onEvent);
      if (playing || isHost) mirror.simulate(dt, pl, F.monsters && (world.seven || []).includes('mirror')).forEach(onEvent);
      // 徘徊する花子さんは、人が2人以上のマルチだけ（呪いの日記が起きている間は出ない）
      if (net) lurker.simulate(dt, pl.filter((p) => !p.bot && !bots.has(p.id)), F.monsters && net.conns.size > 0 && !world.flags.curse).forEach(onEvent);
    }
    if (P.box && P.box.cd > 0) P.box.cd = Math.max(0, P.box.cd - dt);
    if (!isGuest && (playing || isHost)) {
      const ev2 = [];
      bots.update(dt, [myState(), ...remote.values()], ev2);
      ev2.forEach(onEvent);
      if (bots.count()) life.opt.rule = 'team';   // 仲間がいるときは、倒れたら助けを待つ
    }
    if (authority && !world.results) missionTick([myState(), ...remote.values()]);
    roleHud(dt);
    betrayHud();
    voteHud();
    if (isHost) wipeCheck(dt);
    if (net) netTick(dt); else netPlayers = [myState(), ...bots.list()];
    const fake = mirror.fakePlayer(netPlayers);
    others.update(fake ? [...netPlayers, fake] : netPlayers, P.id, camera, dt);
    mirror.sync(P, toast, (world.seven || []).includes('mirror'));
    if (world.flags.cleared && world.results && !won) win();   // だれかが玄関を開けたら、全員で脱出
    kage.sync(camera, dt);
    hanako.sync(camera, t);
    level.useHanako(world.hanakoRoom);   // 参加した人は、親から届いた場所に合わせる
    lurker.sync(camera, t);
    if (playing && !world.flags.cleared && wonders.gaze(dt, P)?.first) toast('肖像画と目が合った！　視線が引っぱられる……物かげへ！', 3);
    wonders.sync(camera, t, dt, P, toast);
    boxes.sync(camera, t, dt, F.showItems);
    toolHud();
    hands.update(dt, t, { show: playing && P.life === 'ok' && !P.hiding, torchLit: torchOn && torch.intensity > 3, low: P.battery < 20, moving: P.moving, running: P.running, tool: P.box?.type });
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
    tutorial.update(dt, playing);
    if (shake > 0) { shake -= dt; camera.position.x += (Math.random() - 0.5) * shake * 0.15 * prefs.shake; camera.position.y += (Math.random() - 0.5) * shake * 0.1 * prefs.shake; }

    // 懐中電灯はときどき弱くなる
    torchFlick -= dt;
    let k = 1;
    if (torchFlick < 0) torchFlick = 6 + Math.random() * 14;
    else if (torchFlick < 0.35 && !F.noFlicker) k = Math.random() < 0.5 ? 0.15 : 0.7;
    if (torchOn && playing && !F.infBattery) {
      P.battery -= dt * 100 / 240 * (1 - EFFECT.drainCut * power('light'));   // 満タンで約4分
      if (P.battery <= 0) { P.battery = 0; if (!useBattery()) { torchOn = false; toast('懐中電灯の電池が切れた……', 2.5); SND.click(); } }
    }
    if (P.battery < 20 && torchOn) { k *= 0.45 + P.battery / 40; if (Math.random() < 0.02) k *= 0.2; }   // 電池が少ないと暗く、ちらつく
    torch.intensity = torchOn ? 14 * k : 0;
    glow.intensity = torchOn ? 0.25 * k : 0;
    const eOn = !torchOn && P.battery <= 0 && !P.hiding && P.life === 'ok';
    if (eOn && !emergencyOn && playing) toast('非常灯が、足元をぼんやり照らしている……', 3);
    emergencyOn = eOn;
    emergency.intensity += ((P.life === 'ghost' ? F.emergencyI * 2 : eOn ? F.emergencyI : 0) - emergency.intensity) * Math.min(1, dt * 4);
    $('batbar').style.width = P.battery + '%';
    $('bat').classList.toggle('low', P.battery < 20);

    if (playing) {
      life.update(dt);
      focus = (P.hiding || P.life !== 'ok') ? null : findFocus();
      const lb = focus ? focus.label(P) : '';
      $('prompt').textContent = focus ? (player.touch ? lb : `${KB.first('use')}${focus.player ? ' 長押し：助け起こす' : '：' + lb}`) : '';
      $('act').classList.toggle('on', !!focus);
      if (P.life === 'ghost') { $('act').textContent = '次の仲間'; $('act').classList.add('on'); }
      if (focus) $('act').textContent = focus.player ? '助ける' : lb.startsWith('拾う') ? '拾う' : lb.startsWith('ロッカー') ? '隠れる' : lb.length > 4 ? '調べる' : lb;
      if (P.hiding) { $('act').textContent = '出る'; $('act').classList.add('on'); $('prompt').textContent = player.touch ? '' : `${KB.first('use')} / ${KB.first('exit')}：出る`; }
      const see = EFFECT.watchRange * power('watch');
      const room = mini.draw(P, { foes: see ? world.enemies.filter((e) => !e.dying && Math.hypot(e.x - P.x, e.z - P.z) < see) : [], hides: F.showHides || see > 0, friends: others.list().filter((f) => f && !f.ghost).map((f) => ({ x: f.x, z: f.z, fx: f.fx, fz: f.fz, down: f.down, color: PLAYER_COLORS[f.id] || '#888' })) });
      const name = room ? room.name : level.floors[level.floorOf(P.z)].label + ' 廊下';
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
  window.__game = { wonders, hits: (x, z) => player.hits(x, z), knock, bots, boxes, hanako, useTool, resolveTool, TOOLS, torchOn: () => torchOn, P, others, net, reviveFriend, life, exitHide, kage, items, world, interact: () => interact(), drawInv, level, renderer, scene, camera, setPlaying: (v) => { playing = v; document.body.classList.toggle('title', !v); } };
}

const hot = window.claude?.hot;
if (hot?.ready) hot.ready((d) => boot(d)); else boot(hot?.data ?? {});
