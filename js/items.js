// 拾える物（鍵・電池）。
// 置き場所と「拾われたか」は world.items（全員で共有）、だれが何を持っているかはプレイヤーごとの P.inv。
import * as THREE from '../vendor/three.module.js';
import { ITEM_ART, spriteCanvas } from './sprites.js';
import { bump } from './missions.js';

export function createItems(scene, level, world, map) {
  const views = new Map();

  // マップの items の決まりにしたがって、毎回ちがう場所に置く
  function placeAll(players = 1) {
    world.items = [];
    const used = new Set();
    for (const rule of map.items || []) {
      const total = (rule.count || 1) + (rule.perPlayer || 0) * (players - 1);   // perPlayer：人が1人ふえるごとに、ふやす数
      for (let n = 0; n < total; n++) {
        const spot = pick(rule.in, used);
        if (!spot) continue;
        world.items.push({ id: 'item' + world.nextId++, type: rule.type, key: rule.key || null, name: rule.name, x: spot.x, z: spot.z, taken: false });
      }
    }
  }
  function pick(roomIds, used) {
    const rooms = map.rooms.filter((r) => roomIds.includes(r.id));
    for (let tries = 0; tries < 300; tries++) {
      const r = rooms[Math.floor(Math.random() * rooms.length)];
      if (!r) return null;
      const x = r.x + 0.4 + Math.random() * (r.w - 0.8), z = r.y + 0.4 + Math.random() * (r.h - 0.8);
      const cell = Math.floor(x) + ',' + Math.floor(z);
      if (used.has(cell)) continue;
      // 家具の下や中には置かない（見つけられるように）
      if (level.aabbs.some((b) => x > b.x0 - 0.25 && x < b.x1 + 0.25 && z > b.z0 - 0.25 && z < b.z1 + 0.25)) continue;
      if (level.noItem.some((b) => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1)) continue;
      used.add(cell);
      return { x, z };
    }
    return null;
  }

  function makeView(it) {
    const def = ITEM_ART[it.type];
    const c = spriteCanvas(def);
    const t = new THREE.CanvasTexture(c);
    t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace;
    const w = c.width * def.size, h = c.height * def.size;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({ map: t, alphaTest: 0.5, side: THREE.DoubleSide, emissive: 0x222018 }));
    // きらっと光る点（暗い中でも見つけられるように、霧の影響を受けない）
    const sp = new THREE.Mesh(new THREE.PlaneGeometry(0.05, 0.05), new THREE.MeshBasicMaterial({ color: 0xfff2c0, transparent: true, fog: false, depthWrite: false }));
    sp.position.set(w * 0.3, h * 0.4, 0.01);
    const g = new THREE.Group(); g.add(m, sp);
    g.position.set(it.x, 0.12 + h / 2, it.z);
    scene.add(g);
    return { g, m, sp, t };
  }
  function sync(cam, t, showAll) {
    for (const it of world.items) {
      let v = views.get(it.id);
      if (it.taken) { if (v) { scene.remove(v.g); v.t.dispose(); views.delete(it.id); } continue; }
      if (!v) { v = makeView(it); views.set(it.id, v); }
      v.g.position.x = it.x; v.g.position.z = it.z;
      v.g.rotation.y = Math.atan2(cam.position.x - it.x, cam.position.z - it.z);
      v.g.position.y = 0.14 + Math.sin(t * 2 + it.x) * 0.02;
      const blink = (Math.sin(t * 3 + it.z * 5) + 1) / 2;
      v.sp.material.opacity = showAll ? 1 : blink * blink;
      v.sp.scale.setScalar(showAll ? 3 : 1);
    }
  }
  // 持ち物の鍵と電池を、その場に置いていく（幽霊になった人の分。鍵がなくなって詰まないように）
  function drop(ids, x, z) {   // ids：幽霊になった人が持っていた物
    let n = 0;
    for (const it of world.items) {
      if (!it.taken || !ids.includes(it.id)) continue;
      const a = n * 2.1, r = n++ ? 0.3 : 0;
      Object.assign(it, { taken: false, holder: null, x: x + Math.cos(a) * r, z: z + Math.sin(a) * r });
    }
  }
  // 調べられる物として見せる（近くの、拾われていない物）
  function interactables() {
    return world.items.filter((it) => !it.taken).map((it) => ({
      x: it.x, z: it.z, r: 1.6, item: it, key: it.id,
      label: () => '拾う：' + it.name,
      act: (p) => {
        if (p.inv.length >= p.invMax) return { sound: 'locked', msg: '持ち物がいっぱいで、拾えない' };
        it.taken = true; it.holder = p.id;
        if (it.type === 'key') bump(world, p.id, 'keys');
        p.inv.push({ type: it.type, key: it.key, name: it.name, id: it.id });
        return { sound: 'pickup', msg: it.name + 'を拾った' };
      },
    }));
  }
  return { placeAll, sync, interactables, drop };
}
