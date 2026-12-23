// What a depth map means: gravity, desk, walls, a good spot, the light. Pure code (worker and Node checks). View space: x right, y up, z towards the viewer.
import { camOf, rayDir, toWorld, hull, norm, dot, cross } from './geometry.js';
const R = Math.PI / 180, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), step = (x, a, b) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const upOf = (p, r) => { const c = Math.cos(p), s = -Math.sin(p); return [c * Math.sin(r), c * Math.cos(r), s]; };            // world up seen from the camera
export const poseOf = u => ({ pitch: Math.asin(clamp(-u[2], -1, 1)), roll: Math.atan2(u[0], u[1]) });

// view-space normals on every `st`-th pixel; the side with the smaller depth step wins, so edges stay clean
export function normals(d, w, h, fov, r = 4, st = 2) {
  const ty = Math.tan(fov * R / 2), tx = ty * w / h, W = Math.floor(w / st), H = Math.floor(h / st), n = new Float32Array(W * H * 3), P = (x, y, o) => { const z = d[y * w + x]; o[0] = ((x + .5) / w * 2 - 1) * tx * z; o[1] = (1 - (y + .5) / h * 2) * ty * z; o[2] = -z; };
  const c = [0, 0, 0], a = [0, 0, 0], b = [0, 0, 0];
  for (let Y = 0; Y < H; Y++) for (let X = 0; X < W; X++) { const x = clamp(X * st, r, w - 1 - r), y = clamp(Y * st, r, h - 1 - r), z = d[y * w + x];
    P(x, y, c); const l = Math.abs(d[y * w + x - r] - z) < Math.abs(d[y * w + x + r] - z), t = Math.abs(d[(y - r) * w + x] - z) < Math.abs(d[(y + r) * w + x] - z);
    P(l ? x - r : x + r, y, a); P(x, t ? y - r : y + r, b); const s = l ? -1 : 1, q = t ? 1 : -1;
    const ax = (a[0] - c[0]) * s, ay = (a[1] - c[1]) * s, az = (a[2] - c[2]) * s, bx = (b[0] - c[0]) * q, by = (b[1] - c[1]) * q, bz = (b[2] - c[2]) * q;
    let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const L = Math.hypot(nx, ny, nz) || 1, i = (Y * W + X) * 3; n[i] = nx / L; n[i + 1] = ny / L; n[i + 2] = nz / L; }
  return { n, W, H, st };
}

function gravity(N, wt) {
  // directions binned on a cube-ish grid, then every pose is scored: floors and desks along up, walls across it
  const bins = new Map(), { n } = N; for (let i = 0, j = 0; i < wt.length; i++, j += 3) { if (!wt[i]) continue; const k = Math.round(n[j] * 16) * 10000 + Math.round(n[j + 1] * 16) * 100 + Math.round(n[j + 2] * 16); let b = bins.get(k); if (!b) bins.set(k, b = [0, 0, 0, 0]); b[0] += n[j] * wt[i]; b[1] += n[j + 1] * wt[i]; b[2] += n[j + 2] * wt[i]; b[3] += wt[i]; }
  const B = [...bins.values()].map(b => [...norm(b), b[3]]); let tot = 0; for (const b of B) tot += b[3];
  const score = (u, k = 1) => { let s = 0; for (const b of B) { const c = b[0] * u[0] + b[1] * u[1] + b[2] * u[2]; s += b[3] * (c > 0 ? step(c, 1 - .05 * k, 1 - .004 * k) : .6 * step(-c, 1 - .05 * k, 1 - .004 * k)) + b[3] * .5 * (1 - step(Math.abs(c), .06 * k, .2 * k)); } return s / tot; };
  let best = null, bs = -1; for (let p = -84; p <= 44; p += 4) for (let r = -20; r <= 20; r += 4) { const u = upOf(p * R, r * R), s = score(u) * Math.exp(-.5 * (r / 14) ** 2 - .5 * ((p + 10) / 45) ** 2); if (s > bs) { bs = s; best = u; } }
  for (const a of [14, 9, 6, 5]) { const ca = Math.cos(a * R), sa = Math.sin(a * R), A = [0, 0, 0, 0, 0, 0]; let W = 1e-9;
    for (const b of B) { const c = dot(b, best), v = Math.abs(c) > ca ? 1 : Math.abs(c) < sa ? -.7 : 0; if (!v) continue; const g = b[3] * v; W += b[3]; A[0] += g * b[0] * b[0]; A[1] += g * b[0] * b[1]; A[2] += g * b[0] * b[2]; A[3] += g * b[1] * b[1]; A[4] += g * b[1] * b[2]; A[5] += g * b[2] * b[2]; }
    let u = best; for (let i = 0; i < 40; i++) u = norm([(A[0] / W + 1) * u[0] + A[1] / W * u[1] + A[2] / W * u[2], A[1] / W * u[0] + (A[3] / W + 1) * u[1] + A[4] / W * u[2], A[2] / W * u[0] + A[4] / W * u[1] + (A[5] / W + 1) * u[2]]); if (dot(u, best) > .94) best = u; }
  return { up: best, score: score(best) };
}
// weighted plane through points: normal n, offset h (n·p = h); smallest axis of the spread, by inverse power steps on the 3x3 covariance
function plane(P, wt, n0) {
  let W = 0, m = [0, 0, 0]; for (let i = 0; i < wt.length; i++) { const w = wt[i]; W += w; for (let k = 0; k < 3; k++) m[k] += w * P[i * 3 + k]; } if (W <= 0) return null; m = m.map(v => v / W);
  const C = [0, 0, 0, 0, 0, 0]; for (let i = 0; i < wt.length; i++) { const w = wt[i], x = P[i * 3] - m[0], y = P[i * 3 + 1] - m[1], z = P[i * 3 + 2] - m[2]; C[0] += w * x * x; C[1] += w * x * y; C[2] += w * x * z; C[3] += w * y * y; C[4] += w * y * z; C[5] += w * z * z; }
  const t = (C[0] + C[3] + C[5]) * 1e-7 + 1e-12, a = C[0] + t, b = C[1], c = C[2], d = C[3] + t, e = C[4], f = C[5] + t, I = [d * f - e * e, c * e - b * f, b * e - c * d, a * f - c * c, b * c - a * e, a * d - b * b];
  let n = n0; for (let i = 0; i < 30; i++) n = norm([I[0] * n[0] + I[1] * n[1] + I[2] * n[2], I[1] * n[0] + I[3] * n[1] + I[4] * n[2], I[2] * n[0] + I[4] * n[1] + I[5] * n[2]]);
  if (dot(n, n0) < 0) n = n.map(v => -v); return { n, h: dot(n, m), m, W };
}
const inPoly = (p, x, z) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > z) !== (p[j][1] > z) && x < (p[j][0] - p[i][0]) * (z - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; };
const edgeDist = (p, x, z) => { let m = 1e9; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [ax, az] = p[j], bx = p[i][0] - ax, bz = p[i][1] - az, t = clamp(((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz + 1e-9), 0, 1); m = Math.min(m, Math.hypot(x - ax - bx * t, z - az - bz * t)); } return m; };

// d is changed in place: pixels on the desk and the walls are put exactly on their planes. col = linear rgb (3 floats per pixel) or null.
export function understand(d, w, h, fov, { col = null, skip = null } = {}) {
  const N = normals(d, w, h, fov), { W, H, st, n } = N, M = W * H, wt = new Float32Array(M), P = new Float32Array(M * 3), ty = Math.tan(fov * R / 2), tx = ty * w / h, px = 4 * ty * tx / M;
  for (let Y = 0, i = 0; Y < H; Y++) for (let X = 0; X < W; X++, i++) { const x = X * st, y = Y * st, z = d[y * w + x], j = i * 3; P[j] = ((x + .5) / w * 2 - 1) * tx * z; P[j + 1] = (1 - (y + .5) / h * 2) * ty * z; P[j + 2] = -z;
    const e = Math.max(Math.abs(d[y * w + Math.min(w - 1, x + 4)] - z), Math.abs(d[Math.min(h - 1, y + 4) * w + x] - z)) / z; wt[i] = z < 8 && e < .12 && !skip?.[y * w + x] ? 1 : 0; }
  let { up, score } = gravity(N, wt);
  // looking down: one near surface fills the picture and faces the camera. That is a desk from above, not a wall 60 cm away.
  { let m = [0, 0, 0], c = 0, f = 0; const zs = []; for (let i = 0; i < M; i++) if (wt[i]) { c++; if (n[i * 3 + 2] > .85) { f++; m[0] += n[i * 3]; m[1] += n[i * 3 + 1]; m[2] += n[i * 3 + 2]; } if (i % 7 === 0) zs.push(-P[i * 3 + 2]); }
    zs.sort((a, b) => a - b); const flat = zs[zs.length * .9 | 0] / zs[zs.length * .1 | 0]; if (c > .4 * M && f > .65 * c && zs[zs.length >> 1] < 1.1 && flat < 1.7) { up = norm(m); if (Math.hypot(up[0], up[1]) < .25) up = norm([0, Math.max(.02, up[1]), up[2]]); } }
  // ---- desk: the strongest level surface under the camera and within reach
  const area = i => { const j = i * 3, z = -P[j + 2], c = Math.abs(n[j] * P[j] + n[j + 1] * P[j + 1] + n[j + 2] * P[j + 2]) / Math.hypot(P[j], P[j + 1], P[j + 2]); return px * z * z / Math.max(.12, c); };
  let desk = null; const inl = new Float32Array(M);
  for (let pass = 0; pass < 2; pass++) {
    const bin = .01, nb = 112, hist = new Float32Array(nb), cnt = new Float32Array(nb); let good = 0;
    for (let i = 0, j = 0; i < M; i++, j += 3) { if (!wt[i]) continue; good++; const c = n[j] * up[0] + n[j + 1] * up[1] + n[j + 2] * up[2], z = -P[j + 2]; if (c < .9 || z > 2.4) continue; const y = P[j] * up[0] + P[j + 1] * up[1] + P[j + 2] * up[2], b = Math.floor((y + 1.08) / bin); if (b >= 0 && b < nb) { hist[b] += area(i) * Math.exp(-z * .7); cnt[b]++; } }
    let bb = -1, bv = 0; for (let b = 3; b < nb - 3; b++) { let s = 0, q = 0; for (let k = -3; k <= 3; k++) { s += hist[b + k] * (4 - Math.abs(k)); q += cnt[b + k]; } if (q < .015 * M) continue; if (s > bv) { bv = s; bb = b; } }
    if (bb < 0) { desk = null; break; }
    let pl = { n: up, h: (bb + .5) * bin - 1.08 }; for (const tol of [.03, .02, .014, .011]) { let q = 0; for (let i = 0, j = 0; i < M; i++, j += 3) { const z = -P[j + 2], e = Math.abs(P[j] * pl.n[0] + P[j + 1] * pl.n[1] + P[j + 2] * pl.n[2] - pl.h), t = tol * (.6 + z), c = n[j] * pl.n[0] + n[j + 1] * pl.n[1] + n[j + 2] * pl.n[2]; inl[i] = wt[i] && z < 2.6 && c > .85 && e < t ? (1 - (e / t) ** 2) ** 2 * Math.min(area(i), 2e-4) : 0; if (inl[i]) q++; } const g = plane(P, inl, pl.n); if (!g || dot(g.n, up) < Math.cos(12 * R)) break; pl = { ...g, px: q }; }
    if (!pl.px || pl.px < .012 * M) { desk = null; break; }
    desk = { ...pl, share: pl.px / M }; if (pl.px > .05 * M) up = pl.n; else { desk.n = up; desk.h = 0; let W0 = 0; for (let i = 0, j = 0; i < M; i++, j += 3) if (inl[i]) { desk.h += inl[i] * (P[j] * up[0] + P[j + 1] * up[1] + P[j + 2] * up[2]); W0 += inl[i]; } desk.h /= W0; }
  }
  // straight down there is no real "roll": drop the sideways part (under 6 degrees), so that right in the picture stays right in the world
  if (Math.hypot(up[0], up[1]) < .1) { up = norm([0, Math.max(.002, up[1]), up[2]]); if (desk) { let s = 0, q = 0; for (let i = 0, j = 0; i < M; i++, j += 3) if (inl[i]) { s += inl[i] * (P[j] * up[0] + P[j + 1] * up[1] + P[j + 2] * up[2]); q += inl[i]; } desk.h = s / q; } }
  const { pitch, roll } = poseOf(up), k = camOf(w, h, fov, pitch, roll), o = [0, 0, 0], world = (i, q) => toWorld(k, P[i * 3], P[i * 3 + 1], P[i * 3 + 2], q), y0 = desk ? desk.h : null;
  let D = null;
  if (desk) { const pts = []; let A = 0; for (let i = 0; i < M; i++) if (inl[i]) { world(i, o); if (Math.abs(o[1] - y0) < .01 + .015 * -P[i * 3 + 2]) { pts.push([o[0], o[2]]); A += area(i); } }
    // keep the connected part nearest the bottom middle: 4 cm cells
    const cell = .05, key = (a, b) => a * 4096 + b, cells = new Map(); for (const p of pts) { const q = key(Math.floor(p[0] / cell) + 2048, Math.floor(p[1] / cell) + 2048); (cells.get(q) ?? cells.set(q, []).get(q)).push(p); }
    for (const [q, v] of cells) if (v.length < 3) cells.delete(q); let big = []; const seen = new Set(); for (const q of cells.keys()) { if (seen.has(q)) continue; const part = [], todo = [q]; seen.add(q); while (todo.length) { const c = todo.pop(); part.push(...cells.get(c)); for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) { const e = c + a * 4096 + b; if (cells.has(e) && !seen.has(e)) { seen.add(e); todo.push(e); } } } if (part.length > big.length) big = part; }
    const hu = hull(big); if (big.length > .01 * M && hu.length > 2) { let a2 = 0, cx = 0, cz = 0; for (let i = 0, j = hu.length - 1; i < hu.length; j = i++) { const c = hu[j][0] * hu[i][1] - hu[i][0] * hu[j][1]; a2 += c; cx += (hu[j][0] + hu[i][0]) * c; cz += (hu[j][1] + hu[i][1]) * c; } const ar = Math.abs(a2 / 2);
      if (ar > .025) D = { y: y0, polygon: hu, center: [cx / (3 * a2), cz / (3 * a2)], area: ar, share: big.length / M, confidence: clamp(big.length / M * 8, 0, 1) * clamp(ar / .12, .3, 1) }; } }
  if (D && D.confidence < .2) D = null;                 // scraps of level surface between clutter: better in the air than on a guess
  const ray = [0, 0, 0], rayAt = (x, y) => rayDir(k, (x + .5) / w, (y + .5) / h, ray);
  if (D) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { rayAt(x, y); if (ray[1] > -.02) continue; const z = D.y / ray[1], v = d[y * w + x], e = Math.abs(v - z) * -ray[1], tol = .009 + .011 * z; if (z < 4 && e < tol) d[y * w + x] = z + (v - z) * step(e, tol * .65, tol) ; }
  // ---- walls
  const walls = [], used = new Uint8Array(M);
  for (let t = 0; t < 3; t++) { const nb = 72, az = new Float32Array(nb); for (let i = 0; i < M; i++) { if (!wt[i] || used[i]) continue; toWorld(k, n[i * 3], n[i * 3 + 1], n[i * 3 + 2], o); if (Math.abs(o[1]) > .3) continue; az[Math.floor((Math.atan2(o[0], o[2]) / (2 * Math.PI) + 1) * nb) % nb] += 1; }
    let bi = -1, bv = 0; for (let b = 0; b < nb; b++) { const s = az[b] + .7 * (az[(b + 1) % nb] + az[(b + nb - 1) % nb]); if (s > bv) { bv = s; bi = b; } } if (bv < .02 * M) break;
    const a = (bi + .5) / nb * 2 * Math.PI; let wn = [Math.sin(a), 0, Math.cos(a)]; const off = new Float32Array(120), q = [0, 0, 0];
    for (let i = 0; i < M; i++) { if (!wt[i] || used[i]) continue; toWorld(k, n[i * 3], n[i * 3 + 1], n[i * 3 + 2], o); if (dot(o, wn) < .9) continue; world(i, q); const b = Math.floor(-dot(q, wn) / .06); if (b >= 0 && b < 120) off[b]++; }
    let ob = -1, ov = 0; for (let b = 1; b < 119; b++) { const s = (off[b] + off[b - 1] + off[b + 1]) * (1 + b * .015); if (s > ov) { ov = s; ob = b; } } if (ov < .012 * M) break;
    let c = -(ob + .5) * .06, S = 0; for (const tol of [.1, .06, .045]) { let sw = 0, sx = 0, sz = 0, xx = 0, xz = 0, zz = 0; S = 0; for (let i = 0; i < M; i++) { if (!wt[i] || used[i]) continue; world(i, q); const z = -P[i * 3 + 2], e = Math.abs(dot(q, wn) - c); if (e > tol * (.5 + z * .5)) continue; toWorld(k, n[i * 3], n[i * 3 + 1], n[i * 3 + 2], o); if (dot(o, wn) < .8) continue; S++; sw++; sx += q[0]; sz += q[2]; xx += q[0] * q[0]; xz += q[0] * q[2]; zz += q[2] * q[2]; }
      if (sw < 50) break; const mx = sx / sw, mz = sz / sw, a = xx / sw - mx * mx, b = xz / sw - mx * mz, e = zz / sw - mz * mz, th = .5 * Math.atan2(2 * b, a - e) + Math.PI / 2; let m = [Math.cos(th), 0, Math.sin(th)]; if (dot(m, wn) < 0) m = m.map(v => -v); if (dot(m, wn) > .97) wn = m; c = mx * wn[0] + mz * wn[2]; }
    let lo = 1e9, hi = -1e9, y1 = -1e9, y2 = 1e9, cx = 0, cy = 0, cz = 0, cnt = 0; for (let i = 0; i < M; i++) { if (used[i]) continue; world(i, q); const z = -P[i * 3 + 2]; if (Math.abs(dot(q, wn) - c) < .03 + .03 * z) { used[i] = 1; if (!wt[i]) continue; const s = q[0] * wn[2] - q[2] * wn[0]; lo = Math.min(lo, s); hi = Math.max(hi, s); y1 = Math.max(y1, q[1]); y2 = Math.min(y2, q[1]); cx += q[0]; cy += q[1]; cz += q[2]; cnt++; } }
    if (S < .015 * M || (hi - lo) * (y1 - y2) < .15) continue; walls.push({ normal: wn, c, point: [cx / cnt - wn[0] * (dot([cx / cnt, 0, cz / cnt], wn) - c), cy / cnt, cz / cnt - wn[2] * (dot([cx / cnt, 0, cz / cnt], wn) - c)], extent: Math.max(hi - lo, y1 - y2) / 2, share: S / M }); }
  walls.sort((a, b) => b.share - a.share);
  for (const wl of walls) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { rayAt(x, y); const q = dot(ray, wl.normal); if (q > -.15) continue; const z = wl.c / q, v = d[y * w + x], e = Math.abs(v - z) / z; if (z > 0 && z < 12 && e < .045) d[y * w + x] = z + (v - z) * step(e, .025, .045); }
  return { fov, pitch, roll, k, score, desk: D, walls, spot: spotOf(d, k, D), light: col ? lightOf(col, d, N, P, k, D) : null };
}

// a free place: on the desk, well inside the picture with room above, not on top of things; or in the air in front of what is there
export function spotOf(d, k, D, half = .13) {
  const see = (x, y, z) => { const vy = y * k.c + z * k.s, vz = -y * k.s + z * k.c, X = k.cr * x + k.sr * vy, Y = -k.sr * x + k.cr * vy; return vz < -.1 ? [(X / -vz / k.tx + 1) / 2, (1 - Y / -vz / k.ty) / 2, -vz] : null; };
  if (D) { const cell = .03, G = new Map(), o = [0, 0, 0]; for (let y = 0; y < k.h; y += 2) for (let x = 0; x < k.w; x += 2) { const z = d[y * k.w + x]; if (z > 2.6) continue; rayDir(k, (x + .5) / k.w, (y + .5) / k.h, o); const H = o[1] * z - D.y; if (H < .025 || H > .5) continue; const q = Math.round(o[0] * z / cell) * 1000 + Math.round(-o[2] * z / cell) + 400; G.set(q, Math.max(G.get(q) ?? 0, H)); }
    let best = null, bs = -1e9; for (let z = .6; z > -1.7; z -= .03) for (let x = -.9; x <= .9; x += .03) { if (!inPoly(D.polygon, x, z)) continue; const a = see(x, D.y, z), b = see(x, D.y + .27, z); if (!a || !b || a[1] > .93 || a[0] < .16 || a[0] > .84) continue; const e = edgeDist(D.polygon, x, z);
      let block = 0; for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) { const r = Math.hypot(i, j) * cell; if (r > half) continue; const H = G.get((Math.round(x / cell) + i) * 1000 + Math.round(-z / cell) + j + 400); if (H) block += H * (1.3 - r / half); }
      const s = -2.2 * Math.abs(a[0] - .5) - 1.1 * Math.abs(a[2] - .72) - 5 * Math.max(0, .07 - b[1]) - 3 * Math.max(0, .08 - e) - Math.min(3, block * 3) - .6 * Math.max(0, .55 - a[1]); if (s > bs) { bs = s; best = [x, D.y, z]; } }
    if (best) return { mode: 'desk', pos: best, score: bs }; }
  let best = null, bs = -1e9; const o = [0, 0, 0]; for (const u of [.5, .42, .58, .34, .66, .27, .73]) for (const v of [.5, .42, .58]) { let m = []; for (let a = -.08; a <= .081; a += .04) for (let b = -.1; b <= .11; b += .05) { const x = clamp((u + a) * k.w | 0, 0, k.w - 1), y = clamp((v + b) * k.h | 0, 0, k.h - 1); m.push(d[y * k.w + x]); } m.sort((a, b) => a - b); const z = clamp(m[2] * .72, .32, .62), s = Math.min(m[2], 1.2) - 1.1 * Math.abs(u - .5) - Math.abs(v - .5); if (s > bs) { bs = s; rayDir(k, u, v, o); best = [o[0] * z, o[1] * z, o[2] * z]; } }
  return { mode: 'air', pos: best };
}

// Light: bright things in view are lights with a place; the rest comes from how brightness follows the surface direction.
export function lightOf(col, d, N, P, k, D) {
  const { W, H, st, n } = N, M = W * H, lum = new Float32Array(M), c = i => { const x = i % W * st, y = (i / W | 0) * st; return (y * k.w + x) * 3; }; let sum = [0, 0, 0], p6 = [0, 0, 0], mean = 0;
  for (let i = 0; i < M; i++) { const q = c(i), r = col[q], g = col[q + 1], b = col[q + 2]; lum[i] = .2126 * r + .7152 * g + .0722 * b; mean += lum[i]; sum[0] += r; sum[1] += g; sum[2] += b; p6[0] += r ** 4; p6[1] += g ** 4; p6[2] += b ** 4; } mean /= M; sum = sum.map(v => v / M); p6 = p6.map(v => (v / M) ** .25);
  const sorted = Float32Array.from(lum).sort(), hot = Math.max(.35, sorted[M * .9 | 0] * 2.2), at = D ? [D.center[0], D.y, D.center[1]] : [0, -.1, -.7], o = [0, 0, 0], e = [0, 0, 0], ec = [0, 0, 0]; let ew = 0;
  for (let i = 0; i < M; i++) { const q = c(i), m = Math.max(col[q], col[q + 1], col[q + 2]); if (m < hot) continue; toWorld(k, P[i * 3], P[i * 3 + 1], P[i * 3 + 2], o); const v = [o[0] - at[0], o[1] - at[1], o[2] - at[2]], r = Math.hypot(...v); if (r < .3 || v[1] < -.05) continue; const w = m / (m + .2) * -P[i * 3 + 2] * -P[i * 3 + 2] / (r * r); ew += w; for (let j = 0; j < 3; j++) { e[j] += w * v[j] / r; ec[j] += w * col[q + j]; } }
  // brightness = a + b·n, over surfaces that are not lights (4 unknowns, ridge)
  const A = new Float64Array(16), B = new Float64Array(4); for (let i = 0; i < M; i += 3) { if (lum[i] > hot * .7 || -P[i * 3 + 2] > 5) continue; toWorld(k, n[i * 3], n[i * 3 + 1], n[i * 3 + 2], o); const f = [1, o[0], o[1], o[2]], y = Math.sqrt(lum[i]); for (let a = 0; a < 4; a++) { B[a] += f[a] * y; for (let b = 0; b < 4; b++) A[a * 4 + b] += f[a] * f[b]; } }
  for (let a = 1; a < 4; a++) A[a * 5] += M * .02; const x = solve(A, B, 4), g = [x[1], x[2], x[3]], gl = Math.hypot(...g) / (Math.abs(x[0]) + 1e-6), conf = clamp(ew / M * 60, 0, 1.5), dir = [0, 0, 0], en = norm(e), gn = norm(g);
  for (let j = 0; j < 3; j++) dir[j] = en[j] * conf + gn[j] * clamp(gl, 0, 1) * .8 + [0, .35, .12][j]; let L = norm(dir); if (L[1] < .15) L = norm([L[0], .15, L[2]]);
  const hue = v => { const m = Math.max(...v, 1e-5); return v.map(a => a / m); }, warm = hue(ew > M * .001 ? ec.map((v, j) => v / ew + p6[j]) : p6), lvl = clamp(mean / .22, .02, 4);   // .22 = albedo of an average room
  return { dir: L, color: warm.map(v => v * lvl), ambient: hue(sum).map(v => v * lvl * .5), level: clamp(mean / .22, 0, 1.5), mean, emitters: ew / M };
}
export function solve(A, B, n) { A = Float64Array.from(A); B = Float64Array.from(B); for (let i = 0; i < n; i++) { let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(A[r * n + i]) > Math.abs(A[p * n + i])) p = r; if (p !== i) { for (let c = 0; c < n; c++) [A[i * n + c], A[p * n + c]] = [A[p * n + c], A[i * n + c]]; [B[i], B[p]] = [B[p], B[i]]; } const d = A[i * n + i] || 1e-12; for (let r = 0; r < n; r++) if (r !== i) { const f = A[r * n + i] / d; if (!f) continue; for (let c = i; c < n; c++) A[r * n + c] -= f * A[i * n + c]; B[r] -= f * B[i]; } } return Array.from(B, (b, i) => b / (A[i * n + i] || 1e-12)); }
