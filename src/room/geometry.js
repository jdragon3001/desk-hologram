// Pure geometry on a depth map (Float32, metres along the view axis, top-left row first). No three.js, no DOM:
// shared by the page, the worker and the Node checks. World: camera at the origin, y up, camera looks to -Z then pitched.
export const camOf = (w, h, fovY, pitch, roll = 0) => { const ty = Math.tan(fovY * Math.PI / 360); return { w, h, ty, tx: ty * w / h, s: Math.sin(pitch), c: Math.cos(pitch), sr: Math.sin(roll), cr: Math.cos(roll), fovY, pitch, roll }; };
// view (x right, y up, z towards viewer) -> world = Rx(pitch) Rz(roll) view; pitch negative = looking down
export const toWorld = (k, x, y, z, o) => { const X = x * k.cr - y * k.sr; y = x * k.sr + y * k.cr; x = X; o[0] = x; o[1] = y * k.c - z * k.s; o[2] = y * k.s + z * k.c; return o; };
export const rayDir = (k, u, v, o) => toWorld(k, (u * 2 - 1) * k.tx, (1 - v * 2) * k.ty, -1, o);   // z-normalised: point = dir*depth
export function sample(d, w, h, u, v) {
  const x = Math.min(w - 1, Math.max(0, Math.floor(u * w))), y = Math.min(h - 1, Math.max(0, Math.floor(v * h))); return d[y * w + x];
}
export function normalAt(d, k, u, v, r = 3) {      // plane through a small cross; picks the side with the smaller step so edges stay sharp
  const { w, h } = k, X = Math.min(w - 1 - r, Math.max(r, Math.floor(u * w))), Y = Math.min(h - 1 - r, Math.max(r, Math.floor(v * h)));
  const P = (x, y) => { const z = d[y * w + x], o = [0, 0, 0]; rayDir(k, (x + .5) / w, (y + .5) / h, o); return [o[0] * z, o[1] * z, o[2] * z]; };
  const c = P(X, Y), z0 = d[Y * w + X], zl = d[Y * w + X - r], zr = d[Y * w + X + r], zt = d[(Y - r) * w + X], zb = d[(Y + r) * w + X];
  const a = Math.abs(zl - z0) < Math.abs(zr - z0) ? sub(c, P(X - r, Y)) : sub(P(X + r, Y), c);
  const b = Math.abs(zt - z0) < Math.abs(zb - z0) ? sub(P(X, Y - r), c) : sub(c, P(X, Y + r));
  return norm(cross(a, b));
}
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

// Convex hull of [x,z] points (Andrew), counter-clockwise
export function hull(p) {
  p = [...p].sort((a, b) => a[0] - b[0] || a[1] - b[1]); if (p.length < 3) return p;
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), half = q => { const r = []; for (const x of q) { while (r.length > 1 && cr(r[r.length - 2], r[r.length - 1], x) <= 0) r.pop(); r.push(x); } r.pop(); return r; };
  return [...half(p), ...half(p.reverse())];
}

// Height field of the room's top surfaces over x,z (camera-visible points only): grid of max height, 2 cm cells
export function heightField(d, k, y0, cell = .02, half = 1.6) {
  const n = Math.round(2 * half / cell), g = new Float32Array(n * n).fill(-1e9), o = [0, 0, 0];
  for (let y = 0; y < k.h; y++) for (let x = 0; x < k.w; x++) {
    const z = d[y * k.w + x]; if (!(z > .1 && z < 3.2)) continue;
    rayDir(k, (x + .5) / k.w, (y + .5) / k.h, o); const X = Math.floor((o[0] * z + half) / cell), Z = Math.floor((.8 - o[2] * z) / cell), H = o[1] * z;
    if (X >= 0 && X < n && Z >= 0 && Z < n && H < y0 + .6 && H > g[Z * n + X]) g[Z * n + X] = H;
  }
  return hfOf({ g, n, cell, half });
}
export function hfOf({ g, n, cell, half }) {
  return { g, n, cell, half, at(x, z) { const X = Math.floor((x + half) / cell), Z = Math.floor((.8 - z) / cell); const v = X >= 0 && X < n && Z >= 0 && Z < n ? g[Z * n + X] : -1e9; return v > -1e8 ? v : -1e9; } };
}
