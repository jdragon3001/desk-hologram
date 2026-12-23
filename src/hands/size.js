// This person's hand size against the average. One camera cannot tell a big far hand from a small near one, so the size is
// learned slowly from places where the distance is known another way: the room's measured depth at the palm, and
// fingertips resting on the desk. Kept between visits.
import { Vector3, Matrix4 } from 'three';
const KEY = 'desk-hologram.hand-size', LO = .82, HI = 1.2;
export function createSizer(ctx) {
  let logs = 0, info = 25, next = 0;      // information: starts as "average, give or take 6%"
  try { const s = JSON.parse(localStorage.getItem(KEY)); if (s) { logs = Math.log(s.size); info = Math.min(400, s.info); } } catch {}
  const inv = new Matrix4(), p = new Vector3(), rest = new Map();
  const s = {
    get size() { return Math.min(HI, Math.max(LO, Math.exp(logs))); }, set size(v) { logs = Math.log(v); }, info: () => info,
    /** ratio: true distance / solved distance. trust: 1 for a good sighting. */
    learn(ratio, trust) { if (!(ratio > .6 && ratio < 1.6)) return; const e = Math.log(ratio); info = Math.min(400, info + trust); logs += Math.max(-.05, Math.min(.05, e)) * trust / info; s.at = 1; },
    update(list, t) {
      if (t < next || !ctx.room || ctx.room.state === 'learning' || !ctx.room.desk?.found) return; next = t + .1; inv.copy(ctx.camera.matrixWorld).invert();
      const desk = ctx.room.desk;
      for (const h of list) if (h.present && h.confidence > .7) {
        // resting on the desk: several tips still, at about the same height as the desk
        const tips = [8, 12, 16].map(i => h.joints[i]), slow = [8, 12, 16].every(i => h.vel[i].length() < .06) && h.palm.vel.length() < .04;
        const n = slow ? (rest.get(h.id) ?? 0) + 1 : 0; rest.set(h.id, n); if (n < 6) continue;
        const y = Math.min(...tips.map(v => v.y)) - .007; if (Math.abs(y - desk.y) > .06 || h.grip > .7) continue;
        p.copy(tips[1]).applyMatrix4(inv); const cam = ctx.camera.position, drop = cam.y - y; if (drop < .08) continue;
        s.learn((cam.y - desk.y) / drop, .5 * (desk.confidence ?? .5));
      }
      if (s.at) { s.at = 0; try { localStorage.setItem(KEY, JSON.stringify({ size: s.size, info })); } catch {} }
    },
  };
  return s;
}
