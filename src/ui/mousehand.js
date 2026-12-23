// The mouse is a fingertip: a real 21-joint hand, posed so its index tip sits under the pointer, handed to the same touch engine as a tracked
// hand. Move over the hologram: it feels you. Press: the finger goes in. Drag fast and let go: it is flicked.
import * as THREE from 'three';
import { makeHand, derive, fk, RADII } from '../hands/model.js';
const V = () => new THREE.Vector3();
export function createMouseHand(ctx) {
  const h = makeHand('mouse', 'right'), J = Array.from({ length: 21 }, V), ray = new THREE.Raycaster(), at = V(), want = V(), v = V(), fwd = V(), up = V(), q = V(), m = { x: 0, y: 0, down: false, inside: false, moved: -9, depth: 0, hand: h, enabled: true, active: false };
  const shape = { f: V(), n: V(), curl: [.75, .06, .8, .85, .85], spread: .2, pinch: 0, size: 1 }; let press = 0, first = true;
  const pos = e => { const r = ctx.canvas.getBoundingClientRect(), a = ctx.camera.aspect, w = Math.min(r.width, r.height * a), hh = w / a; m.x = ((e.clientX - r.left - (r.width - w) / 2) / w) * 2 - 1; m.y = 1 - ((e.clientY - r.top - (r.height - hh) / 2) / hh) * 2; m.inside = Math.abs(m.x) < 1 && Math.abs(m.y) < 1; m.moved = ctx.t; };
  const c = ctx.canvas; c.addEventListener('pointermove', pos); c.addEventListener('pointerleave', () => { if (!m.down) m.inside = false; }); c.addEventListener('pointerdown', e => { if (e.button) return; pos(e); m.down = true; m.clicks = (m.clicks ?? 0) + 1; try { c.setPointerCapture(e.pointerId); } catch {} }); for (const k of ['pointerup', 'pointercancel']) c.addEventListener(k, () => { m.down = false; });
  // true when the pointer is over (or near) a hologram
  m.over = () => { ray.setFromCamera({ x: m.x, y: m.y }, ctx.camera); for (const b of ctx.host.bodies) if (ray.ray.distanceToPoint(b.pos) < b.radius * 1.25) return b; return null; };
  // how far a press has to go: 2 cm into the ball, or to the surface a hologram describes itself (a jellyfish's bell lies deeper than its ball)
  const reach = (b, d0, r) => { const f = b?.inst?.distance; if (!f || !m.down) return .05; const k = 1 / ray.ray.direction.dot(fwd); let best = .05, low = 1e9; for (let s = 0; s <= 2 * r + .02; s += .006) { b.toLocal(q.copy(ray.ray.direction).multiplyScalar((d0 + s) * k).add(ctx.camera.position), q); const g = f.call(b.inst, q); if (!Number.isFinite(g)) return .05; if (g < low) { low = g; best = s; } if (g * b.scale < -.004) return s; } return best; };
  m.update = () => { const L = ctx.hands?.list; if (!L) return; const i = L.indexOf(h), real = L.some(x => x !== h && x.present), use = m.enabled && m.inside && !m.turning && !real && !ctx.viewCamera && (m.down || ctx.t - m.moved < 1.5); // a parked pointer is not a finger
    if (!use) { if (i >= 0) L.splice(i, 1); h.present = false; first = true; m.active = false; return; }
    const cam = ctx.camera, b = m.over() ?? ctx.host.focus, dt = Math.max(ctx.dt, 1e-3); ray.setFromCamera({ x: m.x, y: m.y }, cam); cam.getWorldDirection(fwd); press += ((m.down ? 1 : 0) - press) * (1 - Math.exp(-dt * 22)); // it waits 3 cm off the skin all round, so moving over it never counts as touching; a press goes 2 cm in
    const r = (b?.radius ?? .1) + .03, z = b ? v.copy(b.pos).sub(cam.position).dot(fwd) : .6, off = b ? Math.min(1, ray.ray.distanceToPoint(b.pos) / r) : 1, front = Math.sqrt(Math.max(0, 1 - off * off)) * r, d = Math.max(.15, z - front + press * reach(b, z - front, r)); want.copy(ray.ray.direction).multiplyScalar(d / ray.ray.direction.dot(fwd)).add(cam.position); if (first) at.copy(want); at.lerp(want, 1 - Math.exp(-dt * 38));
    up.set(0, 1, 0).applyQuaternion(cam.quaternion); shape.f.copy(fwd).addScaledVector(up, .55).normalize(); shape.n.copy(up).multiplyScalar(-1).addScaledVector(fwd, .55).normalize(); fk(shape, h.apparent, J); v.copy(at).sub(J[8]);
    for (let k = 0; k < 21; k++) { J[k].add(v); if (first) h.vel[k].set(0, 0, 0); else h.vel[k].subVectors(J[k], h.joints[k]).divideScalar(dt); h.joints[k].copy(J[k]); h.radii[k] = RADII[k]; } h.size = 1; h.present = true; h.confidence = 1; h.age = first ? 0 : h.age + dt; h.mouse = true; derive(h); first = false; if (i < 0) L.push(h); m.active = true; };
  return m;
}
