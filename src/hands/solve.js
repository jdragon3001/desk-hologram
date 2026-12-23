// Where a hand is in camera space, from one colour picture.
// MediaPipe gives 21 picture points and the hand's own 3D shape (metres, centred on the hand, facing the camera's way).
// Known hand size + known lens = one distance at which that shape covers those points. Found by least squares on pixel rays,
// then each joint is put back on its own ray at the depth that keeps the bones their true length.
import { BONE_LEN, PARENT } from './bones.js';
const LSUM = BONE_LEN.reduce((a, b) => a + b, 0);
// Sureness of each point: wrist and tips wander more than knuckles.
const W = [.6, .7, .9, .9, .7, 1, 1, .9, .7, 1, 1, .9, .7, 1, 1, .9, .7, .9, .9, .8, .6];
export const SOLVE = { rot: .016, sigL: .0035, sigZ: .010, sweeps: 6 };

const X = new Float64Array(63), Y = new Float64Array(63), A = new Float64Array(42), D = new Float64Array(21), D0 = new Float64Array(21);
function solve6(M, b) { // Cholesky-free Gauss elimination, 6x6
  for (let i = 0; i < 6; i++) { let p = i; for (let r = i + 1; r < 6; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r; [M[i], M[p]] = [M[p], M[i]]; [b[i], b[p]] = [b[p], b[i]];
    const d = M[i][i] || 1e-12; for (let r = i + 1; r < 6; r++) { const f = M[r][i] / d; if (!f) continue; for (let c = i; c < 6; c++) M[r][c] -= f * M[i][c]; b[r] -= f * b[i]; } }
  for (let i = 5; i >= 0; i--) { for (let c = i + 1; c < 6; c++) b[i] -= M[i][c] * b[c]; b[i] /= M[i][i] || 1e-12; } return b;
}
/**
 * lm: 63 floats (u, v in 0..1 from the top left, z unused); world: 63 floats (MediaPipe world landmarks).
 * tx, ty: tangent of half the field of view, sideways and up. size: this person's hand against the average.
 * Returns { P: Float32Array(63) camera space (y up, -z forward), rms: picture misfit in tangent units, quality 0..1 }.
 */
export function solveHand(lm, world, tx, ty, size = 1, opt = SOLVE) {
  let sum = 0; for (let i = 1; i < 21; i++) { const p = PARENT[i]; sum += Math.hypot(world[i * 3] - world[p * 3], world[i * 3 + 1] - world[p * 3 + 1], world[i * 3 + 2] - world[p * 3 + 2]); }
  const s = LSUM * size / (sum || 1);
  for (let i = 0; i < 21; i++) { X[i * 3] = world[i * 3] * s; X[i * 3 + 1] = -world[i * 3 + 1] * s; X[i * 3 + 2] = -world[i * 3 + 2] * s; A[i * 2] = (lm[i * 3] * 2 - 1) * tx; A[i * 2 + 1] = (1 - lm[i * 3 + 1] * 2) * ty; }
  // start: spread of points in the picture against spread of the shape seen from the front
  let mx = 0, my = 0, ma = 0, mb = 0; for (let i = 0; i < 21; i++) { mx += X[i * 3] / 21; my += X[i * 3 + 1] / 21; ma += A[i * 2] / 21; mb += A[i * 2 + 1] / 21; }
  let sx = 0, sa = 0; for (let i = 0; i < 21; i++) { sx += (X[i * 3] - mx) ** 2 + (X[i * 3 + 1] - my) ** 2; sa += (A[i * 2] - ma) ** 2 + (A[i * 2 + 1] - mb) ** 2; }
  let tz = Math.min(4, Math.max(.08, Math.sqrt(sx / Math.max(sa, 1e-9)))), px = ma * tz - mx, py = mb * tz - my;
  const R = [0, 0, 0]; let rms = 0;
  const rot = (rx, ry, rz) => { // small-angle update applied to X in place
    const t = Math.hypot(rx, ry, rz); if (t < 1e-9) return; const kx = rx / t, ky = ry / t, kz = rz / t, c = Math.cos(t), n = Math.sin(t);
    for (let i = 0; i < 21; i++) { const x = X[i * 3], y = X[i * 3 + 1], z = X[i * 3 + 2], d = (kx * x + ky * y + kz * z) * (1 - c); X[i * 3] = x * c + (ky * z - kz * y) * n + kx * d; X[i * 3 + 1] = y * c + (kz * x - kx * z) * n + ky * d; X[i * 3 + 2] = z * c + (kx * y - ky * x) * n + kz * d; }
    R[0] += rx; R[1] += ry; R[2] += rz;
  };
  for (let it = 0; it < 6; it++) {
    const M = Array.from({ length: 6 }, () => [0, 0, 0, 0, 0, 0]), b = [0, 0, 0, 0, 0, 0]; let e2 = 0, wt = 0;
    for (let i = 0; i < 21; i++) {
      const x = X[i * 3], y = X[i * 3 + 1], z = X[i * 3 + 2], cx = x + px, cy = y + py, cz = Math.max(.03, tz - z), iz = 1 / cz;
      const ea = A[i * 2] - cx * iz, eb = A[i * 2 + 1] - cy * iz, m = Math.hypot(ea, eb), w = W[i] / (1 + (m / .012) ** 2);
      // d(point): translation, and rotation = w x X ; cz = tz - (z + dz)
      const j1 = [iz, 0, -cx * iz * iz, 0, 0, 0], j2 = [0, iz, -cy * iz * iz, 0, 0, 0];
      const dr = [[0, -z, y], [z, 0, -x], [-y, x, 0]];
      for (let k = 0; k < 3; k++) { j1[3 + k] = dr[k][0] * iz + cx * iz * iz * dr[k][2]; j2[3 + k] = dr[k][1] * iz + cy * iz * iz * dr[k][2]; }
      for (let r = 0; r < 6; r++) { b[r] += w * (j1[r] * ea + j2[r] * eb); for (let c = 0; c < 6; c++) M[r][c] += w * (j1[r] * j1[c] + j2[r] * j2[c]); }
      e2 += w * (ea * ea + eb * eb); wt += w;
    }
    rms = Math.sqrt(e2 / wt);
    for (let k = 3; k < 6; k++) { M[k][k] += opt.rot; b[k] -= opt.rot * R[k - 3]; }
    for (let k = 0; k < 6; k++) M[k][k] += 1e-9;
    const d = solve6(M, b); const lim = .5; px += d[0]; py += d[1]; tz = Math.max(.06, tz + Math.max(-tz * lim, Math.min(tz * lim, d[2]))); rot(...d.slice(3).map(v => Math.max(-.4, Math.min(.4, v))));
    if (Math.abs(d[2]) < 1e-5) break;
  }
  for (let i = 0; i < 21; i++) D0[i] = D[i] = Math.max(.03, tz - X[i * 3 + 2]);
  // every joint back on its own ray, depth by bone lengths
  const iL = 1 / (opt.sigL * opt.sigL), iZ = 1 / (opt.sigZ * opt.sigZ);
  for (let n = 0; n < opt.sweeps; n++) for (let i = 0; i < 21; i++) {
    let g = (D[i] - D0[i]) * iZ, H = iZ; const ax = A[i * 2], ay = A[i * 2 + 1];
    for (let j = 0; j < 21; j++) if (PARENT[j] === i || PARENT[i] === j) {
      const L = BONE_LEN[PARENT[j] === i ? j : i] * size, dx = ax * D[i] - A[j * 2] * D[j], dy = ay * D[i] - A[j * 2 + 1] * D[j], dz = D[i] - D[j], l = Math.hypot(dx, dy, dz) || 1e-6, dl = (dx * ax + dy * ay + dz) / l;
      g += (l - L) * dl * iL; H += dl * dl * iL;
    }
    D[i] -= Math.max(-.01, Math.min(.01, g / H));
  }
  const P = new Float32Array(63); for (let i = 0; i < 21; i++) { P[i * 3] = A[i * 2] * D[i]; P[i * 3 + 1] = A[i * 2 + 1] * D[i]; P[i * 3 + 2] = -D[i]; }
  return { P, rms, quality: 1 / (1 + (rms / .012) ** 2) };
}
