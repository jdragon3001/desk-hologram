// How wrong is the tracker? Compares recorded answers (tools/hands/render.mjs) with the true joints, raw and after the filter.
// node tools/hands/noise.mjs out/raw/hands/hands.json [--size true]   true: placement knows the hand size
import fs from 'node:fs'; import * as THREE from 'three';
import { solveHand } from '../../src/hands/solve.js'; import { createTracks } from '../../src/hands/track.js';
const src = process.argv[2], L = (fs.statSync(src).isDirectory() ? fs.readdirSync(src).filter(n => n.endsWith('.json')).map(n => src + '/' + n) : [src]).map(n => JSON.parse(fs.readFileSync(n))), file = { ...L[0], tries: L.flatMap(x => x.tries) }, known = process.argv.includes('--size'), ty = Math.tan(file.fov * Math.PI / 360), tx = ty * 16 / 9, cam = new THREE.PerspectiveCamera(60, 16 / 9); cam.rotation.x = file.pitch; cam.updateMatrixWorld(true); const inv = cam.matrixWorld.clone().invert(), v = new THREE.Vector3();
const q = (a, p) => { a = a.slice().sort((x, y) => x - y); return a.length ? a[Math.min(a.length - 1, a.length * p | 0)] : NaN; }, mm = x => (x * 1000).toFixed(1).padStart(6), rms = a => Math.sqrt(a.reduce((s, x) => s + x * x, 0) / a.length), mean = a => a.reduce((s, x) => s + x, 0) / a.length;
const rows = {}, all = { side: [], sideStep: [], root: [], rootStep: [], rel: [], relStep: [], z: [], tip: [], tipZ: [], flipped: 0, n: 0, miss: 0, extra: 0 };
for (const r of file.tries) {
  const S = rows[r.script] ??= { root: [], tip: [], n: 0, miss: 0, flip: 0, side: [], tz: [] }; let prev = {};
  for (const f of r.frames) {
    const T = f.J.map(h => { const P = []; for (let i = 0; i < 21; i++) P.push(v.set(h.p[i * 3], h.p[i * 3 + 1], h.p[i * 3 + 2]).applyMatrix4(inv).clone()); return { ...h, P, u: P[9].x / -P[9].z / tx, w: P[9].y / -P[9].z / ty }; }), used = new Set();
    for (const h of T) { if (Math.abs(h.u) > .95 || Math.abs(h.w) > .95) continue; S.n++; all.n++;
      let best = null, bd = .15; f.det.forEach((d, i) => { if (used.has(i)) return; const l = Math.hypot((d.lm[27] * 2 - 1) - h.u, (1 - d.lm[28] * 2) - h.w); if (l < bd) { bd = l; best = i; } });
      if (best == null) { S.miss++; all.miss++; prev[h.side] = null; continue; } used.add(best); const d = f.det[best]; if (d.apparent !== h.apparent) { S.flip++; all.flipped++; }
      const { P } = solveHand(d.lm, d.world, tx, ty, known ? r.size : 1), palm = [0, 5, 9, 13, 17], zt = mean(palm.map(i => -h.P[i].z)), ze = mean(palm.map(i => -P[i * 3 + 2])), k = known ? 1 : r.size, e = { root: (ze - zt / k) / zt, s: [], rel: [] };
      for (let i = 0; i < 21; i++) { const z = -h.P[i].z, zz = -P[i * 3 + 2]; e.s.push((P[i * 3] / zz - h.P[i].x / z) * .5, (P[i * 3 + 1] / zz - h.P[i].y / z) * .5); e.rel.push((zz - ze) - (z - zt) / k); }
      S.root.push(e.root * .5); S.side.push(...e.s); S.tz.push(-P[26] - -h.P[8].z / k); S.tip.push(e.s[16], e.s[17]); all.side.push(...e.s); all.root.push(e.root * .5); all.rel.push(...e.rel); all.tipZ.push(e.rel[8]);
      const p = prev[h.side]; if (p) { all.rootStep.push((e.root - p.root) * .5); e.s.forEach((x, i) => all.sideStep.push(x - p.s[i])); e.rel.forEach((x, i) => all.relStep.push(x - p.rel[i])); } prev[h.side] = e; }
    all.extra += f.det.length - used.size;
  }
}
console.log(`hands ${all.n}, missed ${(100 * all.miss / all.n).toFixed(1)}%, wrong side name ${(100 * all.flipped / all.n).toFixed(1)}%, extra ${all.extra}   (mm at 0.5 m)`);
for (const k of ['side', 'root', 'rel', 'tipZ']) console.log(k.padEnd(5), 'bias', mm(mean(all[k])), ' rms', mm(rms(all[k])), ' 90%', mm(q(all[k].map(Math.abs), .9)), all[k + 'Step'] ? ' frame to frame/√2 rms ' + mm(rms(all[k + 'Step']) / Math.SQRT2) + ' median ' + mm(q(all[k + 'Step'].map(Math.abs), .5) / .954) : '');
for (const [s, r] of Object.entries(rows)) console.log(s.padEnd(9), `n ${r.n} missed ${(100 * r.miss / r.n).toFixed(0)}% flipped ${(100 * r.flip / r.n).toFixed(0)}% palm depth bias ${mm(mean(r.root))} rms ${mm(rms(r.root))}  tip sideways rms ${mm(rms(r.tip))}  tip depth bias ${mm(mean(r.tz))} rms ${mm(rms(r.tz))}`);
