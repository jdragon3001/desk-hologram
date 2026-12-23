// From noisy per-frame hands to steady hands at display time: matching hands between frames, left/right voting,
// adaptive g-h filtering (no lag at constant speed), prediction, and coasting through 1-3 lost frames.
// Filtering runs in camera rays: sideways motion is known well, depth badly, so each gets its own strength.
import { Matrix4, Vector3 } from 'three';
import { makeHand, derive, RADII } from './model.js';

export const TUNE = {
  side: .0016,        // expected sideways noise, tangent units (about 1 px of 640)
  depth: .012,        // expected noise of the whole hand's depth, fraction of the distance
  rel: .0035,         // expected noise of a joint's depth relative to the hand, metres
  trendK: .5, trend0: .35, trendW: .8,   // depth: how fast a one-sided error is believed to be a movement
  leap: .07,          // one picture may not surprise the depth by more than this, metres: no hand does that, the tracker does
  coast: .13, gone: .26,          // seconds without a measurement: predict, then hold still, then drop
  maxLead: .11, blend: .022,
};
const N = 64, ROOT = 63;       // 21 joints x (x/z, y/z, z - zRoot) + log(zRoot)
const inv = new Matrix4(), w = new Vector3(), vw = new Vector3();

class Track {
  constructor(id) {
    this.x = new Float64Array(N); this.v = new Float64Array(N); this.err = new Float64Array(N); this.r = new Float64Array(N); this.g = new Float64Array(N);
    this.m = new Float64Array(N); this.t = -1; this.t0 = 0; this.votes = 0; this.id = id; this.n = 0; this.gone = TUNE.gone; this.pose = new Matrix4(); this.hand = makeHand(id, 'right'); this.score = 0;
  }
  channels(P) { // P: 63 camera-space metres, z negative forward
    const m = this.m; let z = 0; for (const i of [0, 5, 9, 13, 17]) z -= P[i * 3 + 2] / 5;
    z = Math.max(z, .05); m[ROOT] = Math.log(z);
    for (let i = 0; i < 21; i++) { const d = Math.max(.05, -P[i * 3 + 2]); m[i * 3] = P[i * 3] / d; m[i * 3 + 1] = P[i * 3 + 1] / d; m[i * 3 + 2] = d - z; }
    return m;
  }
  measure(t, P, tShow, quality) {
    const m = this.channels(P), first = this.t < 0, dt = Math.min(Math.max(.2, this.gone / 2), Math.max(.004, t - this.t));
    if (first) { this.x.set(m); this.v.fill(0); this.err.fill(0); this.g.fill(0); this.t0 = t; }
    else {
      const before = this.lead(tShow), px = this.x, v = this.v;
      const old = this.scratch ??= new Float64Array(N); for (let i = 0; i < N; i++) old[i] = px[i] + v[i] * before + this.err[i] * this.fade(tShow);
      const loose = 1 / Math.max(.35, quality), k = Math.min(1.6, dt * 30);
      for (let i = 0; i < N; i++) {
        const sig = (i === ROOT ? TUNE.depth : i % 3 === 2 ? TUNE.rel : TUNE.side) * loose;
        const pred = px[i] + v[i] * dt; let e = m[i] - pred; if (i === ROOT) { const most = TUNE.leap * k / Math.exp(pred); e = Math.max(-most, Math.min(most, e)); } const a = Math.abs(e) / sig;
        // smoothed surprise decides between steady and quick
        this.r[i] += (Math.min(a, 6) - this.r[i]) * .45; let s = Math.min(1, Math.max(0, (Math.max(this.r[i], a * .6) - .9) / 2.6));
        if (i % 3 === 2 || i === ROOT) { this.g[i] += (Math.max(-3, Math.min(3, e / sig)) - this.g[i]) * TUNE.trendK; s = Math.max(s, Math.min(1, Math.max(0, (Math.abs(this.g[i]) - TUNE.trend0) / TUNE.trendW))); }   // errors that keep one sign are a movement in depth, not jitter
        const slow = i === ROOT ? .86 : i % 3 === 2 ? .82 : .66, quick = i === ROOT ? .52 : i % 3 === 2 ? .5 : .22;
        const th = Math.pow(slow + (quick - slow) * s, k), g = 1 - th * th, h = (1 - th) * (1 - th);
        px[i] = pred + g * e; v[i] += h * e / dt;
      }
      const after = this.leadAt(t, tShow); for (let i = 0; i < N; i++) this.err[i] = old[i] - (px[i] + v[i] * after); this.tErr = tShow;
    }
    this.t = t; this.n++;
  }
  leadAt(t, tShow) { const l = Math.max(0, tShow - t), c = TUNE.maxLead; return l < c * .6 ? l : c * .6 + (c * .4) * (1 - Math.exp(-(l - c * .6) / (c * .4))); }   // ease to a stop
  lead(tShow) { return this.leadAt(this.t, tShow); }
  fade(tShow) { return this.tErr === undefined ? 0 : Math.exp(-(tShow - this.tErr) / TUNE.blend); }
  write(tShow, dt) {
    const h = this.hand, l = this.lead(tShow), f = this.fade(tShow), x = this.x, v = this.v, e = this.err, g = i => x[i] + v[i] * l + e[i] * f;
    const z0 = Math.exp(g(ROOT)), vz0 = v[ROOT] * z0, lost = tShow - this.t, live = lost > TUNE.coast ? Math.max(0, 1 - (lost - TUNE.coast) / .1) : 1;
    const p = this.pose.elements;
    for (let i = 0; i < 21; i++) {
      const a = g(i * 3), b = g(i * 3 + 1), z = z0 + g(i * 3 + 2), va = v[i * 3], vb = v[i * 3 + 1], vz = vz0 + v[i * 3 + 2];
      h.joints[i].set(a * z, b * z, -z).applyMatrix4(this.pose);
      const X = (va * z + a * vz) * live, Y = (vb * z + b * vz) * live, Z = -vz * live;
      h.vel[i].set(p[0] * X + p[4] * Y + p[8] * Z, p[1] * X + p[5] * Y + p[9] * Z, p[2] * X + p[6] * Y + p[10] * Z);
      h.radii[i] = RADII[i] * h.size;
    }
    h.age = tShow - this.t0; h.lost = lost; h.confidence = this.score * (lost < TUNE.coast ? 1 : Math.max(0, 1 - (lost - TUNE.coast) / (this.gone - TUNE.coast)));
    (h.eye ??= new Vector3()).setFromMatrixPosition(this.pose); h.present = this.n >= 2 && lost < this.gone; derive(h);
  }
}

export function createTracks({ mirrored = true } = {}) {
  let next = 1, tracks = []; const list = [];
  const c = new Vector3(), centre = P => { c.set(0, 0, 0); for (const i of [0, 5, 9, 17]) { c.x += P[i * 3] / -P[i * 3 + 2] / 4; c.y += P[i * 3 + 1] / -P[i * 3 + 2] / 4; c.z += -P[i * 3 + 2] / 4; } return c; };
  const span = P => Math.hypot(P[27] / -P[29] - P[0] / -P[2], P[28] / -P[29] - P[1] / -P[2]);
  return {
    list, gone: TUNE.gone,      // longer when answers come slowly, or a hand would be dropped before its second sighting
    get tracks() { return tracks; },
    /** t: capture time. cam: camera.matrixWorld at capture. dets: [{ apparent:'left'|'right', score, P:Float32Array(63) camera space, size }] */
    measure(t, cam, dets, tShow) {
      // the same hand found twice: keep the surer one
      for (let i = 0; i < dets.length; i++) for (let j = i + 1; j < dets.length; j++) {
        const a = dets[i], b = dets[j]; if (!a.P || !b.P) continue; const ca = centre(a.P).clone(), cb = centre(b.P), s = span(a.P);
        let d = 0; for (const k of [0, 4, 8, 12, 20]) d += Math.hypot(a.P[k * 3] / a.P[k * 3 + 2] - b.P[k * 3] / b.P[k * 3 + 2], a.P[k * 3 + 1] / a.P[k * 3 + 2] - b.P[k * 3 + 1] / b.P[k * 3 + 2]) / 5;
        if (Math.hypot(ca.x - cb.x, ca.y - cb.y) < .3 * s && d < .35 * s) (a.score + (a.zoomed ? .2 : 0) < b.score + (b.zoomed ? .2 : 0) ? a : b).P = null;   // the enlarged view sees more; keep to it
      }
      dets = dets.filter(d => d.P);
      const pairs = [];
      for (const k of tracks) for (const d of dets) {
        const q = centre(d.P), l = Math.min(.12, t - k.t), r = [0, 5, 9, 17]; let x = 0, y = 0;
        for (const i of r) { x += (k.x[i * 3] + k.v[i * 3] * l) / 4; y += (k.x[i * 3 + 1] + k.v[i * 3 + 1] * l) / 4; }
        const s = Math.max(.12, span(d.P)), z = Math.exp(k.x[ROOT]);
        let cost = Math.hypot(q.x - x, q.y - y) / s + Math.abs(Math.log(q.z / z)) * 1.2;
        if (Math.abs(k.votes) > 1.5 && (k.votes > 0 ? 'right' : 'left') !== d.apparent) cost += .55 * Math.min(1, d.score);
        if (cost < 2.4) pairs.push([cost, k, d]);
      }
      pairs.sort((a, b) => a[0] - b[0]); const usedK = new Set(), usedD = new Set();
      for (const [, k, d] of pairs) if (!usedK.has(k) && !usedD.has(d)) { usedK.add(k); usedD.add(d); this.put(k, d, t, cam, tShow); }
      for (const d of dets) if (!usedD.has(d)) { const k = new Track(next++); tracks.push(k); this.put(k, d, t, cam, tShow); }
      // both hands cannot be the same hand: the weaker claim gives way
      const live = tracks.filter(k => tShow - k.t < this.gone);
      if (live.length === 2 && live[0].apparent === live[1].apparent) { const [a, b] = Math.abs(live[0].votes) >= Math.abs(live[1].votes) ? live : [live[1], live[0]]; if (Math.abs(b.votes) < Math.abs(a.votes) * .8) this.side(b, a.apparent === 'right' ? 'left' : 'right'); }
    },
    side(k, apparent) { k.apparent = apparent; k.hand.apparent = apparent; k.hand.side = mirrored ? (apparent === 'right' ? 'left' : 'right') : apparent; },
    put(k, d, t, cam, tShow) {
      k.votes = Math.max(-8, Math.min(8, k.votes + (d.apparent === 'right' ? 1 : -1) * (d.score - .4)));
      if (!k.apparent || Math.abs(k.votes) > 1.2) this.side(k, k.apparent && Math.abs(k.votes) <= 1.2 ? k.apparent : k.votes > 0 ? 'right' : 'left');
      k.gone = this.gone; k.pose.copy(cam); k.score = d.score; k.hand.size = d.size || 1; k.measure(t, d.P, tShow, d.quality ?? 1);
    },
    update(tShow, dt) {
      tracks = tracks.filter(k => tShow - k.t < this.gone + .1); list.length = 0;
      for (const k of tracks) { k.gone = this.gone; k.write(tShow, dt); if (k.hand.present) list.push(k.hand); }
      return list;
    },
    reset() { tracks = []; list.length = 0; },
  };
}
