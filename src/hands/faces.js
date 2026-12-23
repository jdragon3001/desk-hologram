// Faces, cheaply: the hand worker finds them a few times a second; here they get a place in the room and glide.
import { Vector3 } from 'three';
const EYES = .063, a = new Vector3(), up = new Vector3();       // average distance between pupils, metres
export function createFaces(ctx) {
  const list = ctx.faces.list; let id = 1; const now = [];
  return {
    list,
    // dets: MediaPipe face boxes; keypoints: eye, eye, nose, mouth, ear, ear (0..1). cam: camera matrixWorld at capture
    put(dets, tx, ty, cam, t) {
      const seen = new Set();
      for (const d of dets) {
        const ray = k => [(d.k[k][0] * 2 - 1) * tx, (1 - d.k[k][1] * 2) * ty], e0 = ray(0), e1 = ray(1), n = ray(2), r0 = ray(4), r1 = ray(5);
        const gap = Math.hypot(e0[0] - e1[0], e0[1] - e1[1]), ears = Math.hypot(r0[0] - r1[0], r0[1] - r1[1]);
        const mx = (e0[0] + e1[0]) / 2, my = (e0[1] + e1[1]) / 2, ex = (r0[0] + r1[0]) / 2;
        const yaw = Math.max(-1.2, Math.min(1.2, (n[0] - ex) / Math.max(ears, .01) * 2.2)), z = Math.min(3, Math.max(.2, EYES * Math.max(.45, Math.cos(yaw)) / Math.max(gap, .004)));
        a.set(mx * z, my * z, -z).applyMatrix4(cam);
        let f = null, best = .35; for (const x of now) if (!seen.has(x)) { const l = x.pos.distanceTo(a); if (l < best) { best = l; f = x; } }
        if (!f) { f = { id: id++, pos: a.clone(), forward: new Vector3(0, 0, 1), size: .15, goal: a.clone(), look: new Vector3(0, 0, 1), seen: t }; now.push(f); }
        seen.add(f); f.seen = t; f.goal.copy(a); const pitch = Math.max(-.7, Math.min(.7, ((my - n[1]) / Math.max(gap, .01) - .55) * .9));
        f.look.set(Math.sin(yaw), -Math.sin(pitch), Math.cos(yaw)).normalize().transformDirection(cam);
      }
    },
    update(t, dt) {
      list.length = 0; const k = 1 - Math.exp(-7 * dt);
      for (let i = now.length - 1; i >= 0; i--) { const f = now[i]; if (t - f.seen > 1.5) { now.splice(i, 1); continue; } f.pos.lerp(f.goal, k); f.forward.lerp(f.look, k).normalize(); list.push(f); }
      list.sort((p, q) => q.size / q.pos.length() - p.size / p.pos.length());
    },
  };
}
