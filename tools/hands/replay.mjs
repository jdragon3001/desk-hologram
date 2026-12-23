// Plays a recording of tools/hands/render.mjs (true hands + the tracker's raw answers) back through the app's own placement,
// filter and timing, in plain node. Same shape as createSyntheticHands, so every test can use either.
import { Vector3 } from 'three';
import { solveHand } from '../../src/hands/solve.js'; import { createTracks } from '../../src/hands/track.js'; import { makeHand, derive } from '../../src/hands/model.js';
export function playback(ctx, rec, file, { latency = .034, size = 1 } = {}) {
  const ty = Math.tan((rec.fov ?? file.fov) * Math.PI / 360), tx = ty * 16 / 9, tracks = createTracks({ mirrored: true }), t0 = ctx.t, F = rec.frames; let i = 0;
  const truth = F.map(f => f.J.map(h => { const o = makeHand('true-' + h.side, h.side); o.apparent = h.apparent; o.size = rec.size; o.present = true; h.p.forEach((v, k) => o.joints[k / 3 | 0].setComponent(k % 3, v)); for (let k = 0; k < 21; k++) o.radii[k] *= rec.size; derive(o); return o; }));
  const api = { playback: true, list: [], tracks, truth: { ...rec.truth, t0, dir: rec.truth.dir && new Vector3(...rec.truth.dir) }, rec, truthAt: truth, shown: null, frame: -1, done: false, opts: { side: rec.seed % 2 ? 'left' : 'right' }, solved: null,
    update() {
      const t = ctx.t - t0; while (i < F.length && F[i].t + latency <= t) { const f = F[i]; api.solved = f.det.map(d => ({ apparent: d.apparent, score: d.score, zoomed: d.zoomed, size, ...solveHand(d.lm, d.world, tx, ty, size) })); tracks.measure(t0 + f.t, ctx.camera.matrixWorld, api.solved, t0 + f.t); api.shown = t0 + f.t; api.frame = i++; }
      api.list = api.shown == null ? [] : tracks.update(api.shown, ctx.dt); if (t > F.at(-1).t + .3) api.done = true;
    } };
  return api;
}

// The Blender people (docs/TRUTH.md) in the same form: truth from media/truth/touch, answers from tools/hands/dump.mjs in out/raw/hands/blend.
import { BONE_LEN, PARENT } from '../../src/hands/bones.js'; import fs from 'node:fs'; import path from 'node:path';
export function blender(root) {
  const T = path.join(root, 'media/truth/touch'), D = path.join(root, 'out/raw/hands/blend'), out = []; if (!fs.existsSync(T)) return out;
  for (const n of fs.readdirSync(T).sort()) { if (!fs.existsSync(`${T}/${n}/truth.json`) || !fs.existsSync(`${D}/${n}.json`)) continue;
    const J = JSON.parse(fs.readFileSync(`${T}/${n}/truth.json`)), d = JSON.parse(fs.readFileSync(`${D}/${n}.json`)), side = Object.values(J.hands)[0], mean = side.joints.reduce((a, P) => { for (let i = 1; i < 21; i++) a += Math.hypot(...P[i].map((x, k) => x - P[PARENT[i]][k])); return a; }, 0) / side.joints.length;
    out.push({ script: n, blender: true, seed: 1, ball: J.ball.home, centre: J.ball.centre, r: J.ball.radius, desk: J.room.desk.y, size: mean / BONE_LEN.reduce((a, b) => a + b, 0), fov: J.camera.fovY, quat: J.camera.quat, contacts: J.contacts, holds: J.holds, gap: Object.fromEntries(Object.entries(J.hands).map(([s, h]) => [s, h.gap])), truth: {},
      frames: Array.from({ length: Math.min(J.frames, d.frames.length) }, (_, f) => ({ t: f / J.fps, ms: d.frames[f].ms, J: Object.entries(J.hands).map(([side, h]) => ({ side, apparent: side, p: h.joints[f].flat() })), det: d.frames[f].hands })) }); }
  return out;
}
