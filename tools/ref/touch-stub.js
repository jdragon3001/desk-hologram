// Only for testing the creature before src/touch exists: fingertips of synthetic hands become body.touches, plus poke / stretch / snap / hold / throw.
import { Vector3 } from 'three';
export function stub(ctx) {
  const was = new Map(); let st = 0;
  return { list: [], update() {
    const b = ctx.host.bodies[0]; if (!b) return; b.touches = [];
    for (const h of ctx.hands.list) for (const [f, j] of [[0, 4], [1, 8], [2, 12], [3, 16], [4, 20], [5, 9]]) {
      const w = f === 5 ? h.palm.pos : h.joints[j], r = f === 5 ? .03 : h.radii[j], p = b.toLocal(w), d = p.length() - r - b.radius, key = h.id + f, near = Math.max(0, Math.min(1, 1 - d / .09)), o = was.get(key);
      if (near <= 0) { was.delete(key); continue; }
      const t = { key, hand: h, finger: f, p, v: b.dirToLocal(f === 5 ? h.palm.vel : h.vel[j]), r, depth: -d, near, justBegan: d < 0 && !(o < 0) }; was.set(key, d); b.touches.push(t); ctx.host.lastActive = ctx.t;
      if (t.justBegan && f === 1 && ctx.hands.script === 'poke') ctx.bus.emit('touch', { type: 'poke', body: b, touch: t });
    }
    const T = ctx.hands.truth, u = ctx.t - (T?.t0 ?? 0), s = ctx.hands.script, H = ctx.hands.list, on = T?.begin != null && u > T.begin && u < (T.end ?? 0);
    if (s === 'stretch') { const s2 = b.stretch; if (on && H.length > 1) { b.toLocal(H[0].pinch.pos, s2.a); b.toLocal(H[1].pinch.pos, s2.b); s2.amount = Math.min(1, Math.max(0, (s2.a.distanceTo(s2.b) - 1.5 * b.radius) / .2)); st = 1; } else { s2.amount = 0; if (st) ctx.bus.emit('touch', { type: 'snap', body: b }); st = 0; } }
    if (s === 'hold' || s === 'cup' || s === 'throw') { const end = s === 'throw' ? T.begin + .12 : T.end, g = u > (s === 'throw' ? 1 : T.begin) && u < end; if (g) { const cup = s === 'cup'; b.held = { mode: cup ? 'cup' : 'pinch', pos: cup ? H[0].palm.pos.clone().add(new Vector3(0, b.radius + .02, 0)) : H[0].pinch.pos.clone(), hands: H }; if (!st) ctx.bus.emit('touch', { type: 'hold', body: b }); st = 1; } else if (st) { st = 0; b.held = null; ctx.bus.emit('touch', s === 'throw' ? { type: 'throw', body: b, vel: T.dir.clone().multiplyScalar(T.speed) } : { type: 'release', body: b }); } }
  } };
}
