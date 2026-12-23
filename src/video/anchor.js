// The height of the desk at one spot: a small level-ish plane through the solved points near it, pulled to the desk plane where they are few.
// Same maths and settings as video/test/anchor.py ("strict"); measured in research/camera-solve.md.
const RAD = .1, SIG = .002, PRIOR = 12;
const solve3 = (A, b) => { for (let i = 0; i < 3; i++) for (let r = i + 1; r < 3; r++) { const f = A[r][i] / A[i][i]; for (let c = i; c < 3; c++) A[r][c] -= f * A[i][c]; b[r] -= f * b[i]; } const x = [0, 0, 0]; for (let i = 2; i >= 0; i--) { let s = b[i]; for (let c = i + 1; c < 3; c++) s -= A[i][c] * x[c]; x[i] = s / A[i][i]; } return x; };
/** P: flat xyz points, y: desk plane, dist: camera to spot. Returns { h, sx, sz }: surface = y + h + sx*(X-x) + sz*(Z-z). */
export function localDesk(P, x, z, y, dist) {
  const r = RAD * dist, D = []; for (let i = 0; i < (P?.length ?? 0); i += 3) { const a = (P[i] - x) / r, b = (P[i + 2] - z) / r, h = (P[i + 1] - y) / dist, q = a * a + b * b; if (q < 6.25 && Math.abs(h) < 5 * SIG) D.push([a, b, h, Math.exp(-.5 * q)]); }
  let s = [0, 0, 0]; for (let n = 0; n < 12 && D.length; n++) { const A = [[PRIOR, 0, 0], [0, PRIOR, 0], [0, 0, PRIOR]], v = [0, 0, 0];
    for (const [a, b, h, w0] of D) { const e = (h - s[0] - a * s[1] - b * s[2]) / SIG, w = w0 / (1 + e * e), k = [1, a, b]; for (let i = 0; i < 3; i++) { v[i] += w * k[i] * h; for (let j = 0; j < 3; j++) A[i][j] += w * k[i] * k[j]; } }
    s = solve3(A, v); }
  return { h: s[0] * dist, sx: s[1] * dist / r, sz: s[2] * dist / r };
}
/** Where a ray (origin o, direction d) meets the desk, using the points near that place. Returns [x, y, z] or null. */
export function onDesk(P, y, o, d) {
  if (d[1] > -1e-4) return null; const t = (y - o[1]) / d[1], x = o[0] + d[0] * t, z = o[2] + d[2] * t, s = localDesk(P, x, z, y, Math.hypot(x - o[0], y - o[1], z - o[2]));
  const q = (y + s.h + s.sx * (o[0] - x) + s.sz * (o[2] - z) - o[1]) / (d[1] - s.sx * d[0] - s.sz * d[2]); return q > 0 ? [o[0] + d[0] * q, o[1] + d[1] * q, o[2] + d[2] * q] : null;
}
