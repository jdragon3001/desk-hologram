// The room's eyes. Gets small camera frames; learns the empty room, then gives live metric depth that is glued to it.
import { load, run, sizeFor, readFov } from './models.js';
import { understand } from './learn.js';
import { heightField } from './geometry.js';
const LIN = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; }), ROOT = LIN.map(Math.sqrt), clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const med = a => { const b = Float32Array.from(a).sort(); return b[b.length >> 1]; };
let cfg, rich, focal, fast, w = 0, h = 0, cv, g, first = null, gen = 0;
let L = null;                      // what is being collected while learning
let room = null;                   // { d, rgb(Uint8 rgba), root(sqrt-linear rgb), pitch, roll, fov, ... } at w x h
let F = null;                      // state at the fast model's size
let moved = 0, stillFor = 0, lastG = null, bumpN = 0, busyLearn = false;
const post = (m, t) => self.postMessage(m, t || []);
const read = bmp => { if (!cv || cv.width !== bmp.width || cv.height !== bmp.height) { cv = new OffscreenCanvas(w = bmp.width, h = bmp.height); g = cv.getContext('2d', { willReadFrequently: true }); L = null; room = null; F = null; } g.drawImage(bmp, 0, 0); bmp.close(); return g.getImageData(0, 0, w, h).data; };

let line = Promise.resolve(); self.onmessage = e => line = line.then(() => handle(e));      // strictly one after the other
const handle = async ({ data: m }) => {
  try {
    if (m.type === 'init') { cfg = m; const t = performance.now(); rich = await load(m.rich || 'moge'); fast = await load(m.fast || 'dav2', m.long);      // onnxruntime makes one session at a time
      post({ type: 'loaded', gpu: rich.gpu, ms: performance.now() - t }); }
    else if (m.type === 'relearn') { L = null; room = null; F = null; post({ type: 'state', state: 'learning', progress: 0 }); }
    else if (m.type === 'frame') { const t = performance.now(); if (m.lens) cfg.lens = m.lens; const px = read(m.bitmap); let r; if (!room || L) r = await learn(px, m); else r = await live(px, m); post({ type: 'done', id: m.id, ms: performance.now() - t, ...r }); }
  } catch (e) { post({ type: 'error', error: String(e?.stack || e) }); post({ type: 'done', id: m.id }); }
};

// ---------------------------------------------------------------- learning
const NEED = 18;
async function learn(px, m) {
  if (!L) { L = { f: [], last: -1, resets: 0 }; }
  const prev = L.f.at(-1); if (prev) { let q = 0, c = 0; for (let j = 0; j < px.length; j += 4 * 97) { c++; if (Math.abs(px[j + 1] - prev[j + 1]) > 26) q++; } if (q > .4 * c && L.resets < 60) { L.f = []; L.resets++; } }     // still being carried around
  if (m.t - L.last >= .07 || m.exact) { L.f.push(new Uint8ClampedArray(px)); L.last = m.t; }
  if (L.f.length === 1 && !L.early && !room) { L.early = true; const e = await build(L.f, true); send(e, true); }     // a first guess at once, so the hologram has a place
  const p = L.f.length / NEED; if (p < 1) { post({ type: 'state', state: room ? 'moved' : 'learning', progress: p * .8 }); return {}; }
  const e = await build(L.f, false); room = e; L = null; F = null; moved = 0; bumpN = 0; send(e, false); return {};
}
function median(fr) {      // per pixel and channel; also how restless each pixel was
  const n = fr.length, N = w * h, out = new Uint8ClampedArray(N * 4), sd = new Float32Array(N), a = new Uint8Array(n);
  for (let i = 0; i < N; i++) { const j = i * 4; let r = 0; for (let c = 0; c < 3; c++) { for (let k = 0; k < n; k++) { const v = fr[k][j + c]; let q = k; while (q > 0 && a[q - 1] > v) { a[q] = a[q - 1]; q--; } a[q] = v; } out[j + c] = a[n >> 1]; r = Math.max(r, a[(n * .84) | 0] - a[(n * .16) | 0]); } out[j + 3] = 255; sd[i] = r; }
  return { rgb: out, sd };
}
async function build(fr, quick) {
  const { rgb, sd } = quick ? { rgb: fr[0], sd: new Float32Array(w * h) } : median(fr), pic = new OffscreenCanvas(w, h); pic.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(rgb), w, h), 0, 0);
  const N = w * h, a = await run(rich, pic, w, h), maps = [a]; if (!quick) maps.push(await run(rich, pic, w, h, { flip: true }));
  const lens = cfg.fov ? { fov: cfg.fov } : a.solve ? await readFov(rich, maps, pic, w, h, cfg.lens, quick) : {}; if (lens.fov) for (const x of maps) x.solve?.(lens.fov);
  const fov = clamp(lens.fov ?? a.fov ?? 45, 25, 85), D = new Float32Array(a.d.length); for (let i = 0; i < D.length; i++) { let s = 0; for (const x of maps) s += Math.log(Math.max(.05, x.d[i])); D[i] = Math.exp(s / maps.length); }
  let d = sharpen(D, a.w, a.h, rgb); const col = new Float32Array(N * 3), root = new Float32Array(N * 3); for (let i = 0, j = 0, k = 0; i < N; i++, j += 4, k += 3) for (let c = 0; c < 3; c++) { col[k + c] = LIN[rgb[j + c]]; root[k + c] = ROOT[rgb[j + c]]; }
  const restless = new Uint8Array(N); let rs = 0; const usual = med(sd.filter((_, i) => i % 13 === 0)), lim = Math.max(22, usual * 3.2); if (!quick) for (let i = 0; i < N; i++) if (sd[i] > lim) { restless[i] = 1; rs++; }      // restless = far more than this camera's grain
  const tol = new Float32Array(N); for (let i = 0; i < N; i++) { const v = rgb[i * 4 + 1], q = Math.max(1, Math.min(sd[i], lim) / 2), e = (ROOT[Math.min(255, Math.round(v + q))] - ROOT[Math.max(0, Math.round(v - q))]) / 2; tol[i] = .0016 + 3 * (2.6 * e) ** 2; }     // squared colour distance that is still only grain
  const u = understand(d, w, h, fov, { col, skip: rs > .6 * N ? null : restless });
  return { ...u, d, rgb: new Uint8ClampedArray(rgb), root, col, restless, tol, camera: quick ? null : grain(fr, sd, col), lens: lens.m, stats: { rich: rich.id, scale: a.scale, restless: rs / N } };
}
// model map -> picture size; every pixel takes the depth of the side (near or far) its colour belongs to, never a mix of both
function sharpen(D, mw, mh, rgb) {
  const out = new Float32Array(w * h), kx = mw / w, ky = mh / h, g8 = new Float32Array(mw * mh * 3);
  for (let y = 0; y < mh; y++) for (let x = 0; x < mw; x++) { const j = (Math.min(h - 1, (y + .5) / ky | 0) * w + Math.min(w - 1, (x + .5) / kx | 0)) * 4, i = (y * mw + x) * 3; g8[i] = rgb[j]; g8[i + 1] = rgb[j + 1]; g8[i + 2] = rgb[j + 2]; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const X = (x + .5) * kx - .5, Y = (y + .5) * ky - .5, x0 = Math.round(X), y0 = Math.round(Y), j = (y * w + x) * 4; let lo = 1e9, hi = 0;
    for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { const v = D[clamp(y0 + b, 0, mh - 1) * mw + clamp(x0 + a, 0, mw - 1)]; if (v < lo) lo = v; if (v > hi) hi = v; }
    if (hi / lo < 1.06) { const a = clamp(Math.floor(X), 0, mw - 2), b = clamp(Math.floor(Y), 0, mh - 2), s = clamp(X - a, 0, 1), t = clamp(Y - b, 0, 1), q = b * mw + a; out[y * w + x] = (D[q] * (1 - s) + D[q + 1] * s) * (1 - t) + (D[q + mw] * (1 - s) + D[q + mw + 1] * s) * t; continue; }
    const mid = Math.sqrt(lo * hi); let wn = 0, wf = 0, sn = 0, sf = 0;
    for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) { const xx = clamp(x0 + a, 0, mw - 1), yy = clamp(y0 + b, 0, mh - 1), q = yy * mw + xx, v = D[q], c = q * 3, e = (g8[c] - rgb[j]) ** 2 + (g8[c + 1] - rgb[j + 1]) ** 2 + (g8[c + 2] - rgb[j + 2]) ** 2, W = Math.exp(-e / 700 - (a * a + b * b) / 7) + 1e-6; if (v < mid) { wn += W; sn += W * v; } else { wf += W; sf += W * v; } }
    out[y * w + x] = wn > wf ? sn / wn : sf / wf; }
  return out;
}
function grain(fr, sd, col) {      // sigma^2 = a + b*L in linear light at picture size, edge softness, black level
  const n = fr.length, B = 12, s = new Float64Array(B), c = new Float64Array(B), l = new Float64Array(B); let blacks = [];
  for (let i = 0; i < w * h; i += 7) { const j = i * 4, L0 = col[i * 3 + 1]; if (sd[i] > 16) continue; let m = 0, q = 0; for (const f of fr) { const v = LIN[f[j + 1]]; m += v; q += v * v; } m /= n; q = Math.max(0, q / n - m * m) * n / (n - 1); const b = Math.min(B - 1, Math.sqrt(L0) * B | 0); s[b] += q; l[b] += m; c[b]++; blacks.push(m); }
  let a0 = 0, sx = 0, sy = 0, xx = 0, xy = 0, W = 0; for (let b = 0; b < B - 1; b++) if (c[b] > 30) { const x = l[b] / c[b], y = s[b] / c[b], k = Math.min(c[b], 2000) / (y * y + 1e-9); W += k; sx += k * x; sy += k * y; xx += k * x * x; xy += k * x * y; }
  let bb = 0; if (W) { const D = W * xx - sx * sx; bb = D > 1e-12 ? Math.max(0, (W * xy - sx * sy) / D) : 0; a0 = Math.max(0, (sy - bb * sx) / W); } blacks.sort((a, b) => a - b); const up = cfg.up ?? 2, gain = Math.min(4, up * up * .75);   // averaging down to the small frame hid this much grain
  const e = []; for (let y = 4; y < h - 4; y += 2) for (let x = 4; x < w - 4; x++) { const q = k => col[(y * w + x + k) * 3 + 1], G = Math.abs(q(1) - q(-1)) / 2, C = Math.abs(q(4) - q(-4)); if (C > .12 && G > .02) e.push(C / G / 2.5066); } e.sort((a, b) => a - b); const sig = e.length > 40 ? e[e.length * .08 | 0] : .6;
  return { noise: { a: clamp(a0 * gain, 1e-7, 2e-3), b: clamp(bb * gain, 0, 2e-2) }, blur: clamp(Math.sqrt(Math.max(.05, sig * sig - .3)) * up, .3, 6), black: blacks[blacks.length * .01 | 0] ?? .01 };
}
function send(r, early) {
  const hf = heightField(r.d, r.k, r.desk ? r.desk.y : -.4), d = r.d.slice(), rgb = r.rgb.slice();
  post({ type: 'room', lens: r.lens, early, gen: ++gen, w, h, fov: r.fov, pitch: r.pitch, roll: r.roll, desk: r.desk, walls: r.walls, spot: r.spot, light: r.light, camera: r.camera, stats: r.stats, d, rgb, hf: { g: hf.g, n: hf.n, cell: hf.cell, half: hf.half } }, [d.buffer, rgb.buffer, hf.g.buffer]);
}

// ---------------------------------------------------------------- live
function prep(mw, mh) {            // the learned room at the fast model's size
  const n = mw * mh; F = { mw, mh, n, bd: new Float32Array(n), bc: new Float32Array(n * 3), z: new Float32Array(n), on: new Uint8Array(n), bad: new Uint8Array(n), tol: new Float32Array(n), cand: new Float32Array(n * 3), cz: new Float32Array(n), ct: new Float32Array(n), gain: [1, 1, 1], ab: null, t: 0, cur: new Float32Array(n * 3) }; refill();
}
function shrink(get, out) {         // area average from picture size to the model's size, the same way for the room and for every frame
  const { mw, mh, n } = F, c = F.count ??= new Float32Array(n), X = F.xi ??= Int32Array.from({ length: w }, (_, x) => Math.min(mw - 1, x * mw / w | 0)); c.fill(0); out.fill(0);
  for (let y = 0, i = 0; y < h; y++) { const r = Math.min(mh - 1, y * mh / h | 0) * mw; for (let x = 0; x < w; x++, i++) { const q = r + X[x]; c[q]++; get(i, q * 3); } } for (let q = 0; q < n; q++) { const k = 1 / (c[q] || 1); out[q * 3] *= k; out[q * 3 + 1] *= k; out[q * 3 + 2] *= k; }
}
function refill() { const { mw, mh, bc } = F, R = room.root; F.bg = null; shrink((i, q) => { i *= 3; bc[q] += R[i]; bc[q + 1] += R[i + 1]; bc[q + 2] += R[i + 2]; }, bc); for (let y = 0, i = 0; y < mh; y++) for (let x = 0; x < mw; x++, i++) { const k = Math.min(h - 1, (y + .5) * h / mh | 0) * w + Math.min(w - 1, (x + .5) * w / mw | 0); F.bd[i] = room.d[k]; F.bad[i] = room.restless[k]; F.tol[i] = room.tol[k]; } }

async function live(px, m) {
  const [mw, mh] = sizeFor(fast, w, h); if (!F || F.mw !== mw || F.mh !== mh) prep(mw, mh);
  const { n, bd, bc, on, z, cur } = F, dt = clamp(m.t - F.t, 0, .5), T0 = performance.now(); F.t = m.t;
  // colour now, at the model's size, in sqrt-linear
  shrink((i, q) => { i *= 4; cur[q] += ROOT[px[i]]; cur[q + 1] += ROOT[px[i + 1]]; cur[q + 2] += ROOT[px[i + 2]]; }, cur);
  // exposure and white balance drift: ratio over pixels that look like the room
  for (let c = 0; c < 3; c++) { const r = []; for (let i = c; i < n * 3; i += 3 * 23) { const b = bc[i]; if (b > .12 && b < .9 && !on[(i / 3) | 0]) r.push(cur[i] / b); } if (r.length > 60) F.gain[c] += (clamp(med(r), .5, 2) - F.gain[c]) * .35; }
  const G = F.gain, ch = new Uint8Array(n); let changed = 0;
  for (let i = 0, j = 0; i < n; i++, j += 3) { const x = i % mw; let e = 0; for (let c = 0; c < 3; c++) { const v = cur[j + c], q = bc[j + c] * G[c]; let lo = q, hi = q; if (x > 0) { const a = bc[j - 3 + c] * G[c]; lo = Math.min(lo, a); hi = Math.max(hi, a); } if (x < mw - 1) { const a = bc[j + 3 + c] * G[c]; lo = Math.min(lo, a); hi = Math.max(hi, a); } if (i >= mw) { const a = bc[j - mw * 3 + c] * G[c]; lo = Math.min(lo, a); hi = Math.max(hi, a); } if (i < n - mw) { const a = bc[j + mw * 3 + c] * G[c]; lo = Math.min(lo, a); hi = Math.max(hi, a); } const f = v < lo ? lo - v : v > hi ? v - hi : 0; e += f * f; } if (e > F.tol[i]) { ch[i] = 1; changed++; } }     // .04 in sqrt light
  const b = bump(m); if (b) { L = { f: [], last: -1, early: true, resets: 0 }; post({ type: 'state', state: 'moved', progress: 0 }); return { changed: changed / n }; }
  if (changed < .0006 * n && !F.any && !m.you) { F.quiet = true; return { quiet: true, gain: [...G], changed: changed / n }; }
  // ---- model, then glue it to the learned room
  const T1 = performance.now(), r = await run(fast, cv, w, h), T2 = performance.now(), v = r.d, D = r.kind === 'disparity' ? v : v.map(a => 1 / Math.max(a, 1e-3)), pts = [];
  for (let i = 3; i < n; i += 29) if (!ch[i] && !on[i] && !F.bad[i] && bd[i] < 6) pts.push(i);
  let ab = F.ab; if (pts.length > 120) { let wt = new Float32Array(pts.length).fill(1), a = 1, b = 0; for (let it = 0; it < 7; it++) { let S = 0, sx = 0, sy = 0, xx = 0, xy = 0; for (let k = 0; k < pts.length; k++) { const i = pts[k], X = D[i], Y = 1 / bd[i], q = wt[k] / (Y + .3); S += q; sx += q * X; sy += q * Y; xx += q * X * X; xy += q * X * Y; } const de = S * xx - sx * sx; if (Math.abs(de) < 1e-12) break; a = (S * xy - sx * sy) / de; b = (sy - a * sx) / S; const e = pts.map(i => Math.abs(a * D[i] + b - 1 / bd[i])), s = med(e) * 2 + 1e-4; for (let k = 0; k < e.length; k++) wt[k] = e[k] < s ? 1 : s / e[k]; } if (a > 0) ab = F.ab ? [F.ab[0] + (a - F.ab[0]) * .5, F.ab[1] + (b - F.ab[1]) * .5] : [a, b]; }
  if (!ab) return { gain: [...G], changed: changed / n }; F.ab = ab;
  // what the model gets wrong about this room, spread smoothly from the pixels where the truth is known
  const gw = 26, gh = Math.max(4, Math.round(gw * mh / mw)), sw = new Float32Array(gw * gh), sr = new Float32Array(gw * gh), raw = new Float32Array(n); for (let i = 0; i < n; i++) raw[i] = 1 / clamp(ab[0] * D[i] + ab[1], .1, 12);
  for (let y = 0; y < mh; y += 2) for (let x = 0; x < mw; x += 2) { const i = y * mw + x; if (ch[i] || on[i] || F.bad[i]) continue; const q = Math.min(gh - 1, y * gh / mh | 0) * gw + Math.min(gw - 1, x * gw / mw | 0); sw[q]++; sr[q] += clamp(Math.log(bd[i] / raw[i]), -.5, .5); }
  const full = (mw / gw) * (mh / gh) / 4; let R = new Float32Array(gw * gh); for (let i = 0; i < R.length; i++) R[i] = sw[i] ? sr[i] / sw[i] : 0; const R0 = R.slice(), keep = sw.map(a => clamp(a / full * 1.5, 0, 1));
  for (let it = 0; it < 60; it++) { const Q = new Float32Array(R.length); for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { const i = y * gw + x; let s = 0, k = 0; if (x) { s += R[i - 1]; k++; } if (x < gw - 1) { s += R[i + 1]; k++; } if (y) { s += R[i - gw]; k++; } if (y < gh - 1) { s += R[i + gw]; k++; } Q[i] = keep[i] * R0[i] + (1 - keep[i]) * s / k; } R = Q; }
  // ---- in front of the room? near + changed (or clearly near and joined to something that changed)
  const near = new Uint8Array(n), lz = new Float32Array(n); for (let y = 0, i = 0; y < mh; y++) { const fy = clamp((y + .5) * gh / mh - .5, 0, gh - 1.001), y0 = fy | 0, ty = fy - y0; for (let x = 0; x < mw; x++, i++) { const fx = clamp((x + .5) * gw / mw - .5, 0, gw - 1.001), x0 = fx | 0, tx = fx - x0, q = y0 * gw + x0, e = (R[q] * (1 - tx) + R[q + 1] * tx) * (1 - ty) + (R[q + gw] * (1 - tx) + R[q + gw + 1] * tx) * ty; lz[i] = raw[i] * Math.exp(e); } }
  if (m.you) { const relief = lz.slice(); post({ type: 'relief', relief, mw, mh }, [relief.buffer]); }
  // how far things stand out from the room is the model's weakest number: a tracked hand, whose size is known, sets that scale for everything in front
  const rate = []; let edge = 0; for (const p of m.hands || []) { edge = Math.max(edge, 1.05 / p[2]); const x = p[0] * mw | 0, y = p[1] * mh | 0, v = [], b = []; for (let q = -2; q <= 2; q++) for (let k = -2; k <= 2; k++) { const X = x + k, Y = y + q, i = Y * mw + X; if (X >= 0 && Y >= 0 && X < mw && Y < mh && ch[i]) { v.push(lz[i]); b.push(bd[i]); } } if (v.length < 9) continue; const Z = 1 / med(v), B = 1 / med(b), T = 1 / p[2]; if (Z > B * 1.04 && T > B * 1.08) rate.push(Math.log(clamp((T - B) / (Z - B), .4, 5))); }
  if (edge) F.edge = edge; if (rate.length > 1) F.out = F.out === undefined ? med(rate) : F.out + (med(rate) - F.out) * .15; const out = Math.exp(F.out ?? 0);
  for (let i = 0; i < n; i++) { const b = 1 / bd[i], e = 1 / lz[i] - b; if (e > 0 && out !== 1) lz[i] = 1 / (out < 1 ? b + e * out : Math.max(b + e, Math.min(b + e * out, edge || F.edge || 1e9))); const k = lz[i] / bd[i]; near[i] = k < (on[i] ? .975 : .95) ? (k < .86 ? 2 : 1) : k > 1.09 ? 3 : 0; }
  const now = new Uint8Array(n), stack = []; for (let i = 0; i < n; i++) if (ch[i] && near[i]) { now[i] = 1; if (near[i] < 3) stack.push(i); }      // 3 = something left and the place behind it shows: live depth at once, learned a second later
  let guard = n; while (stack.length && guard-- > 0) { const i = stack.pop(), x = i % mw, t = [x ? i - 1 : -1, x < mw - 1 ? i + 1 : -1, i - mw, i + mw]; for (const j of t) if (j >= 0 && j < n && !now[j] && near[j] === 2 && Math.abs(lz[j] - lz[i]) < .06 * lz[i]) { now[j] = 1; stack.push(j); } }
  // small specks out, then smooth in time
  let any = 0; const cov = new Uint8ClampedArray(n * 4), send = new Float32Array(n);
  for (let y = 0, i = 0; y < mh; y++) for (let x = 0; x < mw; x++, i++) { let s = 0, k = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const X = x + a, Y = y + b; if (X < 0 || Y < 0 || X >= mw || Y >= mh) continue; k++; s += now[Y * mw + X]; } const f = s / k; let o = f > .5 || (now[i] && f > .3); if (o) { const p = z[i]; z[i] = p > 0 && Math.abs(lz[i] - p) < .05 * p ? p + (lz[i] - p) * .4 : lz[i]; any++; } else z[i] = 0; on[i] = o ? 1 : 0; send[i] = o ? z[i] : bd[i]; const j = i * 4; cov[j] = clamp(cur[i * 3] * 255, 0, 255); cov[j + 1] = clamp(cur[i * 3 + 1] * 255, 0, 255); cov[j + 2] = clamp(cur[i * 3 + 2] * 255, 0, 255); cov[j + 3] = o ? (f > .99 ? 255 : 128) : 0; }
  F.any = any > .0004 * n; const healed = heal(ch, near, lz, dt);
  const T3 = performance.now(); post({ type: 'live', id: m.id, out, mw, mh, z: send, rgba: cov, gain: [...G], any: any / n, ab, ms: [T1 - T0, T2 - T1, T3 - T2] }, [send.buffer, cov.buffer]);
  return { changed: changed / n, healed };
}

// A pixel that has looked different but steady for long enough is the room now. Further away: something left, learn it fast. Nearer: something was put down, take our time.
function heal(ch, near, lz, dt) {
  const { n, mw, mh, cand, cz, ct, cur, bd } = F, now = []; for (let i = 0, j = 0; i < n; i++, j += 3) { if (!ch[i] && !F.bad[i]) { ct[i] = 0; continue; }
    const e = Math.abs(cand[j] - cur[j]) + Math.abs(cand[j + 1] - cur[j + 1]) + Math.abs(cand[j + 2] - cur[j + 2]); if (e > .03 + Math.sqrt(3 * F.tol[i]) * .58 || (cz[i] && Math.abs(lz[i] / cz[i] - 1) > .08)) { cand[j] = cur[j]; cand[j + 1] = cur[j + 1]; cand[j + 2] = cur[j + 2]; cz[i] = lz[i]; ct[i] = 0; continue; }
    ct[i] += dt; for (let c = 0; c < 3; c++) cand[j + c] += (cur[j + c] - cand[j + c]) * .1; cz[i] += (lz[i] - cz[i]) * .1; const need = F.bad[i] ? 1 : near[i] === 3 ? 1.2 : near[i] ? 30 : 4; if (ct[i] > need) now.push(i); }
  F.pend = now; F.wait = (F.wait ?? 0) + dt; if (now.length < 30 || F.wait < 1) return 0; F.wait = 0; let deep = 0; const mark = new Uint8Array(n); for (const i of now) mark[i] = 1;
  const G = F.gain; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = Math.min(mh - 1, y * mh / h | 0) * mw + Math.min(mw - 1, x * mw / w | 0); if (!mark[i]) continue; const q = y * w + x, a = q * 3; if (near[i]) { room.d[q] = cz[i]; deep++; } for (let c = 0; c < 3; c++) { room.root[a + c] = cand[i * 3 + c] / G[c]; room.rgb[q * 4 + c] = srgb(room.root[a + c] ** 2); } room.restless[q] = 0; }
  for (const i of now) { ct[i] = 0; F.on[i] = 0; F.z[i] = 0; } refill(); if (room.desk && deep) flat(room); send2(deep > 0); return now.length / n;
}
const srgb = l => 255 * (l <= .0031308 ? 12.92 * l : 1.055 * l ** (1 / 2.4) - .055);
function flat(r) { const k = r.k; for (let y = 0; y < h; y++) { for (let x = 0; x < w; x++) { const X = ((x + .5) / w * 2 - 1) * k.tx, Y0 = (1 - (y + .5) / h * 2) * k.ty, Y = X * k.sr + Y0 * k.cr, dy = Y * k.c + k.s; if (dy > -.02) continue; const z = r.desk.y / dy, v = r.d[y * w + x], tol = .009 + .011 * z; if (z < 3 && Math.abs(v - z) * -dy < tol) r.d[y * w + x] = z; } } }
function send2(deep) { const d = room.d.slice(), rgb = room.rgb.slice(), hf = deep ? heightField(room.d, room.k, room.desk ? room.desk.y : -.4) : null; post({ type: 'heal', w, h, d, rgb, hf: hf && { g: hf.g, n: hf.n, cell: hf.cell, half: hf.half } }, [d.buffer, rgb.buffer, ...(hf ? [hf.g.buffer] : [])]); }

// Was the laptop bumped? Compare picture structure block by block with the learned room; a person covers blocks, a bump shifts them all.
const BW = 128;
function gray(root, step) { const bh = Math.round(BW * h / w), o = new Float32Array(BW * bh); for (let y = 0; y < bh; y++) for (let x = 0; x < BW; x++) { let s = 0; const X = x * F.mw / BW, Y = y * F.mh / bh, kx = F.mw / BW, ky = F.mh / bh; let c = 0; for (let b = 0; b < ky; b++) for (let a = 0; a < kx; a++) { const i = (Math.min(F.mh - 1, Y + b | 0) * F.mw + Math.min(F.mw - 1, X + a | 0)) * 3; s += root[i + 1]; c++; } o[y * BW + x] = s / c; } return { o, bh }; }
function bump(m) {
  if ((bumpN = (bumpN + 1) % 4) && !m.exact) return false; const A = F.bg ??= gray(F.bc), B = gray(F.cur), bw = 16, R = 5, votes = new Map(); let same = 0, lost = 0, shifted = 0;
  const ncc = (x, y, dx, dy) => { let sa = 0, sb = 0, aa = 0, bb = 0, ab = 0, k = 0; for (let v = 0; v < bw; v++) for (let u = 0; u < bw; u++) { const a = A.o[(y + v) * BW + x + u], b = B.o[(y + v + dy) * BW + x + u + dx]; sa += a; sb += b; aa += a * a; bb += b * b; ab += a * b; k++; } const va = aa - sa * sa / k, vb = bb - sb * sb / k; return [(ab - sa * sb / k) / Math.sqrt(va * vb + 1e-9), va / k]; };
  for (let y = R; y + bw + R <= A.bh; y += 12) for (let x = R; x + bw + R <= BW; x += 14) { const [c0, va] = ncc(x, y, 0, 0); if (va < 2e-4) continue; if (c0 > .85) { same++; continue; } let bc = c0, bx = 0, by = 0; for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) { const c = ncc(x, y, dx, dy)[0]; if (c > bc) { bc = c; bx = dx; by = dy; } } if (bc > .85 && (bx || by)) { shifted++; const q = bx * 100 + by; for (const e of [0, 1, -1, 100, -100]) votes.set(q + e, (votes.get(q + e) ?? 0) + 1); } else lost++; }
  const top = Math.max(0, ...votes.values()), bad = (top >= 3 && top > same * 1.2 && top >= shifted * .6) || (same === 0 && lost + shifted >= 6); F.bump = { same, lost, shifted, top }; moved = bad ? moved + 1 : 0; return moved >= 4;
}
