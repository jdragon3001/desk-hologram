// Depth models through onnxruntime-web, inside a worker. Each run returns top-left-first maps.
import * as ort from '/node_modules/onnxruntime-web/dist/ort.webgpu.min.mjs';
ort.env.wasm.wasmPaths = '/node_modules/onnxruntime-web/dist/'; ort.env.wasm.numThreads = 1; ort.env.logLevel = 'error';
const IMAGENET = [[.485, .456, .406], [.229, .224, .225]], HALF = [[.5, .5, .5], [.5, .5, .5]], NONE = [[0, 0, 0], [1, 1, 1]];
// long = longer side in pixels; sizes are rounded to 14 where the model wants it, and keep the picture's shape
export const MODELS = {
  dav2: { file: 'dav2s_fp16', long: 518, norm: IMAGENET, out: 'disparity' },
  da3: { file: 'da3s_fp16', long: 574, norm: IMAGENET, out: 'depth', rank: 5 },
  indoor: { file: 'dav2s_indoor_fp16', long: 574, norm: IMAGENET, out: 'metric' },
  moge: { file: 'moge2s_fp16', size: [560, 420], norm: NONE, out: 'points' },
  dp2: { file: 'dp2s_fp16', size: [672, 384], norm: HALF, out: 'metric', focal: true },
  dp2focal: { file: 'dp2focal_fp16', size: [672, 384], norm: HALF, out: 'focal' },
};
export async function load(id, long) {
  const m = { ...MODELS[id], id }; if (long) m.long = long;
  const buf = await (await fetch(`/vendor/models/${m.file}.onnx`)).arrayBuffer(), gpu = !!self.navigator?.gpu;
  m.s = await ort.InferenceSession.create(buf, { executionProviders: gpu ? ['webgpu'] : ['wasm'], graphOptimizationLevel: 'all' }); m.gpu = gpu; m.name = m.s.inputNames[0]; return m;
}
export function sizeFor(m, w, h) { if (m.size) return m.size; const k = m.long / Math.max(w, h); return [Math.round(w * k / 14) * 14, Math.round(h * k / 14) * 14]; }
let cv = null, g = null, f = null;
// src: anything drawable. Fixed-shape models get the picture letterboxed (grey bars), and the bars are cut off again.
export async function run(m, src, w, h, { fov, flip = false, pad = 'grey' } = {}) {
  const [W, H] = sizeFor(m, w, h); if (!cv || cv.width !== W || cv.height !== H) { cv = new OffscreenCanvas(W, H); g = cv.getContext('2d', { willReadFrequently: true }); f = new Float32Array(W * H * 3); }
  let iw = W, ih = H, x0 = 0, y0 = 0; if (m.size) { const k = Math.min(W / w, H / h); iw = Math.round(w * k); ih = Math.round(h * k); x0 = (W - iw) >> 1; y0 = (H - ih) >> 1; g.fillStyle = pad === 'black' ? '#000' : pad === 'white' ? '#fff' : '#777'; g.fillRect(0, 0, W, H); }
  g.imageSmoothingQuality = 'high'; g.setTransform(flip ? -1 : 1, 0, 0, 1, flip ? W : 0, 0); g.drawImage(src, x0, y0, iw, ih);
  if (pad === 'mirror') { if (y0) for (const e of [y0, y0 + ih]) { g.save(); g.translate(0, 2 * e); g.scale(1, -1); g.drawImage(src, x0, y0, iw, ih); g.restore(); } g.drawImage(src, x0, y0, iw, ih); }
  g.setTransform(1, 0, 0, 1, 0, 0);
  const px = g.getImageData(0, 0, W, H).data, n = W * H, [M, S] = m.norm, L = [0, 1, 2].map(c => { const t = new Float32Array(256); for (let i = 0; i < 256; i++) t[i] = (i / 255 - M[c]) / S[c]; return t; });
  for (let i = 0, j = 0; i < n; i++, j += 4) { f[i] = L[0][px[j]]; f[n + i] = L[1][px[j + 1]]; f[2 * n + i] = L[2][px[j + 2]]; }
  const feeds = { [m.name]: new ort.Tensor('float32', f, m.rank === 5 ? [1, 1, 3, H, W] : [1, 3, H, W]) }; if (m.focal) feeds.f_px = new ort.Tensor('float32', Float32Array.of(ih / 2 / Math.tan((fov ?? 55) * Math.PI / 360)), [1]);
  const r = await m.s.run(feeds), get = async o => { const d = await o.getData(); return d; }, out = { kind: m.out, px, W, H };
  if (m.out === 'focal') { out.fov = 2 * Math.atan(ih / 2 / (await get(r.f_px))[0]) * 180 / Math.PI; return out; }
  if (m.out === 'points') { const p = await get(r.points), nn = await get(r.normal), mk = await get(r.mask), s = (await get(r.metric_scale))[0], [, oh, ow] = r.points.dims, kx = ow / W, ky = oh / H, X0 = Math.round(x0 * kx), Y0 = Math.round(y0 * ky), w2 = Math.round(iw * kx), h2 = Math.round(ih * ky);
    const q = new Float32Array(w2 * h2 * 3), nm = new Float32Array(w2 * h2 * 3); for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) { const a = ((y + Y0) * ow + (flip ? ow - 1 - x - X0 : x + X0)) * 3, b = (y * w2 + x) * 3, e = flip ? -1 : 1; q[b] = p[a] * e; q[b + 1] = p[a + 1]; q[b + 2] = p[a + 2]; nm[b] = nn[a] * e; nm[b + 1] = nn[a + 1]; nm[b + 2] = nn[a + 2]; }
    out.w = w2; out.h = h2; out.d = new Float32Array(w2 * h2); out.scale = s;
    out.solve = known => { const c = recover(q, w2, h2, known); for (let i = 0; i < w2 * h2; i++) out.d[i] = Math.max(.05, (q[i * 3 + 2] + c.shift) * s); out.fov = c.fov; out.shift = c.shift; out.err = c.err; return out; }; out.solve(fov); out.normal = nm; return out; }
  const o = r.depth_meters ?? r.predicted_depth, D = await get(o), oh = o.dims.at(-2), ow = o.dims.at(-1), kx = ow / W, ky = oh / H, X0 = Math.round(x0 * kx), Y0 = Math.round(y0 * ky), w2 = Math.round(iw * kx), h2 = Math.round(ih * ky), d = new Float32Array(w2 * h2);
  for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) d[y * w2 + x] = D[(y + Y0) * ow + (flip ? ow - 1 - x - X0 : x + X0)];
  if (r.intrinsics) out.fov = 2 * Math.atan(H / 2 / (await get(r.intrinsics))[4]) * 180 / Math.PI; out.d = d; out.w = w2; out.h = h2; for (const v of Object.values(r)) v.dispose?.(); return out;
}
// MoGe points are right up to a shift along z: find shift and focal so that every point falls on its own pixel (centre of the picture = optical axis).
// known: the vertical field of view, when it is already known; then only the shift is searched.
export function recover(q, w, h, known) {
  const X = [], Y = [], Z = [], U = [], V = []; for (let y = 3; y < h; y += 7) for (let x = 3; x < w; x += 7) { const i = (y * w + x) * 3; if (!Number.isFinite(q[i + 2])) continue; X.push(q[i]); Y.push(q[i + 1]); Z.push(q[i + 2]); U.push((x + .5) / w * 2 - 1); V.push(((y + .5) / h * 2 - 1) * h / w); }
  const zs = [...Z].sort((a, b) => a - b), z0 = zs[zs.length * .02 | 0], med = zs[zs.length >> 1], n = X.length;
  const at = s => { let a = 0, b = 0; for (let i = 0; i < n; i++) { const k = 1 / Math.max(1e-3, Z[i] + s), x = X[i] * k, y = Y[i] * k; a += x * U[i] + y * V[i]; b += x * x + y * y; } const f = known ? h / w / Math.tan(known * Math.PI / 360) : a / b; let e = 0; for (let i = 0; i < n; i++) { const k = f / Math.max(1e-3, Z[i] + s); e += Math.min(.02, (X[i] * k - U[i]) ** 2 + (Y[i] * k - V[i]) ** 2); } return [e / n, f]; };
  let lo = -z0 + .02 * med, hi = 4 * med, best = 0, be = 1e9; for (let i = 0; i <= 60; i++) { const s = lo + (hi - lo) * (i / 60) ** 2, e = at(s)[0]; if (e < be) { be = e; best = i; } }
  let a = lo + (hi - lo) * (Math.max(0, best - 1) / 60) ** 2, b = lo + (hi - lo) * (Math.min(60, best + 1) / 60) ** 2; for (let i = 0; i < 40; i++) { const c = a + (b - a) * .382, d = a + (b - a) * .618; if (at(c)[0] < at(d)[0]) b = d; else a = c; }
  const s = (a + b) / 2, [err, f] = at(s); return { shift: s, fov: 2 * Math.atan(h / w / f) * 180 / Math.PI, err: Math.sqrt(err) };
}
// The field of view from three looks: the whole picture (maps: runs already made), the middle cut out in 4:3, and a wide picture squeezed to 4:3. One look is
// 5-25% off and each errs its own way; the mean was best on 10 real photos (research/room-depth.md). lens = { m, w }: what is believed already
// (log of tan(half), weight 1/sigma^2). Returns { fov, m } (m: this picture's own reading).
export const SIGMA = .12;
export async function readFov(m, maps, src, w, h, lens, quick) {
  const a = w / h, ch = a > 4 / 3 ? h : w * .75, cw = ch * 4 / 3, c = new OffscreenCanvas(640, 480), x = c.getContext('2d'), T = Math.PI / 360, L = v => Math.log(Math.tan(v * T)), seen = [maps.reduce((p, q) => p + L(q.fov), 0) / maps.length]; x.imageSmoothingQuality = 'high';
  if (!quick) { x.drawImage(src, (w - cw) / 2, (h - ch) / 2, cw, ch, 0, 0, 640, 480); seen.push(L((await run(m, c, 640, 480)).fov) + Math.log(h / ch)); }
  if (!quick && a > 1.4 && a < 2) { x.drawImage(src, 0, 0, 640, 480); seen.push(L((await run(m, c, 640, 480)).fov)); }
  const own = seen.reduce((p, q) => p + q, 0) / seen.length, k = 1 / SIGMA ** 2, B = lens?.w ? lens : { m: 0, w: 0 }; return { fov: Math.atan(Math.exp((own * k + B.m * B.w) / (k + B.w))) / T, m: own };
}
