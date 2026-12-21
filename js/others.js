// ほかのプレイヤーの姿（マルチ）。ドット絵の人と、その人の懐中電灯。
import * as THREE from '../vendor/three.module.js';
import { toTex } from './tex.js';

export const PLAYER_COLORS = { h: '#b0413e', g1: '#3e6cb0', g2: '#4f9a52', g3: '#c9a23a' };
const colorOf = (id) => PLAYER_COLORS[id] || '#888';

// 16×32 の人のドット絵（服の色だけ人ごとに変える）
function personCanvas(shirt, down) {
  const c = document.createElement('canvas'); c.width = 16; c.height = 32;
  const g = c.getContext('2d');
  const px = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
  px(5, 1, 6, 3, '#1c1714');            // 髪
  px(5, 4, 6, 5, '#d9b38f');            // 顔
  px(5, 4, 1, 2, '#1c1714'); px(10, 4, 1, 2, '#1c1714');
  px(6, 6, 1, 1, '#111'); px(9, 6, 1, 1, '#111');   // 目
  px(4, 9, 8, 10, shirt);               // 服
  px(2, 10, 2, 8, shirt); px(12, 10, 2, 8, shirt);  // 腕
  px(2, 18, 2, 2, '#d9b38f'); px(12, 18, 2, 2, '#d9b38f');
  px(13, 17, 3, 2, '#444');             // 懐中電灯
  px(4, 19, 8, 9, '#2a2d35');           // ズボン
  px(7, 21, 2, 7, '#1a1c22');
  px(4, 28, 3, 3, '#111'); px(9, 28, 3, 3, '#111');
  g.fillStyle = '#0004'; g.fillRect(4, 9, 1, 10);   // 影
  if (down) { g.globalCompositeOperation = 'source-atop'; g.fillStyle = '#0006'; g.fillRect(0, 0, 16, 32); }
  return c;
}

export function createOthers(scene) {
  const views = new Map();   // id → 見た目

  function make(id) {
    const mat = new THREE.MeshLambertMaterial({ map: toTex(personCanvas(colorOf(id))), alphaTest: 0.5, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 1.24), mat);
    mesh.position.y = 0.62;
    const g = new THREE.Group(); g.add(mesh);
    const torch = new THREE.SpotLight(0xfff1d6, 10, 18, 0.42, 0.55, 1.4);
    const tgt = new THREE.Object3D();
    scene.add(torch, tgt); torch.target = tgt;
    scene.add(g);
    return { id, g, mesh, torch, tgt, x: 0, y: 1.55, z: 0, s: null };
  }

  // players：親から届いた全員の状態（自分の分は myId で外す）
  function update(players, myId, cam, dt) {
    const seen = new Set();
    for (const s of players) {
      if (s.id === myId) continue;
      seen.add(s.id);
      let v = views.get(s.id);
      if (!v) { v = make(s.id); v.x = s.x; v.z = s.z; views.set(s.id, v); }
      v.s = s;
    }
    for (const [id, v] of views) {
      if (!seen.has(id)) { scene.remove(v.g, v.torch, v.tgt); v.mesh.material.map.dispose(); views.delete(id); continue; }
      const s = v.s;
      const k = Math.min(1, dt * 12);
      v.x += (s.x - v.x) * k; v.z += (s.z - v.z) * k; v.y += (s.y - v.y) * k;
      v.g.position.set(v.x, 0, v.z);
      v.g.visible = !s.hidden;                       // ロッカーの中なら見えない
      if (s.down) { v.mesh.rotation.set(-Math.PI / 2, 0, 0); v.mesh.position.y = 0.08; }
      else { v.mesh.rotation.set(0, Math.atan2(cam.position.x - v.x, cam.position.z - v.z), 0); v.mesh.position.y = 0.62; }
      v.torch.visible = !!s.torch && !s.hidden;
      v.torch.position.set(v.x + (s.fx || 0) * 0.3, v.y - 0.2, v.z + (s.fz || 0) * 0.3);
      v.tgt.position.set(v.x + (s.fx || 0) * 5, v.y - 0.2 + (s.fy || 0) * 5, v.z + (s.fz || 0) * 5);
    }
  }
  const list = () => [...views.values()].map((v) => v.s);
  return { update, list, views };
}
