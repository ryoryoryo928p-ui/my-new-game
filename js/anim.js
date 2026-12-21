// 怪異のドット絵を、軽い処理で動かす。絵を縦に細かく切った板（24段）の頂点を、横にずらすだけ。
// u＝足もとが0・頭のてっぺんが1。ゆらゆら（sway）、首ふり（head）、すそ・髪のゆれ（hem / hair）を足し合わせる。
import * as THREE from '../vendor/three.module.js';

export const SEG = 24;
export function segPlane(w, h) {
  const g = new THREE.PlaneGeometry(w, h, 1, SEG);
  g.userData.base = Float32Array.from(g.attributes.position.array);
  g.userData.h = h;
  return g;
}
const sm = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
// spec：{ sway:[振れ幅, 速さ], head:[どこから上(0〜1), 振れ幅, 速さ], hem:[どこから下, 振れ幅, 速さ], hair:[上端, 下端, 振れ幅, 速さ], bob:[上下の幅, 速さ] }
export function shear(geom, t, spec, seed = 0) {
  const a = geom.attributes.position, b = geom.userData.base, h = geom.userData.h;
  for (let i = 0; i < a.count; i++) {
    const u = (b[i * 3 + 1] + h / 2) / h;
    let dx = 0;
    if (spec.sway) dx += spec.sway[0] * u * u * Math.sin(t * spec.sway[1] + seed);
    if (spec.head) dx += spec.head[1] * sm((u - spec.head[0]) / (1 - spec.head[0])) * Math.sin(t * spec.head[2] + seed * 1.7);
    if (spec.hem) dx += spec.hem[1] * sm(1 - u / spec.hem[0]) * Math.sin(t * spec.hem[2] + seed * 2.3 + u * 6);
    if (spec.hair && u < spec.hair[0] && u > spec.hair[1]) dx += spec.hair[2] * sm((spec.hair[0] - u) / (spec.hair[0] - spec.hair[1])) * Math.sin(t * spec.hair[3] + seed + u * 9);
    a.array[i * 3] = b[i * 3] + dx;
    a.array[i * 3 + 1] = b[i * 3 + 1] + (spec.bob ? spec.bob[0] * u * Math.sin(t * spec.bob[1] + seed) : 0);
  }
  a.needsUpdate = true;
}
// 怪異ごとの動き（A は背が高くゆっくり、B は揺らめき、C は子どもでせわしない）
export const ANIMS = {
  A: { sway: [0.06, 1.1], head: [0.82, 0.07, 0.9], bob: [0.015, 1.6] },
  B: { sway: [0.1, 2.2], hem: [0.5, 0.07, 3.0], head: [0.7, 0.05, 1.7] },
  C: { sway: [0.03, 3.1], head: [0.7, 0.06, 5.2], bob: [0.02, 5.5] },
  hanakoSeal: { sway: [0.02, 1.3], hair: [0.8, 0.35, 0.025, 2.2], head: [0.8, 0.025, 0.7] },
  hanakoRoam: { sway: [0.12, 0.9], head: [0.86, 0.14, 1.15], hair: [0.88, 0.3, 0.11, 2.0], hem: [0.36, 0.1, 2.6], bob: [0.04, 1.1] },
};
