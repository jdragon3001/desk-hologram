// Does the app's track keeping hold up on real films with crossing, fast, half hidden hands? node tools/hands/steady.mjs <folder of dumps>
// Reports: found = pictures with an answer; kept = pictures without one in which the hand was still shown; renamed = a hand got a new number while still there; swapped = left/right changed.
import fs from 'node:fs'; import path from 'node:path'; import * as THREE from 'three'; import { playback } from './replay.mjs';
const dir = process.argv[2]; for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.json'))) {
  const d = JSON.parse(fs.readFileSync(path.join(dir, f))), camera = new THREE.PerspectiveCamera(60, 16 / 9), ctx = { t: 0, dt: 1 / 60, camera }; camera.updateMatrixWorld(true);
  const H = playback(ctx, { script: 'real', seed: 1, size: 1, truth: {}, frames: d.frames.map((x, k) => ({ t: k / d.fps, J: [], det: x.hands })) }, { fov: 60 }), was = new Map(); let found = 0, gaps = 0, kept = 0, renamed = 0, swapped = 0, frames = 0, last = -1, jump = 0, ms = 0;
  while (!H.done) { ctx.t += ctx.dt; const t0 = performance.now(); H.update(); ms += performance.now() - t0; if (H.frame === last || H.frame < 0) continue; last = H.frame; frames++; const n = d.frames[last].hands.length; if (n) found++; else if (was.size && last && d.frames[last - 1].hands.length) { gaps++; if (H.list.length) kept++; }
    for (const h of H.list) { const w = was.get(h.id); if (w) { if (w.side !== h.side) swapped++; if (w.p.distanceTo(h.palm.pos) > .15) jump++; } else for (const [id, o] of was) if (!H.list.some(x => x.id === id) && o.p.distanceTo(h.palm.pos) < .12) { renamed++; break; } }
    was.clear(); for (const h of H.list) was.set(h.id, { side: h.side, p: h.palm.pos.clone() }); }
  console.log(`${f.replace('.json', '').padEnd(18)} ${(frames / d.fps).toFixed(0)} s, found ${(100 * found / frames).toFixed(0)}%, gaps ${gaps} kept ${kept}, renamed ${renamed}, swapped ${swapped}, jumps over 15 cm in one picture ${jump}, ${(ms / frames / 2).toFixed(2)} ms per screen frame`);
}
