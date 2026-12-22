// アイテムボックス：校内のあちこちに置かれた古い木箱。長押しで開けると、道具がひとつ出る（1人1つまで）。
// 箱の場所・中身・開いたかは world.boxes（全員で同じ）。何を持っているかは、プレイヤーごとの P.box。
import * as THREE from '../vendor/three.module.js';
import { TUNE, TOOLS, rollBoxTools, newBox } from './tools.js';

export function createBoxes(scene, level, world, map, sound) {
  const views = new Map();
  const wood = new THREE.MeshLambertMaterial({ color: 0x4a3322 });
  const band = new THREE.MeshLambertMaterial({ color: 0x8a7440, emissive: 0x15110a });
  const dark = new THREE.MeshBasicMaterial({ color: 0x0c0a08 });

  // 部屋のかべぎわに、箱の数だけ置く（できるだけ別々の部屋に）
  function placeAll(players = 1) {
    world.boxes = [];
    const n = players + TUNE.boxExtra, tools = rollBoxTools(n, players, !world.seven || world.seven.includes('hanako'));
    const rooms = map.rooms.filter((r) => r.type !== 'stairs' && !(map.safeRooms || []).includes(r.id));
    const usedRoom = new Map(), cells = new Set();
    for (let i = 0; i < n; i++) {
      let spot = null;
      for (let tries = 0; tries < 400 && !spot; tries++) {
        const r = rooms[Math.floor(Math.random() * rooms.length)];
        if ((usedRoom.get(r.id) || 0) > Math.floor(i / rooms.length) && tries < 300) continue;
        const side = Math.floor(Math.random() * 4), t = Math.random();
        let x, z, yaw;
        if (side === 0) { x = r.x + 0.5 + t * (r.w - 1); z = r.y + 0.42; yaw = 0; }
        else if (side === 1) { x = r.x + 0.5 + t * (r.w - 1); z = r.y + r.h - 0.42; yaw = Math.PI; }
        else if (side === 2) { x = r.x + 0.42; z = r.y + 0.5 + t * (r.h - 1); yaw = -Math.PI / 2; }
        else { x = r.x + r.w - 0.42; z = r.y + 0.5 + t * (r.h - 1); yaw = Math.PI / 2; }
        const key = Math.floor(x) + ',' + Math.floor(z);
        if (cells.has(key)) continue;
        if (level.noItem.some((b) => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1)) continue;
        if (level.aabbs.some((b) => x > b.x0 - 0.5 && x < b.x1 + 0.5 && z > b.z0 - 0.5 && z < b.z1 + 0.5)) continue;
        if (level.hides.some((h) => Math.hypot(h.x - x, h.z - z) < 1.6)) continue;
        if (level.doors.some((d) => Math.hypot(d.x + 0.5 - x, d.y + 0.5 - z) < 1.8)) continue;
        if (world.items.some((it) => Math.hypot(it.x - x, it.z - z) < 1.0)) continue;
        cells.add(key); usedRoom.set(r.id, (usedRoom.get(r.id) || 0) + 1);
        spot = { x, z, yaw, room: r.id };
      }
      if (spot) world.boxes.push({ id: 'box' + world.nextId++, ...spot, tool: tools[i], open: false, by: null });
    }
  }

  function makeView(b) {
    const g = new THREE.Group(), lid = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.34, 0.44), wood); body.position.y = 0.17;
    const inner = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.36), dark); inner.rotation.x = -Math.PI / 2; inner.position.y = 0.335;
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.1, 0.46), wood); top.position.set(0, 0.05, -0.23);
    const b1 = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.12, 0.48), band); b1.position.set(-0.22, 0.05, -0.23);
    const b2 = b1.clone(); b2.position.x = 0.22;
    lid.add(top, b1, b2); lid.position.set(0, 0.34, 0.22);   // 手前の奥を軸に、ふたが開く
    top.position.set(0, 0.05, -0.22);
    const l1 = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.36, 0.46), band); l1.position.set(-0.22, 0.17, 0);
    const l2 = l1.clone(); l2.position.x = 0.22;
    const lock = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 0.03), band); lock.position.set(0, 0.3, -0.23);
    lid.add(lock); lock.position.set(0, 0.04, -0.46);
    const sp = new THREE.Mesh(new THREE.PlaneGeometry(0.07, 0.07), new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, fog: false, depthWrite: false }));
    sp.position.set(0.18, 0.45, 0);
    g.add(body, inner, l1, l2, lid, sp);
    g.position.set(b.x, 0, b.z); g.rotation.y = b.yaw + Math.PI;   // ふたを奥（かべ側）に向ける
    scene.add(g);
    return { g, lid, sp, a: 0 };
  }
  function sync(cam, t, dt, showAll) {
    for (const b of world.boxes) {
      let v = views.get(b.id);
      if (!v) { v = makeView(b); views.set(b.id, v); }
      v.a += ((b.open ? 1.9 : 0) - v.a) * Math.min(1, dt * 8);
      v.lid.rotation.x = -v.a;
      const blink = (Math.sin(t * 2.4 + b.x * 3) + 1) / 2;
      v.sp.visible = !b.open;
      v.sp.material.opacity = showAll ? 1 : blink * blink * 0.9;
      v.sp.scale.setScalar(showAll ? 3 : 1);
      v.sp.lookAt(cam.position);
    }
  }
  function interactables() {
    return world.boxes.filter((b) => !b.open).map((b) => ({
      x: b.x, z: b.z, r: 1.7, key: b.id, hold: TUNE.openSec, holdLabel: '開けている……',
      label: (p) => (p.box ? '古い木箱（もう道具を持っている）' : '古い木箱を開ける（長押し）'),
      act: (p) => {
        if (p.box) return { sound: 'locked', msg: `もう「${TOOLS[p.box.type].name}」を持っている。1人1つまで` };
        b.open = true; b.by = p.id;
        const noise = { x: b.x, z: b.z, r: TUNE.openNoise };
        if (!b.tool) return { sound: 'box', msg: '箱は、からっぽだった……', noise };
        p.box = newBox(b.tool);
        return { sound: 'box', msg: `「${TOOLS[b.tool].name}」を手に入れた`, noise, gotTool: b.tool };
      },
    }));
  }
  return { placeAll, sync, interactables };
}
