// ほかのプレイヤーの姿（マルチ）。ドット絵の人、頭の上のしるし、手の懐中電灯（光の筋と、遠くからも見える光の玉）。
import { drawPerson, cleanSkin } from './skin.js';
import { cleanName } from './name.js';
import * as THREE from '../vendor/three.module.js';
import { toTex } from './tex.js';
import { toolSprite } from './hands.js';

export const PLAYER_COLORS = { h: '#b0413e', g1: '#3e6cb0', g2: '#4f9a52', g3: '#c9a23a', b1: '#8a5fb0', b2: '#c06a2e', b3: '#3f9a9a' };
export const PLAYER_NAMES = { h: '部屋主', g1: 'なかま1', g2: 'なかま2', g3: 'なかま3' };
const colorOf = (id) => PLAYER_COLORS[id] || '#888';
const H = 1.7;   // 人の背の高さ（目の高さ 1.55 に合わせる）

// 頭の上の名札：色つきの四角と名前、下向きの三角
function tagCanvas(color, text, alert) {
  const c = document.createElement('canvas'); c.width = 160; c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = alert ? '#7a1010' : color; g.strokeStyle = '#fffd'; g.lineWidth = 4;
  const r = 10, x = 6, y = 6, w = 148, h = 36;
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  g.fill(); g.stroke();
  g.beginPath(); g.moveTo(66, y + h); g.lineTo(80, 60); g.lineTo(94, y + h); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = '#fff'; g.font = 'bold 22px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 80, y + h / 2 + 1, w - 12);
  return c;
}
function glowCanvas() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, '#fffbe8'); gr.addColorStop(0.2, '#ffe9a8cc'); gr.addColorStop(0.6, '#ffd27a33'); gr.addColorStop(1, '#0000');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return c;
}

// 光の筋：先っぽ（手元）が明るく、広がるほど消えていく円すい
const CONE_LEN = 8, CONE_R = 2.4;
function coneGeometry() {
  const g = new THREE.ConeGeometry(CONE_R, CONE_LEN, 28, 1, true);
  g.translate(0, -CONE_LEN / 2, 0);                      // 先っぽを原点に
  const pos = g.attributes.position, col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const t = Math.min(1, -pos.getY(i) / CONE_LEN), k = 0.2 * (1 - t) ** 1.4;
    col[i * 3] = k; col[i * 3 + 1] = k * 0.93; col[i * 3 + 2] = k * 0.72;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.rotateX(-Math.PI / 2);                               // 先っぽから +z に向かって広がる
  return g;
}

const personTex = (color, tool, skin) => {
  const img = tool ? toolSprite(tool) : null, make = (back, down) => toTex(drawPerson(color, back, down, img, skin));
  return { front: make(false, false), back: make(true, false), dfront: make(false, true), dback: make(true, true) };
};
// 懐中電灯の影。小さめの影の地図で十分（画面も半分の解像度で描いている）
export function torchShadow(light) {
  light.castShadow = true;
  light.shadow.mapSize.set(512, 512);
  light.shadow.camera.near = 0.1;
  light.shadow.bias = -0.004;
  light.shadow.normalBias = 0.04;
}

export function createOthers(scene, reach) {
  const views = new Map();   // id → 見た目
  const coneGeo = coneGeometry();
  const glowTex = toTex(glowCanvas());
  const Z = new THREE.Vector3(0, 0, 1), dir = new THREE.Vector3();

  function make(id, colorId = id) {
    const color = colorOf(colorId);
    const tex = {
      ...personTex(color, null, ''),
      tag: toTex(tagCanvas(color, PLAYER_NAMES[colorId] || colorId, false)), tagDown: toTex(tagCanvas(color, '倒れた！', true)),
    };
    const mat = new THREE.MeshLambertMaterial({ map: tex.front, alphaTest: 0.5, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(H / 2, H), mat);
    mesh.position.y = H / 2;
    const g = new THREE.Group(); g.add(mesh);
    const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex.tag, fog: false, transparent: true, depthTest: true }));
    tag.renderOrder = 5; g.add(tag);
    mesh.castShadow = true;
    // 足もとの影。鏡の偽物には出さない（見分け方）
    const blob = new THREE.Mesh(new THREE.CircleGeometry(0.42, 18), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.6, depthWrite: false }));
    blob.rotation.x = -Math.PI / 2; blob.position.y = 0.015; blob.scale.y = 0.7; g.add(blob);
    scene.add(g);
    // 手の懐中電灯（ワールドに直接置く）
    const torch = new THREE.SpotLight(0xfff1d6, 14, 22, 0.42, 0.55, 1.4);
    const tgt = new THREE.Object3D(); scene.add(torch, tgt); torch.target = tgt; torchShadow(torch);
    const cone = new THREE.Mesh(coneGeo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    cone.renderOrder = 4; scene.add(cone);
    const lamp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, fog: false, transparent: true, depthWrite: false }));
    lamp.renderOrder = 6; scene.add(lamp);
    return { id, g, mesh, blob, tag, torch, tgt, cone, lamp, tex, color, toolKey: '/' + cleanSkin(''), nameKey: '', color, x: 0, y: 1.55, z: 0, s: null };
  }
  function dispose(v) {
    scene.remove(v.g, v.torch, v.tgt, v.cone, v.lamp);
    for (const t of Object.values(v.tex)) t.dispose();
    v.mesh.geometry.dispose(); v.mesh.material.dispose(); v.blob.geometry.dispose(); v.blob.material.dispose(); v.tag.material.dispose(); v.cone.material.dispose(); v.lamp.material.dispose();
  }

  // players：親から届いた全員の状態（自分の分は myId で外す）
  function update(players, myId, cam, dt) {
    const seen = new Set();
    for (const s of players) {
      if (s.id === myId) continue;
      seen.add(s.id);
      let v = views.get(s.id);
      if (!v) { v = make(s.id, s.colorId); v.x = s.x; v.z = s.z; views.set(s.id, v); }
      v.s = s;
    }
    for (const [id, v] of views) {
      if (!seen.has(id)) { dispose(v); views.delete(id); continue; }
      const s = v.s;
      const k = Math.min(1, dt * 12);
      const nm = cleanName(s.name);
      if (nm !== v.nameKey) {   // 名前が届いた・変わったら、名札を描きなおす
        v.nameKey = nm; v.tex.tag.dispose(); v.tex.tag = toTex(tagCanvas(v.color, nm || PLAYER_NAMES[s.colorId || id] || id, false));
      }
      if (s.fake) {   // 偽物は、ときどき止まっては飛ぶように進み、首がかたむく
        if ((v.hop = (v.hop || 0) - dt) <= 0) { v.hop = 0.3 + Math.random() * 0.15; v.x = s.x; v.z = s.z; v.tilt = Math.random() < 0.3 ? (Math.random() - 0.5) * 0.3 : 0; }
        v.y = s.y;
      } else { v.x += (s.x - v.x) * k; v.z += (s.z - v.z) * k; v.y += (s.y - v.y) * k; }
      v.mesh.castShadow = !s.fake; v.blob.visible = !s.fake && !s.down;
      const look = (s.tool || '') + '/' + cleanSkin(s.skin);
      if (look !== v.toolKey) {   // 持っている道具が変わったら、絵を描きなおす
        v.toolKey = look;
        for (const k of ['front', 'back', 'dfront', 'dback']) v.tex[k].dispose();
        Object.assign(v.tex, personTex(v.color, s.tool || null, s.skin));
      }
      const hidden = !!s.hidden;
      v.g.visible = !hidden;                              // ロッカーの中なら見えない
      v.g.position.set(v.x, 0, v.z);
      // こちらから見て、相手が向いている向きに合わせて絵をえらぶ（顔が見える／背中が見える／左右）
      const tx = cam.position.x - v.x, tz = cam.position.z - v.z, dist = Math.hypot(tx, tz) || 1;
      const fl = Math.hypot(s.fx || 0, s.fz || 0) || 1, fx = (s.fx || 0) / fl, fz = (s.fz || 0) / fl;
      const facing = (fx * tx + fz * tz) / dist;          // 1：こちらを向いている　-1：背を向けている
      // 見ている向き（相手→こちら）に対する、画面の右（+）／左（-）。右は (-b, a)（a,b は見ている向きの x,z）
      const ax = -tx / dist, az = -tz / dist;             // こちらが相手を見る向き
      const lateral = fx * (-az) + fz * ax;
      v.mesh.material.map = s.down ? (facing >= 0 ? v.tex.dfront : v.tex.dback) : (facing >= 0 ? v.tex.front : v.tex.back);
      v.mesh.scale.x = lateral >= 0 ? 1 : -1;
      if (s.down) { v.mesh.rotation.set(-Math.PI / 2, 0, Math.atan2(tx, tz)); v.mesh.position.y = 0.08; }
      else { v.mesh.rotation.set(0, Math.atan2(tx, tz), v.tilt || 0); v.mesh.position.y = H / 2; }
      // 名札：遠いほど大きく、遠くからでも見える
      const sc = dist < 5 ? Math.max(0.3, dist / 5) : Math.max(1, dist * 0.1);   // 近くでは小さく（ボタンや景色をかくさない）
      v.tag.material.map = s.down ? v.tex.tagDown : v.tex.tag;
      v.tag.scale.set(1.15 * sc, 0.46 * sc, 1);
      v.tag.position.set(0, s.down ? 0.75 : H + 0.28 * sc, 0);
      // 手の懐中電灯：光の筋、光の玉、まわりを照らす光
      const on = !!s.torch && !hidden;
      const hx = v.x + fx * 0.3, hy = Math.max(0.3, v.y - 0.55), hz = v.z + fz * 0.3;
      dir.set(s.fx || 0, s.fy || 0, s.fz || 0); if (dir.lengthSq() < 1e-6) dir.set(0, 0, 1); dir.normalize();
      v.torch.visible = on;
      v.torch.position.set(hx, hy, hz); v.tgt.position.set(hx + dir.x * 5, hy + dir.y * 5, hz + dir.z * 5);
      v.cone.visible = on; v.lamp.visible = on;
      v.cone.position.set(hx, hy, hz); v.cone.quaternion.setFromUnitVectors(Z, dir);
      // 壁の手前で、光の筋を切る（体が壁ぎわでも抜けないように、体の位置から測る）
      const flat = Math.hypot(dir.x, dir.z) || 1;
      const far = (reach(v.x, v.z, dir.x / flat, dir.z / flat, CONE_LEN * flat + 0.3) - 0.3) / flat;
      v.cone.scale.setScalar(Math.max(0.05, Math.min(1, far / CONE_LEN)));
      v.cone.material.opacity = 1 - 0.85 * Math.max(0, facing) ** 2;   // こちらに向けられた筋は薄く（画面が白くならないように）
      v.lamp.position.set(hx, hy, hz);
      const lamS = 0.45 + dist * 0.035; v.lamp.scale.set(lamS, lamS, 1);
      v.lamp.material.opacity = 0.35 + 0.65 * Math.max(0, facing);   // こちらに向けているほど、まぶしく見える
    }
  }
  const list = () => [...views.values()].map((v) => v.s).filter((s) => s && !s.fake);   // 偽物は、仲間に数えない
  return { update, list, views };
}
