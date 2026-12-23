// Scripted tries of every gesture in plain node: made-up hand -> measured tracker noise -> real filter -> real touch engine -> real host.
// node tools/hands/try.mjs [script,script] [--n 100] [--noise 1] [--fps 60] [--r .11] [--v]
import * as THREE from 'three';
globalThis.location = { search: '', origin: 'http://x' };
const { createBus } = await import('../../src/core/bus.js'), { createHost } = await import('../../src/holo/host.js'), { addDynamic } = await import('../../src/holo/registry.js');
const { createSyntheticHands, SCRIPTS, rng } = await import('../../src/hands/synthetic.js'), { createTouch } = await import('../../src/touch/index.js');
export async function world({ r = .11, fps = 60, home = new THREE.Vector3(0, -.05, -.6), desk = -.21, seed = 1, fov = 50, pitch = -.2, quat } = {}) {
  addDynamic({ id: 'ball', radius: r, create: () => ({ object: new THREE.Object3D(), update() {} }) });
  const camera = new THREE.PerspectiveCamera(fov, 16 / 9, .02, 30); camera.rotation.x = pitch; if (quat) camera.quaternion.fromArray(quat); camera.updateMatrixWorld(true); camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
  const ctx = { t: seed * 10, dt: 1 / fps, camera, scene: new THREE.Scene(), bus: createBus(), settings: {}, faces: { list: [] }, audio: { level: 0, beat: 0, clap: false, on: false }, errors: [], sound: null,
    room: { desk: { found: true, y: desk, center: new THREE.Vector3(0, desk, -.6), confidence: 1 }, walls: [], spot: { mode: 'air', pos: home } } };
  ctx.host = createHost(ctx); const B = await ctx.host.add('ball'); B.appear = 1; ctx.touch = createTouch(ctx); const events = []; ctx.bus.on('touch', e => events.push(e)); ctx.events = events; ctx.body = B;
  ctx.tick = () => { ctx.t += ctx.dt; ctx.hands.update(); ctx.touch.update(); ctx.host.update(); }; return ctx;
}
export async function run(script, { n = 100, noise = 1, fps = 60, r, seed = 1, v } = {}) {
  let ok = 0, ms = 0, frames = 0; const why = {}, off = {}, stats = [];
  for (let i = 0; i < n; i++) {
    Math.random = rng(seed * 7919 + i);       // the hologram's own floating, the same every run
    const ctx = await world({ fps, r: r ?? [.06, .085, .11][i % 3], seed: 1 + i }), B = ctx.body; for (let k = 0; k < 40; k++) ctx.host.update();
    const H = ctx.hands = createSyntheticHands(ctx, script, { noise, seed: seed * 1000 + i, side: i % 2 ? 'left' : 'right', loop: false }); ctx.dt = 1 / fps;
    if (script === 'callback') { B.pos.set(i % 4 < 2 ? .38 : -.38, .02, -.85); B.vel.set(0, 0, 0); B.free = 3; }
    let first = null, trueFirst = null, began = null; const t0 = ctx.t; let maxS = 0;
    while (!H.done && ctx.t - t0 < 30) {
      ctx.tick(); ms += ctx.touch.ms; frames++; maxS = Math.max(maxS, B.stretch.amount); const th = H.truthHands[H.opts.side];
      if (trueFirst == null && th.present) { const g = th.joints[8].distanceTo(B.pos) - B.radius - th.radii[8]; if (g < 0) trueFirst = ctx.t; }
      const T = B.touches.find(x => x.finger === 1 && x.justBegan); if (first == null && T) { first = ctx.t; began = th.joints[8].distanceTo(B.pos) - B.radius - th.radii[8]; }
    }
    const tr = H.truth, E = ctx.events, ty = E.map(e => e.type), at = k => E.find(e => e.type === k), rel = e => e.t - tr.t0; let good = false, note = ty.join('>') || 'nothing';
    if (script === 'poke') { good = ty.filter(x => x === 'poke').length === 1 && !ty.some(x => x !== 'poke'); if (trueFirst != null && first != null) stats.push([(first - trueFirst) * 1000, began * 1000]); }
    else if (script === 'hold' || script === 'cup') { const h = at('hold'), e = E.findLast(e => ['release', 'throw', 'snap'].includes(e.type)); good = ty.filter(x => x === 'hold').length === 1 && !!e && rel(h) < tr.begin + .35 && Math.abs(rel(e) - tr.end) < .5 && !ty.includes('poke') && !ty.includes('throw'); if (h) note += ` [${rel(h).toFixed(2)}..${e ? rel(e).toFixed(2) : ''} want ${tr.begin}..${tr.end}]`; }
    else if (script === 'stretch') good = ty.includes('stretch') && ty.includes('snap') && ty.filter(x => x === 'hold').length === 1 && !ty.includes('poke') && maxS > .2;
    else if (script === 'throw') { const e = at('throw'); if (e) { const ang = e.dir.angleTo(tr.dir) * 57.3, k = e.amount / tr.speed; stats.push([ang, k]); good = ang < 35 && k > .5 && k < 1.7 && !ty.includes('poke'); note += ` ${ang.toFixed(0)}deg x${k.toFixed(2)}`; } }
    else if (script === 'callback') good = ty.includes('call') && !ty.includes('poke');
    else if (script === 'wave') { const e = at('wave'); good = !!e && e.dir.dot(tr.dir) > .7 && !ty.includes('poke'); }
    else if (script === 'spin') good = ty.includes('spin') && !ty.includes('poke'); else if (script === 'clap') good = ty.includes('clap') && !ty.includes('poke'); else good = !ty.length;
    if (good) ok++; else { why[note.replace(/ .*/, '')] = (why[note.replace(/ .*/, '')] ?? 0) + 1; if (v) console.log(script, i, note); } if (ctx.errors.length) { console.log(ctx.errors); break; }
  }
  const med = (k, p) => { const x = stats.map(s => s[k]).sort((a, b) => a - b); return x.length ? +x[Math.min(x.length - 1, x.length * p | 0)].toFixed(2) : null; };
  return { script, ok, n, why, ms: +(ms / frames).toFixed(4), ...(stats.length ? { a: [med(0, .1), med(0, .5), med(0, .9)], b: [med(1, .1), med(1, .5), med(1, .9)] } : {}) };
}
if (import.meta.url === new URL('file://' + process.argv[1]).href) {
  const A = process.argv.slice(2), opt = (k, d) => { const i = A.indexOf('--' + k); return i < 0 ? d : +(A[i + 1] ?? 1); }, list = A[0] && !A[0].startsWith('--') ? A[0].split(',') : SCRIPTS;
  for (const s of list) { const r = await run(s, { n: opt('n', 100), noise: opt('noise', 1), fps: opt('fps', 60), r: A.includes('--r') ? opt('r') : undefined, seed: opt('seed', 1), v: A.includes('--v') }); console.log(`${s.padEnd(9)} ${String(r.ok).padStart(3)}/${r.n}  ${r.ms} ms`, r.a ? JSON.stringify([r.a, r.b]) : '', Object.keys(r.why).length ? JSON.stringify(r.why) : ''); }
}
