// マップのデータ（data/*.json）から、建物・家具・扉・小物を組み立てる。
// マップを差し替えたいときは JSON を差し替えるだけでよい（このファイルは「どう建てるか」だけを持つ）。
import * as THREE from '../vendor/three.module.js';
import * as T from './tex.js';
import { SPRITES, spriteCanvas } from './sprites.js';
import { TUNE } from './tools.js';
import { bump, RULE } from './missions.js';

const SOLID = new Set(['#', 'W', 'E', 'S', 's']);
const DOOR = new Set(['D', 'L']);

export function buildLevel(scene, map, world) {
  const rows = map.rows, H = rows.length, W = rows[0].length;
  const WH = map.wallHeight || 3;
  const at = (x, y) => (y < 0 || y >= H || x < 0 || x >= W) ? '#' : rows[y][x];

  // 階：どの z がどの階か（data を1枚にまとめるのは floors.js）
  const floors = map.floors;
  const floorOf = (z) => { let f = 0; floors.forEach((o, i) => { if (z >= o.y0 - 1) f = i; }); return f; };

  // どのマスがどの部屋か
  const roomGrid = new Int16Array(W * H).fill(-1);
  map.rooms.forEach((r, i) => {
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) roomGrid[y * W + x] = i;
  });
  const roomAt = (x, z) => {
    const cx = Math.floor(x), cy = Math.floor(z);
    if (cx < 0 || cy < 0 || cx >= W || cy >= H) return null;
    const i = roomGrid[cy * W + cx];
    return i >= 0 ? map.rooms[i] : null;
  };

  // ---------- 材質 ----------
  const lam = (o) => new THREE.MeshLambertMaterial(o);
  const M = {
    wall: [0, 1, 2, 3].map(s => lam({ map: T.toTex(T.wallCanvas(20 + s)) })),
    win: lam({ map: T.toTex(T.windowCanvas()), emissive: 0xffffff, emissiveMap: T.toTex(T.windowGlow()), emissiveIntensity: 0.9 }),
    lintel: lam({ color: 0x8f8a79 }),
    corridor: lam({ map: T.toTex(T.corridorFloor()) }),
    wood: lam({ map: T.toTex(T.woodFloor()) }),
    tile: lam({ map: T.toTex(T.tileFloor()) }),
    concrete: lam({ map: T.toTex(T.concreteFloor()) }),
    ceiling: lam({ map: T.toTex(T.ceilingCanvas(), W, H) }),
    door: lam({ map: T.toTex(T.doorCanvas()) }),
    glassDoor: lam({ map: T.toTex(T.doorCanvas(true)), emissive: 0x0a1428, emissiveIntensity: 1 }),
    deskTop: lam({ map: T.toTex(T.deskTop()) }),
    metal: lam({ color: 0x5a5d60 }),
    darkMetal: lam({ color: 0x2e3032 }),
    cabinet: lam({ color: 0x7e8a84 }),
    brown: lam({ color: 0x5a3d24 }),
    darkWood: lam({ color: 0x3e2a1a }),
    white: lam({ color: 0xcfcabb }),
    curtain: lam({ color: 0x9fb8a8, transparent: true, opacity: 0.85, side: THREE.DoubleSide }),
    black: lam({ color: 0x1c1c1e }),
    sofa: lam({ color: 0x4a1f1f }),
    cardboard: lam({ color: 0x8a6c44 }),
    partition: lam({ color: 0x8a9aa6 }),
    mirror: lam({ color: 0x8794a0, emissive: 0x151a20 }),
    books: [1, 2, 3].map((s) => lam({ map: T.toTex(T.booksCanvas(s)) })),
    plaster: lam({ color: 0xd9d6cc }),
    onAir: lam({ color: 0x5a1010, emissive: 0xff2010, emissiveIntensity: 0 }),
    red: lam({ color: 0x8a1c1c }),
    step: lam({ color: 0x6d6a62 }),
    lamp: lam({ color: 0xd8d8d0, emissive: 0xffffff, emissiveIntensity: 0 }),
    lampOn: lam({ color: 0xd8d8d0, emissive: 0xe8f0ff, emissiveIntensity: 0 }),
    exit: new THREE.MeshBasicMaterial({ map: T.toTex(T.exitSignCanvas()) }),
  };

  // ---------- 箱はまとめて描く（同じ材質の箱を1つの InstancedMesh に） ----------
  const unit = new THREE.BoxGeometry(1, 1, 1);
  const batches = new Map();
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  function box(mat, x, y, z, sx, sy, sz, ry = 0) {
    e.set(0, ry, 0); q.setFromEuler(e);
    m4.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx, sy, sz));
    if (!batches.has(mat)) batches.set(mat, []);
    batches.get(mat).push(m4.clone());
  }
  const noItem = [];   // 鍵・電池・箱を置かない場所（中に入れない個室など）
  const statues = [];   // 図工室の石こう像の頭
  const landmarks = { cover: [], hanakoSpots: {}, hanako: { x: 57, z: 19.6 } };   // 目印の場所（花子さんの個室など）
  const aabbs = [];   // 家具の当たり判定（床から見た四角）
  function solid(x0, z0, x1, z1) { aabbs.push({ x0: Math.min(x0, x1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), z1: Math.max(z0, z1) }); }

  // ---------- 壁 ----------
  const wallGeo = new THREE.BoxGeometry(1, WH, 1);
  const wallLists = { wall: [[], [], [], []], win: [] };
  const open = (c) => c !== '#' && c !== 'W';
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const c = at(x, y);
    if (c !== '#' && c !== 'W') continue;
    let near = false;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (open(at(x + dx, y + dy))) near = true;
    if (!near) continue;
    if (c === 'W') wallLists.win.push([x, y]); else wallLists.wall[(x * 7 + y * 13) % 4].push([x, y]);
  }
  const placeWalls = (list, mat) => {
    if (!list.length) return;
    const im = new THREE.InstancedMesh(wallGeo, mat, list.length);
    list.forEach(([x, y], i) => { m4.makeTranslation(x + 0.5, WH / 2, y + 0.5); im.setMatrixAt(i, m4); });
    scene.add(im);
  };
  wallLists.wall.forEach((l, i) => placeWalls(l, M.wall[i]));
  placeWalls(wallLists.win, M.win);

  // ---------- 床と天井 ----------
  const floorLists = new Map();
  const floorMat = (x, y) => {
    const r = roomAt(x + 0.5, y + 0.5);
    if (!r || r.type === 'stairs') return M.corridor;
    return { toilet: M.tile, entrance: M.concrete, science: M.tile, cooking: M.tile, lunch: M.tile, broadcast: M.corridor, storage: M.concrete }[r.type] || M.wood;
  };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const c = at(x, y);
    if (c === '#' || c === 'W' || c === 's') continue;   // s：下り階段は床がぬけている
    const mat = c === 'E' ? M.concrete : floorMat(x, y);
    if (!floorLists.has(mat)) floorLists.set(mat, []);
    floorLists.get(mat).push([x, y]);
  }
  const plane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  for (const [mat, list] of floorLists) {
    const im = new THREE.InstancedMesh(plane, mat, list.length);
    list.forEach(([x, y], i) => { m4.makeTranslation(x + 0.5, 0, y + 0.5); im.setMatrixAt(i, m4); });
    scene.add(im);
  }
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, H).rotateX(Math.PI / 2), M.ceiling);
  ceil.position.set(W / 2, WH, H / 2);
  scene.add(ceil);

  // ---------- 扉 ----------
  const doors = world.doors, doorViews = [];
  const doorGeo = new THREE.BoxGeometry(1, 2.1, 0.06);
  const interactables = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const c = at(x, y);
    if (!DOOR.has(c) && c !== 'E') continue;
    const horiz = SOLID.has(at(x - 1, y)) || at(x - 1, y) === 'W' || DOOR.has(at(x - 1, y)) || at(x - 1, y) === 'E';
    const glass = c === 'E';
    const hgt = glass ? 2.5 : 2.1;
    box(M.lintel, x + 0.5, hgt + (WH - hgt) / 2, y + 0.5, horiz ? 1 : 1, WH - hgt, horiz ? 1 : 1);
    const mesh = new THREE.Mesh(glass ? new THREE.BoxGeometry(1, 2.5, 0.08) : doorGeo, glass ? M.glassDoor : M.door);
    mesh.position.set(x + 0.5, hgt / 2, y + 0.5);
    if (!horiz) mesh.rotation.y = Math.PI / 2;
    scene.add(mesh);
    // 扉の状態は world に（全員で共有）、見た目は doorViews に分ける
    const lock = (map.locks || []).find((l) => l.x === x && l.y === y);
    const key = glass ? map.exit?.key : lock?.key;
    const keyName = glass ? map.exit?.name : lock?.name;
    const d = { id: 'door' + x + '_' + y, x, y, locked: c === 'L' || glass, glass, key: key || null, open: 0, target: 0 };
    world.doors.push(d);
    doorViews.push({ d, mesh, horiz });
    interactables.push({
      x: x + 0.5, z: y + 0.5, door: d, key: d.id,
      label: (p) => {
        if (!d.locked) return d.target ? '閉める' : '開ける';
        if (d.key && p.inv.some((it) => it.key === d.key)) return d.glass ? '玄関の鍵で開ける' : '鍵で開ける';
        return d.glass ? '玄関のガラス戸' : '扉';
      },
      // p はこの扉をさわったプレイヤー（持ち物を見る）。返す値：{ sound, msg }
      act: (p) => {
        if (d.locked) {
          if (d.key && p.inv.some((it) => it.key === d.key)) {
            if (d.glass) {   // 玄関：全部のガラス戸を開けて、脱出
              for (const g of world.doors) if (g.glass) { g.locked = false; g.target = 1; }
              const bt = world.traitor;
              if (bt && !bt.quit && bt.kind === 'first' && p.id === bt.id && !world.flags.early) {   // 裏切り：先に脱出
                world.flags.early = { by: p.id, until: world.time + RULE.earlySec, out: { [p.id]: 1 } };
                return { sound: 'unlock' };
              }
              if (world.flags.early) return { sound: 'door-open' };
              world.flags.cleared = true;
              return { sound: 'unlock', escape: true };
            }
            d.locked = false; d.target = 1;
            return { sound: 'unlock', msg: keyName + 'で開けた' };
          }
          if (d.glass) return { sound: 'locked', msg: '鍵がかかっていて開かない。玄関の鍵があれば……' };
          return { sound: 'locked', msg: keyName ? `鍵がかかっている。（${keyName}が要る）` : '鍵がかかっている' };
        }
        d.target = d.target ? 0 : 1;
        return { sound: d.target ? 'door-open' : 'door-close' };
      },
    });
  }
  const doorAt = new Map(doors.map(d => [d.y * W + d.x, d]));

  // ---------- 階段（対になる階段 link の前へ移る） ----------
  const stairs = (map.stairs || []).map((s) => ({ ...s, foot: { x: Math.floor(s.x + s.w / 2), y: s.y + s.h } }));
  for (const s of stairs) {
    s.to = { label: s.to, foot: stairs.find((o) => o.id === s.link).foot };
    const cx = s.x + s.w / 2, cz = s.y + s.h / 2, up = s.dir !== 'down';
    for (let k = 0; k < s.h; k++) {          // 北に行くほど、上りは高く、下りは深く
      const zRow = s.y + s.h - 1 - k, d = 1.6 * (k + 1) / s.h;
      if (up) box(M.step, cx, d / 2, zRow + 0.5, s.w, d, 1);
      else box(M.step, cx, -d - 0.5, zRow + 0.5, s.w, 1, 1);
    }
    if (up) {
      box(M.darkMetal, cx, 2.3, s.y + 0.05, s.w, 1.4, 0.1);                       // 踊り場の先は暗い壁
      box(M.metal, s.x - 0.05, 1.3, cz, 0.05, 0.05, s.h);                         // 手すり
    } else {
      for (const x of [s.x - 0.03, s.x + s.w + 0.03]) {                            // 穴のまわりの壁と手すり
        box(M.concrete, x, -1.05, cz, 0.06, 2.1, s.h);
        box(M.metal, x, 1.0, cz, 0.05, 0.05, s.h);
        for (let k = 0; k <= 3; k++) box(M.metal, x, 0.5, s.y + s.h * k / 3, 0.04, 1.0, 0.04);
      }
      box(M.black, cx, -1.05, s.y + 0.03, s.w, 2.1, 0.06);
      box(M.metal, cx, 1.0, s.y, s.w, 0.05, 0.05);
    }
    const o = s.to.foot;
    interactables.push({
      x: cx, z: s.y + s.h - 0.3, r: 2.1,       // key を付けない：移るのは自分だけなので、親に頼まなくてよい
      label: () => `${s.to.label}へ${up ? '上がる' : '下りる'}`,
      act: () => ({ warp: { x: o.x + 0.5, z: o.y + 1.1, yaw: Math.PI }, sound: 'stairs' }),
    });
  }

  // ---------- 家具 ----------
  const R = T.rng(42);
  const boards = [];
  for (const r of map.rooms) furnish(r);

  function desk(x, z, ry, knocked) {
    if (knocked) {   // 倒れた机
      box(M.deskTop, x, 0.32, z, 0.45, 0.04, 0.65, ry + 0.3);
      box(M.metal, x + 0.2, 0.15, z, 0.04, 0.3, 0.6, ry + 0.3);
      solid(x - 0.4, z - 0.4, x + 0.4, z + 0.4);
      return;
    }
    box(M.deskTop, x, 0.7, z, 0.45, 0.03, 0.65, ry);
    box(M.metal, x, 0.62, z, 0.4, 0.12, 0.6, ry);
    for (const [dx, dz] of [[-0.18, -0.28], [0.18, -0.28], [-0.18, 0.28], [0.18, 0.28]]) box(M.metal, x + dx, 0.33, z + dz, 0.03, 0.66, 0.03);
    // いす（机の東側）
    const cx = x + 0.42;
    box(M.deskTop, cx, 0.42, z, 0.38, 0.03, 0.38);
    box(M.deskTop, cx + 0.19, 0.68, z, 0.03, 0.35, 0.36);
    for (const [dx, dz] of [[-0.16, -0.16], [0.16, -0.16], [-0.16, 0.16], [0.16, 0.16]]) box(M.metal, cx + dx, 0.21, z + dz, 0.025, 0.42, 0.025);
    solid(x - 0.25, z - 0.34, cx + 0.22, z + 0.34);
  }
  function statue(x, y, z, yaw) {
    const head = new THREE.Group();
    const part = (mat, px, py, pz, sx, sy, sz) => { const m = new THREE.Mesh(unit, mat); m.position.set(px, py, pz); m.scale.set(sx, sy, sz); head.add(m); };
    part(M.plaster, 0, 0, 0, 0.24, 0.3, 0.24); part(M.plaster, 0, 0.14, -0.03, 0.28, 0.1, 0.28);   // 顔と髪
    part(M.black, -0.055, 0.03, 0.121, 0.045, 0.018, 0.004); part(M.black, 0.055, 0.03, 0.121, 0.045, 0.018, 0.004);
    part(M.plaster, 0, -0.02, 0.13, 0.04, 0.09, 0.04); part(M.darkMetal, 0, -0.095, 0.121, 0.08, 0.012, 0.004);
    head.position.set(x, y, z); head.rotation.y = yaw; scene.add(head);
    statues.push(head);
  }
  const look = new THREE.Vector3();
  function turnStatues(camera) {
    camera.getWorldDirection(look);
    for (const h of statues) {
      const dx = h.position.x - camera.position.x, dz = h.position.z - camera.position.z, d = Math.hypot(dx, dz);
      if (d > 12 || d < 0.01) continue;
      if ((dx * look.x + dz * look.z) / d < 0.3) h.rotation.y = Math.atan2(-dx, -dz);   // 画面の外にあるときだけ向きを変える
    }
  }
  function board(r, words) {
    const tex = T.toTex(T.boardCanvas(r.x * 3 + 1, words));
    const m = new THREE.Mesh(new THREE.PlaneGeometry(4, 1.25), lam({ map: tex }));
    m.position.set(r.x + 0.02, 1.55, r.y + r.h / 2);
    m.rotation.y = Math.PI / 2;
    scene.add(m);
    box(M.darkWood, r.x + 0.06, 0.88, r.y + r.h / 2, 0.12, 0.04, 4);   // チョーク置き
  }

  function furnish(r) {
    const x0 = r.x, z0 = r.y, x1 = r.x + r.w, z1 = r.y + r.h, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    switch (r.type) {
      case 'classroom': {
        board(r, r.id === '1-3' ? 'かえれない' : (r.id === '1-5' ? 'みんな　どこ' : ''));
        box(M.brown, x0 + 1.3, 0.45, cz, 0.6, 0.9, 1.2);   // 教卓
        solid(x0 + 1.0, cz - 0.6, x0 + 1.6, cz + 0.6);
        for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) {
          const v = R();
          if (v < 0.07) continue;                           // ぬけた席
          desk(x0 + 2.8 + i * 1.2, z0 + 1.0 + j * 1.5, (R() - 0.5) * 0.15, v > 0.93);
        }
        // うしろのロッカー
        box(M.cabinet, x1 - 0.3, 0.55, cz, 0.5, 1.1, r.h - 1.2);
        solid(x1 - 0.55, z0 + 0.6, x1, z1 - 0.6);
        break;
      }
      case 'staff': {
        for (const iz of [z0 + 2.2, z0 + 5.2]) {
          box(M.metal, cx, 0.36, iz, 6, 0.72, 1.4);
          box(M.deskTop, cx, 0.73, iz, 6.05, 0.03, 1.45);
          solid(cx - 3, iz - 0.7, cx + 3, iz + 0.7);
          for (let k = 0; k < 6; k++) { box(M.white, cx - 2.6 + k * 1.0 + R() * 0.2, 0.8, iz - 0.3 + R() * 0.5, 0.25, 0.08 + R() * 0.15, 0.32, R()); }
        }
        box(M.cabinet, x0 + 0.3, 0.9, cz, 0.5, 1.8, r.h - 2);
        solid(x0, z0 + 1, x0 + 0.55, z1 - 1);
        break;
      }
      case 'principal': {
        box(M.darkWood, cx, 0.4, z0 + 1.6, 2.0, 0.8, 0.9);
        solid(cx - 1, z0 + 1.15, cx + 1, z0 + 2.05);
        for (const sx of [cx - 1.5, cx + 1.5]) { box(M.sofa, sx, 0.25, cz + 1.2, 0.8, 0.5, 2.0); box(M.sofa, sx + (sx < cx ? -0.35 : 0.35), 0.55, cz + 1.2, 0.15, 0.5, 2.0); solid(sx - 0.45, cz + 0.2, sx + 0.45, cz + 2.2); }
        box(M.darkWood, cx, 0.22, cz + 1.2, 1.2, 0.44, 1.4); solid(cx - 0.6, cz + 0.5, cx + 0.6, cz + 1.9);
        break;
      }
      case 'entrance': {   // 下足室：靴の入った下駄箱、すのこ、光る案内板
        for (let k = 0; k < 2; k++) {
          const x = k ? x1 - 1.6 : x0 + 1.6;   // 左右の壁ぎわに寄せて、まん中は出口までまっすぐ
          box(M.darkWood, x, 0.95, z0 + 3.5, 0.45, 1.9, 4);
          for (const side of [-1, 1]) for (let row = 0; row < 4; row++) for (let n = 0; n < 7; n++) {
            const z = z0 + 1.8 + n * 0.57, y = 0.3 + row * 0.44;
            box(M.black, x + side * 0.232, y, z, 0.01, 0.34, 0.48);                                    // 靴を入れる穴
            if (R() < 0.6) box([M.white, M.red, M.partition, M.deskTop][Math.floor(R() * 4)], x + side * 0.245, y - 0.11, z, 0.03, 0.1, 0.36);   // 上ばき
          }
          box(M.deskTop, x, 1.93, z0 + 3.5, 0.55, 0.06, 4.1);
          solid(x - 0.25, z0 + 1.5, x + 0.25, z0 + 5.5);
        }
        for (let k = 0; k < 9; k++) box(M.deskTop, cx, 0.035, z1 - 3.6 + k * 0.2, r.w - 1.2, 0.05, 0.13);   // すのこ
        const plate = (text, w, h, x, y, z, ry) => {   // 暗くても読める案内板
          const c = document.createElement('canvas'); c.width = 256; c.height = 64;
          const g = c.getContext('2d'); g.fillStyle = '#0c3a22'; g.fillRect(0, 0, 256, 64); g.strokeStyle = '#7dffb0'; g.lineWidth = 4; g.strokeRect(3, 3, 250, 58);
          g.fillStyle = '#eafff0'; g.font = 'bold 34px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 128, 34, 236);
          const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: T.toTex(c), color: 0xb8c8bc }));
          m.position.set(x, y, z); m.rotation.y = ry; scene.add(m);
        };
        for (const [side, ry] of [[-1, -Math.PI / 2], [1, Math.PI / 2]]) plate('下足室（出口）', 1.2, 0.3, cx + side * 0.012, 2.55, z0 - 2.5, ry);   // 廊下につり下げ
        box(M.darkMetal, cx, 2.85, z0 - 2.5, 0.03, 0.3, 0.03);
        plate('下足室', 1.2, 0.3, x0 + 2.0, 2.55, z0 - 1.02, Math.PI);      // 入口の戸の上（廊下側）
        plate('出口', 1.6, 0.4, cx, 2.6, z1 - 0.02, Math.PI);              // 玄関の戸の上
        box(M.metal, x1 - 0.6, 0.3, z1 - 1.6, 0.4, 0.6, 0.4); solid(x1 - 0.8, z1 - 1.8, x1 - 0.4, z1 - 1.4);  // かさ立て
        for (let k = 0; k < 4; k++) box(k % 2 ? M.red : M.black, x1 - 0.72 + k * 0.09, 0.75, z1 - 1.6, 0.04, 0.9, 0.04);
        break;
      }
      case 'nurse': {
        for (const bz of [z0 + 1.4, z0 + 4.0, z0 + 6.6, z0 + 9.2]) {
          box(M.metal, x1 - 1.1, 0.25, bz, 1.9, 0.5, 0.9);
          box(M.white, x1 - 1.1, 0.55, bz, 1.9, 0.12, 0.88);
          box(M.white, x1 - 1.85, 0.75, bz, 0.35, 0.12, 0.6);
          solid(x1 - 2.1, bz - 0.45, x1, bz + 0.45);
          const cur = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 1.7), M.curtain);
          cur.position.set(x1 - 1.1, 1.15, bz + 0.75);
          scene.add(cur);
        }
        // 薬品棚（西のかべ）：ガラス戸の棚に、色のついたびんが並ぶ。片方の戸は開いたまま
        const glassMat = lam({ color: 0xbfd8e0, transparent: true, opacity: 0.22, depthWrite: false });
        const bottle = [0x7a3c10, 0x2e6a46, 0xd8d8cc, 0x34507a, 0x8a2020].map((color) => lam({ color, emissive: color, emissiveIntensity: 0.08 }));
        const pane = (x, z, w, ry) => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.02, 1.2, w), glassMat); m.position.set(x, 1.3, z); m.rotation.y = ry; scene.add(m); };
        for (const [k, cz2] of [z1 - 3.0, z1 - 1.6].entries()) {
          box(M.white, x0 + 0.05, 0.98, cz2, 0.1, 1.96, 1.3);                          // 背板
          for (const dz of [-0.65, 0.65]) box(M.white, x0 + 0.22, 0.98, cz2 + dz, 0.44, 1.96, 0.05);
          box(M.white, x0 + 0.22, 0.35, cz2, 0.44, 0.7, 1.3);                          // 下の引き戸
          box(M.metal, x0 + 0.45, 0.5, cz2, 0.02, 0.05, 0.3);
          for (const y of [0.72, 1.14, 1.56, 1.96]) box(M.white, x0 + 0.22, y, cz2, 0.44, 0.04, 1.3);
          for (const y of [0.74, 1.16, 1.58]) for (let dz = -0.52; dz <= 0.53; dz += 0.17) {
            if (R() < 0.2) continue;
            const h = 0.14 + R() * 0.16, mat = bottle[Math.floor(R() * bottle.length)];
            box(mat, x0 + 0.27, y + h / 2, cz2 + dz, 0.1, h, 0.1); box(M.white, x0 + 0.325, y + h * 0.45, cz2 + dz, 0.012, h * 0.35, 0.08);   // びんとラベル
            box(M.darkMetal, x0 + 0.27, y + h + 0.02, cz2 + dz, 0.05, 0.04, 0.05);
          }
          pane(x0 + 0.45, cz2 - 0.32, 0.62, 0);
          if (k === 0) pane(x0 + 0.45, cz2 + 0.32, 0.62, 0); else pane(x0 + 0.7, cz2 + 0.66, 0.62, 1.2);
        }
        solid(x0, z1 - 3.68, x0 + 0.5, z1 - 0.92);
        for (let k = 0; k < 7; k++) box(k % 3 ? bottle[k % 5] : M.white, x0 + 0.6 + R() * 0.7, 0.03, z1 - 3.4 + R() * 2.4, 0.2, 0.06, 0.08, R() * 3);   // 落ちたびん
        // 先生の机（書類、びん、いす）
        box(M.metal, x0 + 2, 0.36, z0 + 1.2, 1.2, 0.72, 0.6); box(M.deskTop, x0 + 2, 0.74, z0 + 1.2, 1.3, 0.04, 0.7); solid(x0 + 1.35, z0 + 0.85, x0 + 2.65, z0 + 1.55);
        box(M.white, x0 + 1.8, 0.77, z0 + 1.2, 0.3, 0.02, 0.22, 0.4); box(bottle[0], x0 + 2.4, 0.86, z0 + 1.05, 0.09, 0.2, 0.09); box(bottle[3], x0 + 2.52, 0.84, z0 + 1.15, 0.08, 0.16, 0.08);
        box(M.darkWood, x0 + 2, 0.45, z0 + 2.0, 0.36, 0.07, 0.36); box(M.metal, x0 + 2, 0.22, z0 + 2.0, 0.06, 0.44, 0.06); solid(x0 + 1.8, z0 + 1.8, x0 + 2.2, z0 + 2.2);
        landmarks.nurse = { x: x0 + 2, z: z0 + 1.5 };
        // 点滴スタンド（ベッドのあいだ）
        box(M.metal, x1 - 2.3, 0.9, z0 + 2.7, 0.03, 1.8, 0.03); box(M.metal, x1 - 2.3, 1.78, z0 + 2.7, 0.3, 0.03, 0.03); box(M.metal, x1 - 2.3, 0.03, z0 + 2.7, 0.4, 0.04, 0.4);
        box(bottle[2], x1 - 2.18, 1.6, z0 + 2.7, 0.12, 0.24, 0.07); box(M.metal, x1 - 2.18, 1.2, z0 + 2.7, 0.008, 0.6, 0.008);
        // 身長計と体重計
        box(M.darkWood, x0 + 0.3, 1.05, z0 + 3.0, 0.06, 2.1, 0.1); box(M.darkWood, x0 + 0.5, 0.05, z0 + 3.0, 0.5, 0.1, 0.45); box(M.darkWood, x0 + 0.48, 1.45, z0 + 3.0, 0.3, 0.04, 0.12);
        for (let k = 0; k < 12; k++) box(M.white, x0 + 0.34, 0.8 + k * 0.1, z0 + 3.0, 0.015, 0.012, k % 5 ? 0.04 : 0.08);
        solid(x0, z0 + 2.75, x0 + 0.75, z0 + 3.25);
        box(M.white, x0 + 2.2, 0.06, z1 - 1.1, 0.45, 0.1, 0.55); box(M.metal, x0 + 2.2, 0.5, z1 - 1.34, 0.05, 0.9, 0.05); box(M.white, x0 + 2.2, 0.98, z1 - 1.34, 0.22, 0.22, 0.06);
        solid(x0 + 1.95, z1 - 1.4, x0 + 2.45, z1 - 0.82);
        // 視力検査表（西のかべ）
        const chart = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 1.1), lam({ map: T.toTex(T.eyeChartCanvas()) }));
        chart.position.set(x0 + 0.02, 1.55, z0 + 1.9); chart.rotation.y = Math.PI / 2; scene.add(chart);
        // 外へ出る扉（北のかべ）：板で打ち付けられていて、使えない
        const dx = x0 + 4, wall = z0;
        box(M.darkWood, dx, 1.12, wall + 0.03, 1.5, 2.24, 0.06);                        // 枠
        box(M.brown, dx, 1.07, wall + 0.07, 1.28, 2.12, 0.04);                          // 戸
        box(M.black, dx, 1.6, wall + 0.095, 0.5, 0.5, 0.012);                           // 小窓（外は真っ暗）
        box(M.metal, dx + 0.48, 1.0, wall + 0.11, 0.07, 0.07, 0.05);
        for (const [y, tilt, w] of [[1.72, 0.16, 1.85], [1.25, -0.3, 1.8], [0.72, 0.1, 1.9], [0.35, -0.08, 1.7]]) {
          const plank = new THREE.Mesh(new THREE.BoxGeometry(w, 0.17, 0.05), M.deskTop);
          plank.position.set(dx, y, wall + 0.14); plank.rotation.z = tilt; scene.add(plank);
          for (const s of [-1, 1]) box(M.darkMetal, dx + s * (w / 2 - 0.12) * Math.cos(tilt), y + s * (w / 2 - 0.12) * Math.sin(tilt), wall + 0.175, 0.04, 0.04, 0.02);   // くぎ
        }
        const note = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.23), lam({ map: T.toTex(T.noticeCanvas('使用禁止')) }));
        note.position.set(dx - 0.05, 1.48, wall + 0.18); note.rotation.set(0, 0, 0.07); scene.add(note);
        interactables.push({ x: dx, z: wall + 0.3, r: 1.6, label: () => '外への扉を調べる', act: () => ({ sound: 'locked', msg: '板で打ち付けられている。ここからは出られない' }) });
        // 広いので：北の壁のベッドと衝立、待合の長いす、丸テーブル、車いす、担架、棚
        for (const bx of [x0 + 9, x0 + 11.6]) {
          box(M.metal, bx, 0.25, z0 + 1.05, 0.9, 0.5, 1.9); box(M.white, bx, 0.55, z0 + 1.05, 0.88, 0.12, 1.9); box(M.white, bx, 0.68, z0 + 0.35, 0.6, 0.12, 0.35); solid(bx - 0.45, z0, bx + 0.45, z0 + 2.05);
          box(M.curtain, bx + 1.0, 1.05, z0 + 1.1, 0.03, 1.5, 1.9);
        }
        for (const [sx, sz] of [[x0 + 5.5, z0 + 4.2], [x0 + 10, z0 + 4.4]]) {   // 衝立
          for (let k = 0; k < 3; k++) box(M.curtain, sx + k * 0.62, 0.95, sz + (k % 2) * 0.12, 0.6, 1.5, 0.04);
          for (let k = 0; k <= 3; k++) box(M.metal, sx - 0.31 + k * 0.62, 0.85, sz + 0.06, 0.04, 1.7, 0.04);
          solid(sx - 0.33, sz - 0.05, sx + 1.57, sz + 0.2);
        }
        for (const bx of [x0 + 5, x0 + 11]) { box(M.darkWood, bx, 0.44, z0 + 7, 2.2, 0.08, 0.45); box(M.darkWood, bx, 0.75, z0 + 7.22, 2.2, 0.4, 0.05); for (const d of [-0.95, 0.95]) box(M.metal, bx + d, 0.22, z0 + 7, 0.06, 0.44, 0.4); solid(bx - 1.1, z0 + 6.75, bx + 1.1, z0 + 7.3); }
        box(M.deskTop, x0 + 8, 0.7, z0 + 8.8, 1.3, 0.06, 1.3); box(M.metal, x0 + 8, 0.35, z0 + 8.8, 0.12, 0.7, 0.12); box(M.white, x0 + 7.8, 0.75, z0 + 8.6, 0.35, 0.03, 0.25, 0.5); solid(x0 + 7.35, z0 + 8.15, x0 + 8.65, z0 + 9.45);
        {   // 車いす
          const wx = x0 + 12, wz = z0 + 9.4;
          box(M.black, wx, 0.5, wz, 0.5, 0.08, 0.5); box(M.black, wx, 0.82, wz + 0.25, 0.5, 0.6, 0.06);
          for (const d of [-0.32, 0.32]) { box(M.darkMetal, wx + d, 0.36, wz + 0.08, 0.05, 0.72, 0.72); box(M.metal, wx + d, 0.36, wz + 0.08, 0.07, 0.12, 0.12); }
          solid(wx - 0.4, wz - 0.3, wx + 0.4, wz + 0.45);
        }
        { const tx = x0 + 4.5, tz = z0 + 9.6; box(M.white, tx, 0.62, tz, 1.9, 0.1, 0.65); box(M.red, tx + 0.3, 0.68, tz, 0.5, 0.02, 0.4); for (const d of [-0.85, 0.85]) box(M.metal, tx + d, 0.3, tz, 0.05, 0.6, 0.6); solid(tx - 0.95, tz - 0.33, tx + 0.95, tz + 0.33); }   // 担架
        box(M.white, x0 + 14, 0.8, z0 + 0.3, 1.6, 1.6, 0.5); solid(x0 + 13.2, z0, x0 + 14.8, z0 + 0.55);
        for (let k = 0; k < 8; k++) box([M.red, M.cardboard, M.white][k % 3], x0 + 13.45 + (k % 4) * 0.37, 1.72 + (k > 3 ? 0.22 : 0), z0 + 0.3, 0.3, 0.2, 0.34);
        break;
      }
      case 'science': {   // 理科室：実験台6つと丸いす、標本の棚、戸棚、流し、壁の図
        board(r, '');
        for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
          const x = x0 + 4 + i * 4.6, z = z0 + 2.8 + j * 4;
          box(M.white, x, 0.4, z, 2.2, 0.8, 1.2); box(M.black, x, 0.82, z, 2.3, 0.05, 1.3);
          box(M.metal, x, 0.95, z, 0.05, 0.25, 0.05); box(M.darkMetal, x - 0.6, 0.98, z, 0.12, 0.28, 0.12);   // 蛇口とアルコールランプ台
          box(M.mirror, x + 0.5, 0.98, z - 0.2, 0.1, 0.24, 0.1); box(M.red, x + 0.75, 0.93, z + 0.25, 0.14, 0.16, 0.14);   // フラスコ
          solid(x - 1.15, z - 0.65, x + 1.15, z + 0.65);
          for (const dx of [-0.6, 0.6]) { box(M.darkWood, x + dx, 0.45, z + 1.05, 0.36, 0.06, 0.36); box(M.metal, x + dx, 0.22, z + 1.05, 0.06, 0.44, 0.06); }
        }
        for (const sx of [x0 + 3, x0 + 7.2, x0 + 11.4]) {   // 北のかべの標本の棚
          box(M.darkWood, sx, 0.55, z0 + 0.28, 3, 1.1, 0.5); solid(sx - 1.5, z0, sx + 1.5, z0 + 0.55);
          for (let k = 0; k < 6; k++) { box(M.mirror, sx - 1.2 + k * 0.48, 1.3, z0 + 0.28, 0.26, 0.38, 0.26); box([M.brown, M.cabinet, M.red][k % 3], sx - 1.2 + k * 0.48, 1.25, z0 + 0.3, 0.12, 0.16, 0.12); box(M.darkMetal, sx - 1.2 + k * 0.48, 1.52, z0 + 0.28, 0.28, 0.05, 0.28); }
        }
        box(M.darkWood, x1 - 0.3, 1.0, z0 + 3, 0.5, 2.0, 3.5); solid(x1 - 0.55, z0 + 1.25, x1, z0 + 4.75);
        for (let k = 0; k < 4; k++) box(M.mirror, x1 - 0.57, 1.35, z0 + 1.7 + k * 0.85, 0.03, 0.9, 0.7);
        for (const [pz, m] of [[z0 + 6, M.white], [z0 + 7.5, M.cardboard]]) box(m, x1 - 0.04, 1.6, pz, 0.04, 1.1, 0.85);   // 掛け図
        box(M.metal, x0 + 0.35, 0.8, z0 + 8.2, 0.6, 0.12, 2); box(M.white, x0 + 0.3, 0.4, z0 + 8.2, 0.5, 0.8, 1.9); solid(x0, z0 + 7.2, x0 + 0.65, z0 + 9.2);   // 流し
        break;
      }
      case 'toilet': {
        // 東のかべぎわに個室が3つ（入口から少しはなして）。手前の2つは扉が閉まっていて、3つめ（花子さんの個室）は扉が少し開いている
        const sx0 = x1 - 1.9, zc = (k) => z0 + 3.0 + k * 1.3;
        for (let k = 0; k <= 3; k++) { const zb = z0 + 2.35 + k * 1.3; box(M.partition, x1 - 0.95, 0.95, zb, 1.9, 1.8, 0.04); solid(sx0, zb - 0.03, x1, zb + 0.03); }
        for (let k = 0; k < (r.boys ? 2 : 3); k++) {
          box(M.white, x1 - 0.5, 0.25, zc(k), 0.5, 0.4, 0.4);     // 便器
          box(M.white, x1 - 0.2, 0.6, zc(k), 0.2, 0.5, 0.36);     // タンク
          if (k < 2) { box(M.partition, sx0, 0.9, zc(k), 0.04, 1.6, 1.0); solid(sx0 - 0.05, zc(k) - 0.5, sx0 + 0.05, zc(k) + 0.5); }
        }
        const hz = zc(2) - 0.5, ry = -1.2;   // 3つめの扉：かどを軸に、少し開いて止まっている
        if (!r.boys) { box(M.partition, sx0 + 0.5 * Math.sin(ry), 0.9, hz + 0.5 * Math.cos(ry), 0.04, 1.6, 1.0, ry); solid(sx0 - (r.w < 5 ? 0.12 : 0.5), hz - 0.03, sx0 + 0.05, hz + 0.4); }
        else for (let k = 0; k < 3; k++) {   // 男子：3つめの個室のかわりと、南に小便器
          const uz = z0 + 7.1 + k * 0.85;
          box(M.white, x1 - 0.14, 0.7, uz, 0.28, 0.8, 0.4); box(M.white, x1 - 0.3, 0.38, uz, 0.3, 0.16, 0.4); solid(x1 - 0.45, uz - 0.22, x1, uz + 0.22);
        }
        if (!r.boys) { landmarks.hanakoSpots[r.id] = { x: x1 - 1.0, z: zc(2) }; if (r.id === 'toilet') Object.assign(landmarks.hanako, landmarks.hanakoSpots[r.id]); }
        noItem.push({ x0: sx0 - 0.4, z0: z0 + 2.2, x1, z1: z0 + 2.35 + 3 * 1.3 + 0.1 });
        // 洗面台と鏡（西のかべ）
        for (let k = 0; k < 3; k++) {
          const z = z0 + 2.6 + k * 1.5;
          box(M.white, x0 + 0.3, 0.8, z, 0.5, 0.15, 0.6); box(M.white, x0 + 0.22, 0.4, z, 0.28, 0.8, 0.3);
          box(M.mirror, x0 + 0.04, 1.55, z, 0.04, 0.8, 0.7);
          solid(x0, z - 0.32, x0 + 0.55, z + 0.32);
        }
        box(M.metal, x0 + 0.5, 0.2, z1 - 0.7, 0.4, 0.4, 0.4); solid(x0 + 0.25, z1 - 0.95, x0 + 0.75, z1 - 0.45);   // バケツ
        break;
      }
      case 'library': {   // 本棚の迷路。形は部屋の shelves（'=' が本棚の1マス）
        r.shelves.forEach((row, j) => [...row].forEach((ch, i) => {
          if (ch !== '=') return;
          box(M.books[(i * 5 + j * 3) % 3], x0 + i + 0.5, 1.1, z0 + j + 0.5, 1, 2.2, 1);
          solid(x0 + i, z0 + j, x0 + i + 1, z0 + j + 1);
        }));
        for (let k = 0; k < 14; k++) {           // 床に落ちた本
          const i = Math.floor(R() * r.w), j = Math.floor(R() * r.h);
          if (r.shelves[j][i] === '=') continue;
          box([M.brown, M.red, M.cabinet][k % 3], x0 + i + 0.2 + R() * 0.6, 0.03, z0 + j + 0.2 + R() * 0.6, 0.22, 0.05, 0.3, R() * 3);
        }
        break;
      }
      case 'music': {
        board(r, '');
        // グランドピアノ（前の左）といす
        const px = x0 + 3.5, pz = z0 + 2;
        box(M.black, px, 0.78, pz, 1.5, 0.3, 1.9); box(M.black, px - 0.95, 0.68, pz, 0.45, 0.12, 1.5);
        box(M.white, px - 0.98, 0.75, pz, 0.24, 0.02, 1.3);
        for (let k = 0; k < 9; k++) box(M.black, px - 0.92, 0.765, pz - 0.56 + k * 0.14, 0.13, 0.02, 0.05);
        box(M.black, px + 0.1, 1.42, pz - 0.75, 1.3, 1.1, 0.04, 0.12);
        for (const [dx, dz] of [[-0.6, -0.8], [-0.6, 0.8], [0.6, 0]]) box(M.black, px + dx, 0.32, pz + dz, 0.09, 0.64, 0.09);
        box(M.darkWood, px - 1.6, 0.45, pz, 0.35, 0.08, 0.7); box(M.black, px - 1.6, 0.2, pz, 0.08, 0.4, 0.5);
        solid(px - 1.8, pz - 0.95, px + 0.75, pz + 0.95);
        landmarks.piano = { x: px, z: pz };
        // いすと譜面台（いくつか倒れている）
        for (let i = 0; i < 4; i++) for (const [j, dz] of [2.2, 3.8, 7.4].entries()) {
          const x = x0 + 6.5 + i * 2, z = z0 + dz, fall = R() < 0.25;
          if (fall) { box(M.deskTop, x, 0.2, z, 0.04, 0.38, 0.38, R()); box(M.metal, x + 0.2, 0.03, z, 0.4, 0.03, 0.03, R()); }
          else {
            box(M.deskTop, x, 0.42, z, 0.38, 0.03, 0.38); box(M.deskTop, x + 0.19, 0.68, z, 0.03, 0.35, 0.36);
            for (const [dx, dz] of [[-0.16, -0.16], [0.16, -0.16], [-0.16, 0.16], [0.16, 0.16]]) box(M.metal, x + dx, 0.21, z + dz, 0.025, 0.42, 0.025);
            if ((i + j) % 2) { box(M.metal, x - 0.5, 0.5, z, 0.03, 1, 0.03); box(M.darkMetal, x - 0.5, 1.05, z, 0.05, 0.3, 0.42); }
          }
          solid(x - 0.22, z - 0.22, x + 0.22, z + 0.22);
        }
        // かくれ場所：グランドピアノのかげと、大太鼓のかげ
        landmarks.cover.push({ x0: px - 1.1, z0: pz - 0.95, x1: px + 0.75, z1: pz + 0.95 });
        for (const [ax, az] of [[x0 + 5, z0 + 5.6], [x0 + 12.5, z0 + 5.6], [x0 + 8.5, z0 + 9.4]]) {
          const rim = new THREE.CylinderGeometry(0.95, 0.95, 0.7, 14); rim.rotateX(Math.PI / 2);
          const drum = new THREE.Mesh(rim, M.red); drum.position.set(ax, 1.15, az); scene.add(drum);
          for (const dz of [-0.36, 0.36]) { const skin = new THREE.Mesh(new THREE.CircleGeometry(0.85, 14), M.white); skin.position.set(ax, 1.15, az + dz); if (dz < 0) skin.rotation.y = Math.PI; scene.add(skin); }
          for (const dx of [-0.85, 0.85]) box(M.darkWood, ax + dx, 0.7, az, 0.1, 1.4, 0.8);
          solid(ax - 0.95, az - 0.4, ax + 0.95, az + 0.4);
          landmarks.cover.push({ x0: ax - 0.95, z0: az - 0.4, x1: ax + 0.95, z1: az + 0.4 });
        }
        landmarks.portrait = { x: x0 + 8, z: z0 + 0.04 };
        for (let k = 0; k < 5; k++) {            // うしろの壁の肖像画
          const m = new THREE.Mesh(new THREE.PlaneGeometry(0.64, 0.8), lam({ map: T.toTex(T.portraitCanvas(k + 1)) }));
          m.position.set(x1 - 0.02, 1.95, z0 + 2.2 + k * 1.15); m.rotation.y = -Math.PI / 2; scene.add(m);
        }
        break;
      }
      case 'broadcast': {
        // 放送卓：左が西側、右が東側のスピーカーへつながっている
        box(M.cabinet, cx, 0.4, z0 + 0.7, 5.4, 0.8, 0.8); box(M.darkMetal, cx, 0.85, z0 + 0.6, 5.4, 0.12, 0.7);
        solid(cx - 2.7, z0 + 0.3, cx + 2.7, z0 + 1.1);
        for (const mx of [cx - 1.4, cx + 1.4]) {
          box(M.black, mx, 1.0, z0 + 0.65, 1.3, 0.2, 0.45);
          for (let k = 0; k < 6; k++) box(k % 3 ? M.white : M.red, mx - 0.5 + k * 0.2, 1.12, z0 + 0.72, 0.06, 0.05, 0.06);
          box(M.metal, mx, 1.28, z0 + 0.95, 0.02, 0.4, 0.02); box(M.darkMetal, mx, 1.5, z0 + 0.98, 0.07, 0.11, 0.07);
        }
        box(M.black, x1 - 0.35, 0.95, z0 + 3.4, 0.6, 1.9, 1.6); solid(x1 - 0.65, z0 + 2.6, x1, z0 + 4.2);     // 機械のラック
        for (let k = 0; k < 6; k++) box(M.metal, x1 - 0.66, 0.35 + k * 0.27, z0 + 3.4, 0.03, 0.2, 1.4);
        // レコード棚と、積んだ機材
        for (const [ax, az] of [[x0 + 1.6, z0 + 6], [x1 - 1.6, z0 + 8.6]]) {
          box(M.darkWood, ax, 1.0, az, 2.4, 2.0, 0.6); solid(ax - 1.2, az - 0.3, ax + 1.2, az + 0.3);
          for (let k = 0; k < 10; k++) box([M.red, M.white, M.black][k % 3], ax - 1 + k * 0.22, 1.45, az + 0.31, 0.16, 0.34, 0.02);
        }
        box(M.cardboard, x0 + 0.6, 0.35, z0 + 9.6, 0.7, 0.7, 0.7, 0.3); solid(x0 + 0.25, z0 + 9.25, x0 + 0.95, z0 + 9.95);
        box(M.onAir, cx, 2.45, z0 + 0.06, 0.9, 0.28, 0.08);
        box(M.brown, cx, 0.45, z0 + 1.9, 0.45, 0.08, 0.45); box(M.metal, cx, 0.22, z0 + 1.9, 0.06, 0.44, 0.06); solid(cx - 0.22, z0 + 1.68, cx + 0.22, z0 + 2.12);
        for (const [side, name, mx] of [['west', '西側', cx - 1.4], ['east', '東側', cx + 1.4]]) {
          interactables.push({
            x: mx, z: z0 + 0.9, r: 1.6, key: 'bc-' + side, hold: TUNE.broadcast.hold, holdLabel: '放送のスイッチを入れている……',
            label: () => world.time < (world.flags.bcReady || 0) ? '放送卓（まだ使えない）' : `${name}の廊下に放送を流す（長押し）`,
            act: (p) => {
              const wait = (world.flags.bcReady || 0) - world.time;
              if (wait > 0) return { sound: 'locked', msg: `機械が熱くなっている。あと${Math.ceil(wait)}秒` };
              world.flags.bcUntil = world.time + TUNE.broadcast.sec; world.flags.bcReady = world.time + TUNE.broadcast.cool;
              if (p?.id) bump(world, p.id, 'broadcast');
              return { broadcast: { side, name } };
            },
          });
        }
        break;
      }
      case 'art': {
        // 作業台と丸いす（絵の具がこぼれている）
        for (const z of [z0 + 3, z0 + 5.4, z0 + 9]) {
          box(M.darkWood, cx, 0.66, z, 2, 0.08, 0.9);
          for (const [dx, dz] of [[-0.9, -0.36], [0.9, -0.36], [-0.9, 0.36], [0.9, 0.36]]) box(M.darkWood, cx + dx, 0.31, z + dz, 0.08, 0.62, 0.08);
          solid(cx - 1, z - 0.45, cx + 1, z + 0.45);
          for (let k = 0; k < 5; k++) box([M.red, M.white, M.partition, M.black, M.brown][k], cx - 0.7 + k * 0.32 + R() * 0.1, 0.76, z - 0.2 + R() * 0.4, 0.09, 0.12, 0.09);
          box(M.red, cx + 0.3, 0.705, z + 0.1, 0.35, 0.008, 0.2, R() * 3);
          for (const dx of [-0.5, 0.6]) { box(M.brown, cx + dx, 0.42, z + 0.72, 0.3, 0.05, 0.3); box(M.metal, cx + dx, 0.2, z + 0.72, 0.05, 0.4, 0.05); }
        }
        // イーゼルと描きかけの絵（顔だけ、黒くぬりつぶされている）
        for (const [ex, ry] of [[x0 + 0.9, 0.35], [x0 + 2.4, -0.2]]) {
          const z = z0 + 0.5;
          for (const dx of [-0.28, 0.28]) box(M.brown, ex + dx, 0.7, z, 0.05, 1.4, 0.05, ry);
          box(M.white, ex, 1.15, z + 0.05, 0.7, 0.85, 0.04, ry);
          box(M.partition, ex, 0.92, z + 0.08, 0.4, 0.3, 0.01, ry); box(M.black, ex, 1.27, z + 0.085, 0.26, 0.3, 0.01, ry);
          solid(ex - 0.35, z - 0.15, ex + 0.35, z + 0.15);
        }
        // 画板の棚
        box(M.darkWood, x1 - 1.1, 1.0, z0 + 7.6, 2.0, 2.0, 0.4); solid(x1 - 2.1, z0 + 7.4, x1 - 0.1, z0 + 7.8);
        // 流し（西のかべ）
        box(M.white, x0 + 0.3, 0.75, z0 + 3.4, 0.55, 0.22, 1.8); box(M.metal, x0 + 0.3, 0.32, z0 + 3.4, 0.4, 0.64, 1.6);
        box(M.metal, x0 + 0.12, 1.05, z0 + 3.4, 0.06, 0.3, 0.06); box(M.red, x0 + 0.34, 0.87, z0 + 3.0, 0.2, 0.01, 0.3, 0.4);
        solid(x0, z0 + 2.5, x0 + 0.6, z0 + 4.3);
        // 石こう像：見ていないあいだに、こっちを向いている（見た目だけ）
        for (const [sx, sz] of [[x1 - 0.45, z0 + 1.3], [x1 - 0.45, z0 + 3], [x1 - 0.45, z0 + 4.7], [x1 - 0.45, z0 + 6.4], [x0 + 3.9, z0 + 0.45]]) {
          box(M.darkWood, sx, 0.48, sz, 0.5, 0.96, 0.5); solid(sx - 0.26, sz - 0.26, sx + 0.26, sz + 0.26);
          box(M.plaster, sx, 1.07, sz, 0.42, 0.22, 0.3); box(M.plaster, sx, 1.22, sz, 0.14, 0.1, 0.14);
          statue(sx, 1.42, sz, sx > x1 - 1 ? -Math.PI / 2 : 0);
        }
        break;
      }
      case 'cooking': {   // 家庭科室：調理台（流しつき）と冷蔵庫
        for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
          const x = x0 + 3.5 + i * 6, z = z0 + 3 + j * 4;
          box(M.white, x, 0.42, z, 2.6, 0.84, 1.2); box(M.metal, x, 0.86, z, 2.7, 0.04, 1.3); box(M.darkMetal, x - 0.7, 0.89, z, 0.6, 0.02, 0.6); box(M.metal, x - 0.7, 1.05, z - 0.35, 0.05, 0.3, 0.05);
          box(M.black, x + 0.7, 0.9, z, 0.5, 0.05, 0.5);
          solid(x - 1.35, z - 0.65, x + 1.35, z + 0.65);
        }
        box(M.white, x1 - 0.45, 0.95, z1 - 2, 0.8, 1.9, 1.1); box(M.metal, x1 - 0.87, 1.1, z1 - 1.7, 0.03, 0.5, 0.05); solid(x1 - 0.85, z1 - 2.55, x1, z1 - 1.45);
        for (let k = 0; k < 4; k++) { const sx = x0 + 1.5 + k * 3.4; box(M.darkWood, sx, 0.5, z1 - 0.3, 2.6, 1.0, 0.55); for (let j = 0; j < 4; j++) box(j % 2 ? M.metal : M.darkMetal, sx - 0.9 + j * 0.6, 1.14, z1 - 0.3, 0.36, 0.28, 0.36); solid(sx - 1.3, z1 - 0.58, sx + 1.3, z1); }
        for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) for (const d of [-0.7, 0.7]) { const x = x0 + 3.5 + i * 6 + d, z = z0 + 4.1 + j * 4; box(M.brown, x, 0.45, z, 0.36, 0.06, 0.36); box(M.metal, x, 0.22, z, 0.06, 0.44, 0.06); }
        break;
      }
      case 'lunch': {   // 給食室：大きな鍋と配ぜんワゴン
        for (let k = 0; k < 3; k++) { const x = x0 + 3 + k * 4; box(M.metal, x, 0.5, z1 - 1.2, 1.4, 1.0, 1.4); box(M.darkMetal, x, 1.04, z1 - 1.2, 1.5, 0.08, 1.5); solid(x - 0.75, z1 - 1.95, x + 0.75, z1 - 0.45); }
        for (const [wx, wz] of [[x0 + 2.5, z0 + 3.5], [x0 + 7, z0 + 5], [x0 + 11.5, z0 + 3]]) {
          for (const y of [0.3, 0.75, 1.2]) box(M.metal, wx, y, wz, 1.3, 0.04, 0.7);
          for (const [dx, dz] of [[-0.6, -0.3], [0.6, -0.3], [-0.6, 0.3], [0.6, 0.3]]) box(M.darkMetal, wx + dx, 0.62, wz + dz, 0.05, 1.24, 0.05);
          box(M.white, wx - 0.25, 0.9, wz, 0.45, 0.25, 0.45); solid(wx - 0.68, wz - 0.38, wx + 0.68, wz + 0.38);
        }
        // 調理台（西の壁）と流し、まんなかの配ぜん台と食缶、食器のかご、牛乳ケース
        box(M.metal, x0 + 0.45, 0.45, z0 + 5, 0.8, 0.9, 6); solid(x0, z0 + 2, x0 + 0.9, z0 + 8);
        for (const d of [-2, 0]) box(M.darkMetal, x0 + 0.45, 0.91, z0 + 5 + d, 0.55, 0.02, 1.1);
        box(M.brown, x0 + 0.45, 0.93, z0 + 7, 0.5, 0.04, 0.8); box(M.metal, x0 + 0.45, 1.1, z0 + 3, 0.5, 0.36, 0.5);
        for (const tx of [x0 + 4.5, x0 + 9.5]) {
          box(M.metal, tx, 0.8, z0 + 6.4, 2.6, 0.08, 1.0); for (const [dx, dz] of [[-1.2, -0.4], [1.2, -0.4], [-1.2, 0.4], [1.2, 0.4]]) box(M.darkMetal, tx + dx, 0.4, z0 + 6.4 + dz, 0.07, 0.8, 0.07);
          for (let k = 0; k < 3; k++) { box(M.metal, tx - 0.8 + k * 0.8, 1.04, z0 + 6.4, 0.55, 0.4, 0.55); box(M.darkMetal, tx - 0.8 + k * 0.8, 1.27, z0 + 6.4, 0.6, 0.05, 0.6); }
          solid(tx - 1.3, z0 + 5.9, tx + 1.3, z0 + 6.9);
        }
        box(M.darkMetal, x1 - 0.4, 1.0, z0 + 5, 0.7, 2.0, 3.2); solid(x1 - 0.75, z0 + 3.4, x1, z0 + 6.6);
        for (let k = 0; k < 5; k++) for (let j = 0; j < 4; j++) box(M.white, x1 - 0.77, 0.35 + k * 0.38, z0 + 3.8 + j * 0.8, 0.05, 0.28, 0.6);
        for (let k = 0; k < 6; k++) box(k % 2 ? M.partition : M.red, x1 - 0.6 - (k % 2) * 0.55, 0.17 + Math.floor(k / 2) * 0.32, z0 + 1.3, 0.5, 0.3, 0.5); solid(x1 - 1.45, z0 + 1.0, x1 - 0.3, z0 + 1.6);
        break;
      }
      case 'gym': {   // 体育館（別棟）：舞台（西）、バスケットゴール、とび箱とマットの山（かくれ場所になる）、ボール
        box(M.darkWood, x0 + 1.6, 0.4, cz, 3, 0.8, r.h - 3); box(M.red, x0 + 0.2, 1.9, cz, 0.2, 2.2, r.h - 3); solid(x0, z0 + 1.5, x0 + 3.1, z1 - 1.5);   // 舞台と幕
        for (const [hx, s] of [[x0 + 3.5, 1], [x1 - 0.5, -1]]) {
          box(M.white, hx, 2.3, cz - 3, 0.08, 0.7, 1.1); box(M.red, hx + s * 0.25, 2.05, cz - 3, 0.4, 0.04, 0.4); box(M.darkMetal, hx - s * 0.2, 2.3, cz - 3, 0.35, 0.08, 0.08);
        }
        for (const [bx, bz] of [[x0 + 8, z0 + 2.6], [x0 + 14, z0 + 8], [x0 + 20, z0 + 3.5], [x0 + 23, z0 + 10.5]]) {   // とび箱
          for (let k = 0; k < 5; k++) box(k === 4 ? M.white : M.brown, bx, 0.16 + k * 0.3, bz, 1.8 - k * 0.12, 0.28, 0.9 - k * 0.05);
          solid(bx - 0.9, bz - 0.45, bx + 0.9, bz + 0.45);
        }
        for (const [mx, mz] of [[x0 + 7, z0 + 11], [x0 + 22, z0 + 7.6]]) { for (let k = 0; k < 6; k++) box(k % 2 ? M.white : M.partition, mx + (R() - 0.5) * 0.15, 0.09 + k * 0.16, mz, 2.4, 0.15, 1.2); solid(mx - 1.25, mz - 0.65, mx + 1.25, mz + 0.65); }
        for (let k = 0; k < 9; k++) box(M.cardboard, x0 + 4 + R() * 22, 0.14, z0 + 1 + R() * 12, 0.26, 0.26, 0.26, R() * 3);   // 転がったボール
        for (let k = 0; k <= 2; k++) box(M.white, x0 + 5 + k * 10, 0.006, cz, 0.08, 0.008, r.h - 1.5);   // コートの線
        break;
      }
      case 'storage': {
        for (let k = 0; k < 9; k++) {
          const x = x0 + 0.5 + R() * (r.w - 1), z = z0 + 1.5 + R() * (r.h - 2), s = 0.4 + R() * 0.4;
          box(M.cardboard, x, s / 2, z, s, s, s, R());
          solid(x - s / 2, z - s / 2, x + s / 2, z + s / 2);
        }
        break;
      }
    }
  }

  // ---------- 廊下：掲示板・蛍光灯 ----------
  for (let x = 2; x < W - 2; x += 1) {
    // 北の壁（y=9 の行）で、扉でないところに掲示板
    for (const [wy, face] of floors.flatMap((f) => [[f.y0 + f.corridor[0], 1], [f.y0 + f.corridor[1], -1]])) {
      if (at(x, wy) !== '#' || at(x - 1, wy) !== '#' || at(x + 1, wy) !== '#') continue;
      if (at(x, wy + face) !== '.' && at(x, wy + face) !== 'P') continue;
      if ((x * 5 + wy) % 4 !== 0) continue;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.7), lam({ map: T.toTex(T.corkCanvas(x + wy)) }));
      m.position.set(x + 0.5, 1.5, wy + 0.5 + face * 0.505);
      if (face < 0) m.rotation.y = Math.PI;
      scene.add(m);
    }
  }
  const lamps = [];
  for (let x = 4; x < W - 3; x += 5) {
    for (const f of floors) box(M.lamp, x, WH - 0.04, f.y0 + f.corridor[0] + 2.5, 1.2, 0.06, 0.18);
  }
  for (const r of map.rooms) if (r.type !== 'stairs') box(M.lamp, r.x + r.w / 2, WH - 0.04, r.y + r.h / 2, 1.2, 0.06, 0.18);

  // 壁のスピーカー（放送室から音が出る）
  const speakers = map.speakers || [];
  for (const s of speakers) { box(M.cabinet, s.x, 2.6, s.y - 1.4, 0.5, 0.35, 0.2); box(M.black, s.x, 2.6, s.y - 1.29, 0.36, 0.22, 0.03); }

  // 点光源は、多いと重い。いまいる階の分だけを使いまわす（階を移ったら、置き場所を変える）
  function lightPool(color, power, range, decay, spots) {
    const n = Math.max(0, ...floors.map((_, i) => spots.filter((s) => s.floor === i).length));
    const ls = Array.from({ length: n }, () => { const l = new THREE.PointLight(color, power, range, decay); scene.add(l); return l; });
    return (floor) => {
      const here = spots.filter((s) => s.floor === floor);
      ls.forEach((l, i) => { const s = here[i]; if (s) l.position.set(s.x, s.y, s.z); else l.position.set(0, -50, 0); });
      return ls;
    };
  }

  // ちらつく蛍光灯（廊下に1本だけ生きている）
  for (const L of map.lights || []) {
    const mesh = new THREE.Mesh(unit, M.lampOn.clone());
    mesh.scale.set(1.2, 0.06, 0.18); mesh.position.set(L.x, WH - 0.04, L.y);
    scene.add(mesh);
    lamps.push({ mesh, pl: null, floor: L.floor, x: L.x, y: WH - 0.3, z: L.y, t: 0, on: false });
  }
  const lampLights = lightPool(0xdfe8ff, 0, 9, 1.6, lamps);
  const signSpots = [];

  // ---------- 非常口の誘導灯（ほんのり緑） ----------
  for (const s of map.signs || []) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.2), M.exit);
    let zz, ly;
    if (s.hang) {            // 天井から下がっている（両面）
      zz = s.y + 0.5; ly = 2.65;
      m.material = M.exit.clone(); m.material.side = THREE.DoubleSide;
      box(M.darkMetal, s.x, (WH + ly + 0.1) / 2, zz, 0.02, WH - ly - 0.1, 0.02);
    } else {                 // 壁に付いている
      const dz = s.dir === 'south' ? 0.51 : -0.51;
      zz = s.y + 0.5 + dz; ly = 2.75;
      if (s.dir === 'north') m.rotation.y = Math.PI;
    }
    m.position.set(s.x, ly, zz);
    scene.add(m);
    signSpots.push({ floor: s.floor, x: s.x, y: ly - 0.2, z: zz });
  }
  const signLights = lightPool(0x30ff80, 0.6, 5, 2, signSpots);
  let litFloor = -1;
  function lightFloor(f) {
    if (f === litFloor) return;
    litFloor = f; signLights(f);
    const ls = lampLights(f); ls.forEach((l) => { l.intensity = 0; });
    lamps.forEach((L) => { L.pl = null; });
    lamps.filter((L) => L.floor === f).forEach((L, i) => { L.pl = ls[i]; });
  }

  // ---------- 隠れ場所（掃除用具ロッカー） ----------
  // だれが入っているかは world.hides（全員で共有）。見た目と位置は hides。
  const FACE = { w: [-1, 0, Math.PI / 2], e: [1, 0, -Math.PI / 2], n: [0, -1, 0], s: [0, 1, Math.PI] };
  const lockerSide = lam({ color: 0x6d7880 });
  const lockerFront = lam({ map: T.toTex(T.lockerCanvas()) });
  const hides = [];
  (map.hides || []).forEach((hd, i) => {
    const [fx, fz, yaw] = FACE[hd.face] || FACE.s;
    const mats = [lockerSide, lockerSide, lockerSide, lockerSide, lockerFront, lockerSide];   // +z の面が扉
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.85, 0.5), mats);
    mesh.position.set(hd.x, 0.925, hd.y);
    mesh.rotation.y = Math.atan2(fx, fz);
    scene.add(mesh);
    const horizontalDepth = fx !== 0;
    solid(hd.x - (horizontalDepth ? 0.25 : 0.3), hd.y - (horizontalDepth ? 0.3 : 0.25), hd.x + (horizontalDepth ? 0.25 : 0.3), hd.y + (horizontalDepth ? 0.3 : 0.25));
    const state = { id: 'hide' + i, occupant: null };
    world.hides = world.hides || [];
    world.hides.push(state);
    const h = { state, mesh, kind: hd.kind, x: hd.x, z: hd.y, yaw, fx, fz,
      front: { x: hd.x + fx * 0.65, z: hd.y + fz * 0.65 } };
    hides.push(h);
    interactables.push({
      x: h.front.x, z: h.front.z, r: 1.2, hide: h, key: state.id,
      label: () => state.occupant ? 'だれかが入っている' : 'ロッカーに隠れる',
      act: (p) => state.occupant ? { sound: 'locked', msg: 'だれかが入っている' } : { hide: h },
    });
  });

  // ---------- 小物のドット絵（縦に立つものはいつもこちらを向く） ----------
  const billboards = [];
  for (const p of map.props || []) {
    const def = SPRITES[p.sprite];
    if (!def) continue;
    const c = spriteCanvas(def);
    const w = c.width * def.size, h = c.height * def.size;
    const mat = lam({ map: T.toTex(c), alphaTest: 0.5, side: THREE.DoubleSide });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    if (def.flat) { m.rotation.x = -Math.PI / 2; m.rotation.z = R() * 6; m.position.set(p.x, 0.01, p.y); }
    else { m.position.set(p.x, h / 2, p.y); billboards.push(m); if (w > 0.3) solid(p.x - 0.2, p.y - 0.2, p.x + 0.2, p.y + 0.2); }
    scene.add(m);
  }

  // ---------- 箱をまとめて置く ----------
  for (const [mat, list] of batches) {
    const im = new THREE.InstancedMesh(unit, mat, list.length);
    list.forEach((mm, i) => im.setMatrixAt(i, mm));
    scene.add(im);
  }

  // ---------- 当たり判定 ----------
  function blocked(cx, cy) {
    const c = at(cx, cy);
    if (SOLID.has(c)) return true;
    if (DOOR.has(c)) { const d = doorAt.get(cy * W + cx); return !d || d.open < 0.9; }
    return false;
  }

  // 怪異にとって通れないマス。
  // ・鍵のかかる部屋（map.safeRooms）と、その扉のマスには、怪異は入れない（安全地帯）。
  // ・閉じた扉は、扉を開けられる怪異（opensDoors）なら通れる（開けるのは怪異側の処理）。
  const safeIdx = new Set((map.safeRooms || []).map((id) => map.rooms.findIndex((r) => r.id === id)).filter((i) => i >= 0));
  function enemyBlocked(cx, cy) {
    const c = at(cx, cy);
    if (SOLID.has(c)) return true;
    if (cx >= 0 && cy >= 0 && cx < W && cy < H && safeIdx.has(roomGrid[cy * W + cx])) return true;
    if (DOOR.has(c)) { const d = doorAt.get(cy * W + cx); if (!d || d.key || d.open < 0.9) return true; }
    for (const w of world.wards) if (w.until > world.time && cx >= w.x && cx < w.x + w.w && cy >= w.y && cy < w.y + w.h) return true;   // 結界の中
    return false;
  }
  const doorAtCell = (cx, cy) => doorAt.get(cy * W + cx);

  let start = { x: 1.5, z: 1.5 };
  rows.forEach((row, y) => { const x = row.indexOf('P'); if (x >= 0) start = { x: x + 0.5, z: y + 0.5 }; });

  function update(dt, t, camera) {
    for (const d of doors) {   // 状態を動かす（マルチでは親だけがする）
      if (d.open === d.target) continue;
      d.open += Math.sign(d.target - d.open) * dt * 2.2;
      d.open = Math.max(0, Math.min(1, d.open));
    }
    for (const v of doorViews) {   // 見た目を状態に合わせる（全員がする）
      const off = v.d.open * 0.9;
      if (v.horiz) v.mesh.position.x = v.d.x + 0.5 + off; else v.mesh.position.z = v.d.y + 0.5 + off;
    }
    lightFloor(floorOf(camera.position.z));
    turnStatues(camera);
    M.onAir.emissiveIntensity = world.time < (world.flags.bcUntil || 0) ? 1.1 + Math.sin(t * 6) * 0.3 : 0;
    for (const L of lamps) {   // 不規則にちらつく（force：開発者モードで 'on' / 'off' に固定）
      if (L.force) { L.on = L.force === 'on'; if (L.pl) L.pl.intensity = L.on ? 2.2 : 0; L.mesh.material.emissiveIntensity = L.on ? 1.2 : 0; continue; }
      L.t -= dt;
      if (L.t <= 0) { L.on = !L.on; L.t = L.on ? 0.05 + Math.random() * (Math.random() < 0.2 ? 2 : 0.25) : 0.04 + Math.random() * (Math.random() < 0.3 ? 3 : 0.2); }
      if (L.pl) L.pl.intensity = L.on ? 2.2 : 0;
      L.mesh.material.emissiveIntensity = L.on ? 1.2 : 0;
    }
    for (const b of billboards) b.rotation.y = Math.atan2(camera.position.x - b.position.x, camera.position.z - b.position.z);
  }

  // 玄関（ガラス扉）のまんなか
  function exitPos() {
    const g = world.doors.filter((d) => d.glass);
    return g.length ? { x: g.reduce((a, d) => a + d.x + 0.5, 0) / g.length, y: g.reduce((a, d) => a + d.y + 0.5, 0) / g.length } : { x: start.x, y: start.z };
  }
  // 花子さんが出る女子トイレ（この回のぶん）。landmarks.hanako の中身を入れかえる
  function useHanako(id) { const s = landmarks.hanakoSpots[id]; if (s) Object.assign(landmarks.hanako, s); }
  return { W, H, at, roomAt, blocked, enemyBlocked, doorAtCell, aabbs, interactables, hides, doors, lamps, start, update, map, landmarks, stairs, speakers, floors, floorOf, noItem, useHanako, exit: exitPos() };
}
