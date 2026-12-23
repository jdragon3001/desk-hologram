// The numbers behind C1, C2 and C3. node tools/hands/check.mjs c1|c2|c3 [recording.json]
// Recording: a real hand mesh in photographed rooms, with true joints and the raw answers of the app's own tracker.
import fs from 'node:fs'; import path from 'node:path'; import * as THREE from 'three';
import { run, world } from './try.mjs'; import { playback, blender } from './replay.mjs';
const what = process.argv[2], root = path.resolve(import.meta.dirname, '../..'), src = process.argv.slice(3).find(x => !x.startsWith('--')) ?? path.join(root, 'out/raw/hands/hands'), v = process.argv.includes('--v');
const LAT = +(process.env.LATENCY ?? .05);            // camera frame -> on screen, seconds. Measured in the app: see research/touch-feel.md
const pct = (a, b) => (100 * a / b).toFixed(1) + '%', q = (a, p) => { a = a.slice().sort((x, y) => x - y); return a[Math.min(a.length - 1, a.length * p | 0)]; };
const load = () => { if (!fs.existsSync(src)) { console.log(`no recording at ${src}: run tools/hands/record.sh`); process.exit(1); } const dir = fs.statSync(src).isDirectory(), L = (dir ? fs.readdirSync(src).filter(n => n.endsWith('.json')).sort().map(n => path.join(src, n)) : [src]).map(n => JSON.parse(fs.readFileSync(n))), f = { ...L[0], tries: L.flatMap(x => x.tries) }; f.people = blender(root); return f; };
async function scene(rec, file, size) { const ctx = await world({ fps: 60, r: rec.r, home: new THREE.Vector3(...rec.ball), desk: rec.desk, seed: rec.seed, fov: rec.fov ?? file.fov, pitch: file.pitch, quat: rec.quat }); ctx.host.update(); const B = ctx.body; ctx.hands = playback(ctx, rec, file, { latency: LAT, size }); return { ctx, B, hold: () => { B.pos.set(...rec.ball); B.vel.set(0, 0, 0); } }; }
const say = (ok, line) => { console.log((ok ? 'PASS ' : 'FAIL ') + line); process.exitCode ||= ok ? 0 : 1; };
const a = new THREE.Vector3();
if (what === 'c1') {
  const file = load(), rows = []; for (const known of [true, false]) { let good = 0, n = 0; const ds = [], ts = []; rows.length = 0;
    for (const rec of file.tries.filter(r => r.script === 'poke')) {
      const { ctx, B, hold } = await scene(rec, file, known ? rec.size : 1), H = ctx.hands, gap = i => { const h = H.truthAt[i][0]; return h.joints[8].distanceTo(a.set(...rec.ball)) - rec.r - h.radii[8]; };
      let k = 0; while (k < rec.frames.length && gap(k) > 0) k++; if (!k || k >= rec.frames.length) continue; n++; const g0 = gap(k - 1), g1 = gap(k), tTrue = rec.frames[k - 1].t + (g0 / (g0 - g1)) / 30; let hit = null; const t0 = ctx.t;
      while (!H.done && !hit) { hold(); ctx.tick(); const T = B.touches.find(x => x.finger === 1 && x.justBegan); if (T) hit = { dt: ctx.t - t0 - tTrue, gap: gap(H.frame) }; }
      const ok = hit && Math.abs(hit.dt) <= .08 && Math.abs(hit.gap) <= .015; if (ok) good++; if (hit) { ds.push(hit.gap * 1000); ts.push(hit.dt * 1000); } if (v && !ok) console.log(rec.seed, 'size', rec.size.toFixed(3), hit ? `${(hit.dt * 1000).toFixed(0)} ms ${(hit.gap * 1000).toFixed(1)} mm` : 'never'); }
    const line = `C1 hand size ${known ? 'learned' : 'not yet learned'}: ${good}/${n} touches start within 80 ms and 1.5 cm; time 10/50/90% ${[.1, .5, .9].map(p => q(ts, p)?.toFixed(0))} ms, distance ${[.1, .5, .9].map(p => q(ds, p)?.toFixed(1))} mm`; known ? say(n >= 20 && good / n >= .9, line) : console.log('note ' + line); }
  for (const known of [true, false]) { let good = 0, n = 0; const ds = [], ts = [], miss = [];      // the Blender people: every first touch of an index finger, distance from their skin
    for (const rec of file.people) { const want = rec.contacts.filter(c => c.type === 'begin' && c.part === 1 && !c.held); if (!want.length || !/poke|flick/.test(rec.script)) continue; const { ctx, B, hold } = await scene(rec, file, known ? rec.size : 1), H = ctx.hands, t0 = ctx.t, got = [];
      while (!H.done) { hold(); ctx.tick(); for (const T of B.touches) if (T.finger === 1 && T.justBegan) got.push({ t: ctx.t - t0, side: T.hand.apparent, f: H.frame }); }
      for (const w of want) { n++; const h = got.filter(x => Math.abs(x.t - w.t) < .4).sort((x, y) => Math.abs(x.t - w.t) - Math.abs(y.t - w.t))[0]; if (!h) { miss.push(rec.script); continue; } const g = rec.gap[w.hand][h.f][1]; ts.push((h.t - w.t) * 1000); ds.push(g * 1000); if (Math.abs(h.t - w.t) <= .08 && Math.abs(g) <= .015) good++; else miss.push(`${rec.script}@${w.t.toFixed(2)} ${((h.t - w.t) * 1000).toFixed(0)}ms ${(g * 1000).toFixed(0)}mm`); } }
    console.log(`note C1 Blender people, hand size ${known ? 'learned' : 'not yet learned'}: ${good}/${n}; ms ${ts.map(x => x.toFixed(0))}; mm ${ds.map(x => x.toFixed(0))} ${miss.join(', ')}`); }
} else if (what === 'c2') {
  const file = load(); for (const known of [true, false]) { let good = 0, n = 0, lost = 0; const by = {}, off = [];
    for (const rec of [...file.tries, ...file.people]) { const { ctx, hold } = await scene(rec, file, known ? rec.size : 1), H = ctx.hands, inv = ctx.camera.matrixWorldInverse, c = new THREE.Vector3(...rec.ball).applyMatrix4(inv); let last = -1;
      while (!H.done) { hold(); ctx.tick(); if (H.frame === last || H.frame < 0) continue; last = H.frame; if (rec.centre) c.set(...rec.centre[last]).applyMatrix4(inv);
        for (const h of H.truthAt[H.frame]) { const e = H.list.filter(x => x.present).sort((x, y) => x.palm.pos.distanceTo(h.palm.pos) - y.palm.pos.distanceTo(h.palm.pos))[0];
          for (const f of [4, 8, 12, 16, 20]) { a.copy(h.joints[f]).applyMatrix4(inv); const z = -a.z + c.z, k = c.z / a.z; if (Math.hypot(a.x * k - c.x, a.y * k - c.y) > rec.r || Math.abs(z) < .01) continue;   // covers the ball in the picture, and is not level with its middle
            n++; const w = by[rec.script] ??= [0, 0]; w[1]++; if (e && e.palm.pos.distanceTo(h.palm.pos) < .3) { a.copy(e.joints[f]).applyMatrix4(inv); const ze = -a.z + c.z; if ((ze > 0) === (z > 0)) { good++; w[0]++; } else off.push([rec.script + rec.seed, z, ze]); } else lost++; } } } }
    const line = `C2 hand size ${known ? 'learned' : 'not yet learned'}: ${pct(good, n)} of ${n} fingertips over the ball sorted right   ` + Object.entries(by).map(([k, x]) => `${k} ${pct(...x)}`).join(' '); if (v && known) { console.log('no hand on screen', lost, ' wrong side', off.length); const g = {}; for (const [k, z, e] of off) (g[k] ??= []).push(`${(z * 100).toFixed(0)}>${(e * 100).toFixed(0)}`); for (const k in g) console.log(k, g[k].length, 'true>measured cm', g[k].slice(0, 12).join(' ')); } known ? say(n > 500 && good / n >= .95, line) : console.log('note ' + line); }
} else if (what === 'c3') {
  for (const s of ['poke', 'hold', 'stretch', 'throw', 'callback']) { const sets = []; for (const seed of [1, 201, 202]) sets.push(await run(s, { n: 100, noise: 1, v, seed })); say(sets.every(r => r.ok >= 90), `C3 ${s}: ${sets.map(r => r.ok).join(', ')} of 100   (set 1 was used for tuning, 201 and 202 never) ${JSON.stringify(sets.map(r => r.why))}`); }
  for (const s of ['typing', 'drinking']) { const r = await run(s, { n: 30, noise: 1, v }); say(r.ok === r.n, `C3 made-up ${s}, ${r.n} runs: ${r.n - r.ok} with a false trigger ${JSON.stringify(r.why)}`); }
  const { clips } = await import('./real.mjs'); await clips(say, v);
}
