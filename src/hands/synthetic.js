// Made-up hands that move like people, for tests and for building without a camera.
//   ?hands=poke&noise=1&seed=3     scripts: poke near hold cup stretch throw callback wave clap spin typing drinking
// noise=0: the true hand. noise=1: what the tracker would have reported for it (measured error model), run through the real filter.
import { Matrix4, Quaternion, Vector3 } from 'three';
import { makeHand, derive, fk, RADII } from './model.js';
import { createTracks } from './track.js';

const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
export const rng = seed => () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const mj = u => { u = Math.min(1, Math.max(0, u)); return u * u * u * (10 - 15 * u + 6 * u * u); };   // minimum-jerk reach
const mix = (a, b, k) => a + (b - a) * k;

// Metres at 0.5 m. side, depth, rel (shake from frame to frame): measured on real film by tools/hands/jitter.mjs, rounded up.
// The Slow ones (wander over a third of a second), drop and size: assumed until tools/hands/noise.mjs has a rendered recording.
export const NOISE = { fps: 30, latency: .034, side: .0009, sideSlow: .003, depth: .004, depthSlow: .012, rel: .0014, relSlow: .006, tilt: .15, tau: .35, drop: .015, size: .03 };

const REST = { curl: [.35, .32, .36, .4, .45], spread: .35, pinch: 0 };
const POINT = { curl: [.75, .06, .8, .85, .85], spread: .2, pinch: 0 };
const FLAT = { curl: [.02, .02, .02, .03, .05], spread: .75, pinch: 0 };
const PRE = { curl: [.05, .25, .27, .3, .3], spread: .6, pinch: 0 };       // open, about to grasp
const GRAB = { curl: [.45, .5, .52, .55, .55], spread: .45, pinch: 0 };
const PINCH = { curl: [.3, .42, .3, .3, .3], spread: .3, pinch: 1 };
const PREP = { curl: [.15, .3, .25, .28, .3], spread: .35, pinch: .25 };

const key = (t, o) => ({ t, ...o });
// A key: t, anchor ('wrist'|'tip'|'palm'|'pinch'), at:Vector3, f, n, and a hand shape.
function sample(keys, t) {
  let i = 0; while (i < keys.length - 1 && t >= keys[i + 1].t) i++;
  const a = keys[i], b = keys[Math.min(i + 1, keys.length - 1)], k = b.t > a.t ? (b.linear ? Math.min(1, (t - a.t) / (b.t - a.t)) : mj((t - a.t) / (b.t - a.t))) : 1;
  return { at: a.at.clone().lerp(b.at, k), f: a.f.clone().lerp(b.f, k), n: a.n.clone().lerp(b.n, k), curl: a.shape.curl.map((c, j) => mix(c, b.shape.curl[j], k)), spread: mix(a.shape.spread, b.shape.spread, k), pinch: mix(a.shape.pinch, b.shape.pinch, k), wa: a.anchor, wb: b.anchor, k };
}

/** Builds one try. o = { c:centre, r:radius, desk:y, rand, side } → { T, hands:{right?:keys,left?:keys}, truth } */
const plans = {
  poke({ c, r, rand, s }) {
    const from = V(s * mix(.5, 1, rand()), mix(-.1, .7, rand()), mix(-1, -.25, rand())).normalize(), f = from.clone().negate(), n = V(0, -1, 0).addScaledVector(from, .1), T = mix(1.7, 2.6, rand()), deep = mix(.015, .035, rand());
    const at = d => c.clone().addScaledVector(from, r + RADII[8] + d);
    const K = (t, d) => key(t, { anchor: 'tip', at: at(d), f, n, shape: POINT });
    const m = T * .5; return { T, main: [K(0, .22), K(m - .42, .07), K(m - .14, .05), K(m + .06, -deep), K(m + .06 + mix(.05, .25, rand()), -deep), K(T - .15, .18), K(T, .22)], truth: { gesture: 'poke' } };
  },
  near({ c, r, s }) {
    const K = []; for (let i = 0; i <= 24; i++) { const a = i / 24 * 6.283, d = V(s * (.75 + .2 * Math.sin(a)), .45 * Math.sin(a * 2), -.35 + .6 * Math.cos(a)).normalize(); K.push(key(i / 24 * 5, { anchor: 'tip', at: c.clone().addScaledVector(d, r + .045 + .015 * Math.sin(a * 3)), f: d.clone().negate(), n: V(0, -1, .1), shape: POINT, linear: true })); }
    return { T: 5, main: K, truth: { gesture: null } };
  },
  hold({ c, r, rand, s }) {
    const whole = rand() < .5, f = V(-s * mix(.5, .9, rand()), mix(-.1, .3, rand()), mix(.3, .8, rand())).normalize(), n = V(-s * .6, mix(-.5, .1, rand()), -.3).normalize(), T = 4.2, go = V((rand() - .5) * .2, mix(.02, .12, rand()), (rand() - .5) * .1);
    const pre = whole ? PRE : PREP, on = whole ? GRAB : PINCH, off = V().copy(n).multiplyScalar(whole ? -(r * .55 + .02) : 0).addScaledVector(f, whole ? 0 : 0), an = whole ? 'palm' : 'pinch';
    const g = whole ? c.clone().add(off) : c.clone().addScaledVector(f, -r * .55), K = (t, at, shape) => key(t, { anchor: an, at, f, n, shape });
    return { T, main: [K(0, g.clone().addScaledVector(f, -.25), REST), K(.8, g.clone().addScaledVector(f, -.03), pre), K(1.0, g, pre), K(1.3, g, on), K(1.5, g, on), K(2.4, g.clone().add(go), on), K(2.8, g.clone().add(go), on), K(3.05, g.clone().add(go), pre), K(3.9, g.clone().addScaledVector(f, -.22), REST), K(T, g.clone().addScaledVector(f, -.25), REST)], truth: { gesture: 'hold', begin: 1.3, end: 3.05 } };
  },
  cup({ c, r, rand, s }) {
    const f = V(-s * .5, .05, .75).normalize(), n = V(0, 1, 0), shape = { curl: [.12, .2, .2, .2, .24], spread: .3, pinch: 0 }, p = d => c.clone().add(V(0, -r - .022 - d, 0)), T = 4.4, K = (t, at) => key(t, { anchor: 'palm', at, f, n, shape });
const over = V(-s * .5, -.85, .1).normalize(), away = p(.1).add(V(s * .1, 0, 0));
    return { T, main: [K(0, p(.13)), K(1.0, p(.004)), K(1.4, p(0)), K(2.3, p(-mix(.04, .08, rand())).add(V((rand() - .5) * .1, 0, 0))), K(3.0, p(-.05)), key(3.35, { anchor: 'palm', at: p(-.05), f, n: over, shape }), key(4.0, { anchor: 'palm', at: away, f, n: over, shape: REST }), K(T, p(.13))], truth: { gesture: 'hold', begin: 1.3, end: 3.2 } };   // turning the hand over lets it go
  },
  stretch({ c, r, rand }) {
    const T = 4.4, far = mix(.09, .16, rand()), tilt = (rand() - .5) * .5, ax = V(1, tilt, (rand() - .5) * .3).normalize();
    const side = q => { const d = ax.clone().multiplyScalar(q), f = V(-q * .75, .1, .6).normalize(), n = V(-q * .5, -.7, -.4), K = (t, x, sh) => key(t, { anchor: 'pinch', at: c.clone().addScaledVector(d, x), f, n, shape: sh }); return [K(0, r + .16, REST), K(.8, r * .8, PREP), K(1.05, r * .75, PINCH), K(1.3, r * .75, PINCH), K(2.4, r * .75 + far, PINCH), K(2.8, r * .75 + far, PINCH), K(2.95, r * .75 + far + .01, PREP), K(4.0, r + .17, REST), K(T, r + .16, REST)]; };
    return { T, right: side(1), left: side(-1), truth: { gesture: 'stretch', begin: 1.3, end: 2.95 } };
  },
  throw({ c, r, rand, s }) {
    const whole = rand() < .4, f = V(-s * .7, .15, .6).normalize(), n = V(-s * .6, -.5, -.2).normalize(), d = V(-s * mix(-.4, 1, rand()), mix(.2, .8, rand()), mix(-.5, .7, rand())).normalize(), T = 3.0, speed = mix(1.0, 2.2, rand());
    const pre = whole ? PRE : PREP, on = whole ? GRAB : PINCH, an = whole ? 'palm' : 'pinch', g = whole ? c.clone().addScaledVector(n, -(r * .55 + .02)) : c.clone().addScaledVector(f, -r * .5), K = (t, at, sh, o) => key(t, { anchor: an, at, f, n, shape: sh, ...o });
    // one swing: the hand speeds up, the fingers open just after the fastest moment, and it slows down again
    const wind = g.clone().addScaledVector(d, -.07), T1 = mix(.3, .42, rand()), D = speed * T1 / 1.875, open = mix(.5, .58, rand()), swing = [];
    for (let i = 1; i <= 14; i++) { const u = i / 14, w = mj((u - open) / .22); swing.push(K(1.4 + u * T1, wind.clone().addScaledVector(d, D * mj(u)), { curl: on.curl.map((c, j) => mix(c, pre.curl[j], w)), spread: mix(on.spread, pre.spread, w), pinch: mix(on.pinch, pre.pinch, w) }, { linear: true })); }
    return { T, main: [K(0, g.clone().addScaledVector(f, -.22), REST), K(.7, g, pre), K(.95, g, on), K(1.1, g, on), K(1.4, wind, on), ...swing, K(2.8, g.clone().addScaledVector(f, -.22), REST), K(T, g.clone().addScaledVector(f, -.22), REST)], truth: { gesture: 'throw', begin: 1.4 + open * T1, dir: d, speed } };
  },
  callback({ c, rand, s, home }) {
    const up = rand() < .5, at = home.clone().add(V(s * mix(.05, .16, rand()), mix(-.08, .06, rand()), mix(-.12, -.02, rand()))), T = 3.2, f = up ? V(-s * .35, .15, .9).normalize() : V(-s * .1, 1, .1).normalize(), n = up ? V(0, 1, .1) : V(-s * .15, .05, 1);
    const K = (t, a, sh) => key(t, { anchor: 'palm', at: a, f, n, shape: sh }), low = at.clone().add(V(s * .08, -.13, -.1));
    return { T, main: [K(0, low, REST), K(.8, at, FLAT), K(2.2, at.clone().add(V(0, .01, 0)), FLAT), K(3.0, low, REST), K(T, low, REST)], truth: { gesture: 'call', begin: .9, away: true } };
  },
  wave({ c, r, rand, s }) {
    const T = 2.4, dir = rand() < .5 ? 1 : -1, y = (rand() - .5) * .05, f = V(-s * .15, .9, .25).normalize(), n = V(dir, 0, .25).normalize(), K = (t, x, sh, o) => key(t, { anchor: 'palm', at: c.clone().add(V(dir * x, y, -.01)), f, n, shape: sh, ...o }), v = mix(.22, .34, rand());
    return { T, main: [K(0, -.26, REST), K(.6, -.24, FLAT), K(.75, -.24, FLAT), K(.75 + v, .2, FLAT), K(1.5, .22, FLAT), K(1.9, .1, REST), { ...K(2.3, -.26, REST), at: c.clone().add(V(-dir * .26, y - .2, -.15)) }, K(T, -.26, REST)], truth: { gesture: 'wave', begin: .75, dir: V(dir, 0, 0) } };
  },
  clap({ c }) {
    const at = c.clone().add(V(0, .02, -.17)), side = q => { const f = V(-q * .15, .85, .5).normalize(), n = V(-q, 0, 0), K = (t, x) => key(t, { anchor: 'palm', at: at.clone().add(V(q * x, 0, 0)), f, n, shape: { ...FLAT, spread: .3 } }); return [K(0, .14), K(.5, .15), K(.62, .012), K(.68, .012), K(.95, .12), K(1.6, .14)]; };
    return { T: 1.6, right: side(1), left: side(-1), truth: { gesture: 'clap', begin: .62 } };
  },
  pass({ c, r, rand, s }) {   // a pointing or open hand crossing in front of, behind or through the ball
    const T = 2.6, way = ['front', 'behind', 'through'][rand() * 3 | 0], z = way === 'front' ? r + mix(.03, .1, rand()) : way === 'behind' ? -r - mix(.03, .08, rand()) : (rand() - .5) * r, y = mix(-.4, .5, rand()) * r, sh = rand() < .5 ? POINT : FLAT, f = V(-s * mix(.1, .5, rand()), mix(.4, .9, rand()), .35).normalize();
    const K = (t, x, dy = 0) => key(t, { anchor: 'tip', at: c.clone().add(V(s * x, y + dy, z)), f, n: V(-s * .2, .1, 1).normalize(), shape: sh });
    return { T, main: [K(0, r + .1, -.05), K(.9, r * .5), K(1.5, -r * .5), K(2.1, r * .6), K(T, r + .1, -.05)], truth: { gesture: null, way } };
  },
  spin({ c, r, rand, s }) {
    const T = 2.0, dir = rand() < .5 ? 1 : -1, z = r + .004, K = (t, x, dz) => key(t, { anchor: 'tip', at: c.clone().add(V(dir * x, .01, -(z + dz))), f: V(-s * .3, .35, .8).normalize(), n: V(0, -.8, .4), shape: { curl: [.6, .1, .15, .7, .8], spread: .1, pinch: 0 } });
    return { T, main: [K(0, -.17, .06), K(.6, -.12, .01), K(.86, .02, -.015), K(1.0, .11, .01), K(1.4, .14, .08), K(T, -.17, .08)], truth: { gesture: 'spin', begin: .65 } };
  },
  typing({ desk, rand, home, s }) {   // both hands over a keyboard under and in front of the hologram
    const T = 12, side = q => {
      const K = [], base = V(home.x + q * .085, desk + .03, home.z - .12); let t = 0; const f = V(-q * .3, -.22, .9).normalize(), n = V(0, -1, -.15);
      while (t < T - .3) { const far = rand() < .06, d = V((rand() - .5) * .05 + (far ? q * .1 : 0), 0, (rand() - .5) * .05), curl = [.3, 0, 0, 0, 0].map((x, i) => x || mix(.24, .4, rand())), hit = 1 + (rand() * 4 | 0); curl[hit] = .22; K.push(key(t, { anchor: 'wrist', at: base.clone().add(d), f, n, shape: { curl, spread: .35, pinch: 0 } })); t += far ? .5 : mix(.09, .2, rand()); }
      K.push({ ...K[0], t: T }); return K;
    };
    return { T, right: side(1), left: side(-1), truth: { gesture: null } };
  },
  drinking({ desk, rand, home, s }) {   // reach for a mug beside the hologram, sip, put it back, scratch
    const mug = V(home.x + s * mix(.17, .24, rand()), desk + .07, home.z + mix(-.06, .04, rand())), mouth = V(home.x + s * .04, desk + .38, home.z - .28), lap = V(home.x + s * .2, desk + .05, home.z - .25), T = 9;
    const wrap = { curl: [.38, .42, .44, .46, .5], spread: .15, pinch: 0 }, f = V(-s * .35, .05, .9).normalize(), n = V(-s * .95, 0, -.3), K = (t, at, sh, ff = f, nn = n) => key(t, { anchor: 'palm', at, f: ff, n: nn, shape: sh }), up = V(-s * .6, .55, .35).normalize();
    const cheek = mouth.clone().add(V(s * .07, .05, 0)), fs = V(-s * .3, .9, -.2).normalize(), ns = V(-s * .6, 0, -.8);
    return { T, main: [K(0, lap, REST), K(1, mug.clone().add(V(s * .04, 0, -.03)), PRE), K(1.3, mug, wrap), K(1.6, mug, wrap), K(2.6, mouth, wrap, up), K(3.6, mouth.clone().add(V(0, .02, 0)), wrap, up), K(4.7, mug, wrap), K(4.95, mug, PRE), K(5.6, lap, REST), K(6.4, cheek, REST, fs, ns), K(6.6, cheek.clone().add(V(0, -.015, 0)), REST, fs, ns), K(6.8, cheek, REST, fs, ns), K(7.0, cheek.clone().add(V(0, -.015, 0)), REST, fs, ns), K(7.9, lap, REST), K(T, lap, REST)], truth: { gesture: null } };
  },
};
export const SCRIPTS = Object.keys(plans);

const tmp = Array.from({ length: 21 }, () => V()), off = V(), offB = V();
function anchor(name, J, o) { if (name === 'tip') return o.copy(J[8]); if (name === 'pinch') return o.copy(J[4]).add(J[8]).multiplyScalar(.5); if (name === 'palm') return o.copy(J[0]).add(J[5]).add(J[9]).add(J[9]).add(J[13]).add(J[17]).divideScalar(6); return o.set(0, 0, 0); }

/** Same shape as createHands(ctx). opts: { noise 0|1, seed, side:'right'|'left', size, loop } default from the page URL. */
export function createSyntheticHands(ctx, script = 'poke', opts = {}) {
  const url = new URLSearchParams(globalThis.location?.search || ''), o = { noise: +(url.get('noise') ?? 0), seed: +(url.get('seed') ?? 1), side: url.get('side') || 'right', size: 1, loop: true, ...opts };
  if (script === 'none') return { list: [], update() {}, latency: 0, resultId: undefined };
  if (!plans[script]) { console.warn(`unknown hand script "${script}", using poke. Known: ${SCRIPTS.join(' ')}`); script = 'poke'; }
  const truthHands = { right: makeHand('syn-r', 'right'), left: makeHand('syn-l', 'left') }, tracks = createTracks(), rand = rng(o.seed * 7919 + 13), nr = rng(o.seed * 104729 + 7), gauss = () => Math.sqrt(-2 * Math.log(1 - nr())) * Math.cos(6.2832 * nr());
  const home = V(), centre = V(); const size = o.size * (1 + (rand() - .5) * .12), was = {}; let plan = null, t0 = 0, tries = 0, lastShot = -1, r = .11; const q = new Quaternion(), inv = new Matrix4(), queue = [], err = {};
  const bodyOf = () => { const b = ctx.host?.bodies; return b ? (b[0] ?? b.values?.().next?.().value) : ctx.body; };
  function begin(t) {
    const b = bodyOf(); home.copy(b?.home ?? ctx.room?.spot?.pos ?? b?.pos ?? V(0, -.05, -.5)); if (!b?.home && ctx.room?.spot?.mode === 'desk') home.y += .16;
    centre.copy(b?.pos ?? home); r = (b?.radius ?? .11) * (b?.scale?.x ?? b?.scale ?? 1);
    const s = o.side === 'right' ? 1 : -1; plan = plans[script]({ c: centre.clone(), home: home.clone(), r, desk: ctx.room?.desk?.y ?? home.y - .16, rand, s }); plan.t0 = t0 = t; plan.n = ++tries; plan.size = size;
    if (plan.main) plan[o.side] = plan.main;
    for (const q of ['right', 'left']) { if (plan[q]?.length && was[q]) plan[q][0] = { ...was[q], t: 0 }; was[q] = plan[q]?.at(-1); }   // no teleport between tries
    api.truth = { ...plan.truth, t0, T: plan.T, n: tries, c: centre.clone(), r };
  }
  function pose(h, keys, t, dt) {
    const p = sample(keys, t - t0), geo = h.apparent; p.size = plan.size; fk(p, geo, tmp);
    anchor(p.wa, tmp, off); anchor(p.wb, tmp, offB); off.lerp(offB, p.k);
    const w = t * 6.283, tr = .0005;                        // physiological tremor, 9 Hz
    off.x += tr * Math.sin(w * 9.1) + .0012 * Math.sin(w * .7); off.y += tr * Math.sin(w * 8.3 + 1) + .0012 * Math.sin(w * .9 + 2); off.z += .0012 * Math.sin(w * .6 + 4);
    const fresh = !h.present || dt <= 0; for (let i = 0; i < 21; i++) { tmp[i].sub(off).add(p.at); if (fresh) h.vel[i].set(0, 0, 0); else h.vel[i].subVectors(tmp[i], h.joints[i]).divideScalar(dt); h.joints[i].copy(tmp[i]); h.radii[i] = RADII[i] * plan.size; }
    h.size = plan.size; h.present = true; h.confidence = 1; h.age += dt; derive(h);
  }
  // what the tracker would say about the true hand: jitter + slow wander, worst along the view ray, common to the whole hand
  function shoot(t) {
    const cam = ctx.camera?.matrixWorld ?? new Matrix4(); inv.copy(cam).invert(); const dets = [];
    for (const side of ['right', 'left']) {
      const h = truthHands[side]; if (!h.present || !plan[side]) continue;
      const e = err[side] ??= { slow: new Float64Array(64), bias: gauss() * NOISE.size, drop: 0 }, a = Math.exp(-1 / NOISE.fps / NOISE.tau), b = Math.sqrt(1 - a * a);
      for (let i = 0; i < 64; i++) e.slow[i] = e.slow[i] * a + gauss() * b;
      if (e.drop > 0) { e.drop--; continue; } if (nr() < NOISE.drop) { e.drop = nr() * 3 | 0; continue; }
      const P = new Float32Array(63), z0 = -off.copy(h.palm.pos).applyMatrix4(inv).z, k = z0 / .5, dz = (gauss() * NOISE.depth + e.slow[63] * NOISE.depthSlow) * k * k;
      // slow depth errors are not separate for each joint: the whole hand is judged a little too tilted, and each finger a little too bent
      const c0 = offB.copy(h.palm.pos).applyMatrix4(inv), x0 = c0.x, y0 = c0.y;
      for (let i = 0; i < 21; i++) {
        off.copy(h.joints[i]).applyMatrix4(inv); const z = -off.z, f = i % 4 ? 1.15 : (i ? 1.5 : 1), fi = i ? (i - 1) / 4 | 0 : 0, seg = i ? (i - 1) % 4 / 3 : 0, g = (gauss() * NOISE.side + e.slow[i * 2] * NOISE.sideSlow) * f * k, g2 = (gauss() * NOISE.side + e.slow[i * 2 + 1] * NOISE.sideSlow) * f * k;
        const tilt = ((off.x - x0) * e.slow[60] + (off.y - y0) * e.slow[61]) * NOISE.tilt, zz = (z + dz + tilt + gauss() * NOISE.rel * f + e.slow[44 + fi] * seg * NOISE.relSlow) * (1 + e.bias * (o.noise > 1 ? 1 : 0)), m = zz / z;
        P[i * 3] = (off.x + g) * m; P[i * 3 + 1] = (off.y + g2) * m; P[i * 3 + 2] = -zz;
      }
      dets.push({ apparent: h.apparent, score: .95, P, size: 1 });
    }
    queue.push({ t, cam: cam.clone(), dets });
  }
  const api = {
    synthetic: true, script, list: [], latency: 0, truth: null, truthHands, tracks, get tries() { return tries; }, opts: o, done: false,
    update() {
      const t = ctx.t, dt = ctx.dt ?? 1 / 60; if (!plan) begin(t); else if (t - t0 >= plan.T) { if (!o.loop) { api.done = true; api.list.length = 0; return; } begin(t); }
      const L = []; for (const side of ['right', 'left']) if (plan[side]) { pose(truthHands[side], plan[side], t, dt); L.push(truthHands[side]); }
      if (!o.noise) { api.list = L; return; }
      api.latency = NOISE.latency * 1000; if (t - lastShot >= 1 / NOISE.fps - 1e-4) { shoot(t); lastShot = t; }
      while (queue.length && t - queue[0].t >= NOISE.latency) { const s = queue.shift(); tracks.measure(s.t, s.cam, s.dets, s.t); api.shown = s.t; }
      api.list = tracks.update(api.shown ?? t, dt);      // like the app: the picture on screen is the one this answer belongs to
    },
    dispose() {},
  };
  return api;
}
