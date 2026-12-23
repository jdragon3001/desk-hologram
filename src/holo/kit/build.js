// Parts for built things: materials lit by the real room, gears that mesh, turned shapes, light tubes.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
export const V = (...a) => new THREE.Vector3(...a);
export const metal = (color, rough = .3, o = {}) => new THREE.MeshPhysicalMaterial({ color, metalness: 1, roughness: rough, envMapIntensity: 1.5, ...o });
export const plastic = (color, rough = .4, o = {}) => new THREE.MeshPhysicalMaterial({ color, metalness: 0, roughness: rough, clearcoat: .6, clearcoatRoughness: .2, envMapIntensity: 1.2, ...o });
export const glass = (color = 0xdff2ff, o = {}) => new THREE.MeshPhysicalMaterial({ color, metalness: 0, roughness: .06, transparent: true, opacity: .16, side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 2.2, clearcoat: 1, ...o });
/** light itself; k = linear brightness */
export const glow = (color, k = 2, o = {}) => { const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), toneMapped: false, ...o }); m.userData.base = new THREE.Color(color); return m; };
export const setGlow = (m, k) => m.color.copy(m.userData.base).multiplyScalar(k);
export const add = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };
export const mesh = (g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); return o; };
export const cyl = (r, h, n = 32, r2 = r) => new THREE.CylinderGeometry(r2, r, h, n);
/** cylinder along x or z */
export const rod = (r, h, axis = 'x', n = 24) => axis === 'x' ? cyl(r, h, n).rotateZ(Math.PI / 2) : cyl(r, h, n).rotateX(Math.PI / 2);
export const lathe = (pts, n = 48) => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(...p)), n);
export const merge = gs => { const m = mergeGeometries(gs.map(g => { const q = g.index ? g.toNonIndexed() : g; q.deleteAttribute('uv'); return q; })); gs.forEach(g => g.dispose()); return m; };
export const extrude = (shape, depth, bevel = 0, curve = 12) => new THREE.ExtrudeGeometry(shape, { depth: depth - 2 * bevel, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: curve }).translate(0, 0, -(depth - 2 * bevel) / 2);
/** gear in the xy plane, tooth 0 on +x. n teeth, pitch radius r. spokes 0 = solid */
export function gear(n, r, depth, { spokes = 0, hub = r * .18, rim = .16, bore = 0, bevel = depth * .12, sharp = 0 } = {}) {
  const s = new THREE.Shape(), m = 2 * r / n, ro = r + m * .9, ri = r - m * 1.1, k = 2 * Math.PI / n, P = (q, a, f) => s[f](q * Math.cos(a), q * Math.sin(a));
  for (let i = 0; i < n; i++) { const a = i * k; if (sharp) { P(ri, a - k * .5, i ? 'lineTo' : 'moveTo'); P(ro, a, 'lineTo'); P(ro * .995, a + k * .06, 'lineTo'); P(ri * 1.01, a + k * .1, 'lineTo'); } else { P(ri, a - k * .34, i ? 'lineTo' : 'moveTo'); P(r, a - k * .25, 'lineTo'); P(ro, a - k * .11, 'lineTo'); P(ro, a + k * .11, 'lineTo'); P(r, a + k * .25, 'lineTo'); P(ri, a + k * .34, 'lineTo'); } }
  if (spokes) { const a0 = ri - r * rim, w = r * .055; for (let i = 0; i < spokes; i++) { const p = new THREE.Path(), a = i * 2 * Math.PI / spokes, b = a + 2 * Math.PI / spokes, dO = Math.asin(Math.min(.9, w / a0)), dI = Math.asin(Math.min(.9, w / (hub * 1.4))); p.absarc(0, 0, a0, a + dO, b - dO, false); p.absarc(0, 0, hub * 1.4, b - dI, a + dI, true); p.closePath(); s.holes.push(p); } }
  if (bore) { const p = new THREE.Path(); p.absarc(0, 0, bore, 0, 2 * Math.PI, true); s.holes.push(p); }
  return extrude(s, depth, bevel, 10);
}
/** angle of gear B so that its gaps meet A's teeth. al = direction from A to B, a = angle of A */
export const mesh2 = (a, al, na, nb) => al + Math.PI - Math.PI / nb + (al - a) * na / nb;
export const freeAll = (root, extra = []) => { root.traverse(o => { o.geometry?.dispose(); for (const m of [].concat(o.material ?? [])) m.dispose(); }); extra.forEach(x => x.dispose()); };
/** nearest touching finger to a local point */
export const nearest = (B, p, max = .03) => { let best = null, d = max; for (const t of B.touches) { const q = t.p.distanceTo(p) - (t.r ?? .008); if (q < d) { d = q; best = t; } } return best; };
