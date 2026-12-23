// Where a hand is in camera space, from one colour picture.
// The tracker gives 21 picture points and a rough 3D shape. Each joint lies on the ray through its picture point; what is missing
// is 21 distances. They are found together by least squares from: true bone lengths and the stiff palm (known hand size), joint
// limits of the fingers through the tracker's own shape, and that shape's depth order. The tracker overstates how far a hand is
// tilted and draws it about 5% smaller than it is (seen; measured on two different rendered hands, tools/hands/fit.mjs), so its depth is
// scaled down and only softly believed; the lengths decide.
import { BONE_LEN, PARENT, MCP } from './bones.js';
const LSUM = BONE_LEN.reduce((a, b) => a + b, 0), hyp = Math.hypot;
export const SOLVE = { zs: .8, sigL: .005, sigP: .004, sigZ: .018, seen: .95, seenOpen: 1, iters: 8 };
// Stiff pairs: every bone, and the distances inside the palm.
export const EDGE = []; for (let i = 1; i < 21; i++) EDGE.push([i, PARENT[i], BONE_LEN[i], 0]);
const palm = [[5, 1], [9, 2], [13, 3], [17, 4], [1, 0]]; for (let a = 0; a < 5; a++) for (let b = a + 1; b < 5; b++) { const p = MCP[palm[a][1]], q = MCP[palm[b][1]]; EDGE.push([palm[a][0], palm[b][0], hyp(p[0] - q[0], p[1] - q[1], p[2] - q[2]), 1]); }
const N = 21, H = Array.from({ length: N }, () => new Float64Array(N)), g = new Float64Array(N), A = new Float64Array(42), X = new Float64Array(63), D = new Float64Array(N), R = new Float64Array(N), T = new Float64Array(N);
function chol(M, b, n) { // symmetric positive solve, in place
  for (let i = 0; i < n; i++) { for (let j = 0; j <= i; j++) { let s = M[i][j]; for (let k = 0; k < j; k++) s -= M[i][k] * M[j][k]; if (i === j) { if (s <= 0) return false; M[i][i] = Math.sqrt(s); } else M[i][j] = s / M[j][j]; } }
  for (let i = 0; i < n; i++) { let s = b[i]; for (let k = 0; k < i; k++) s -= M[i][k] * b[k]; b[i] = s / M[i][i]; }
  for (let i = n - 1; i >= 0; i--) { let s = b[i]; for (let k = i + 1; k < n; k++) s -= M[k][i] * b[k]; b[i] = s / M[i][i]; } return true;
}
/**
 * lm: 63 floats (u, v in 0..1 from the top left, z unused); world: 63 floats (MediaPipe world landmarks).
 * tx, ty: tangent of half the field of view, sideways and up. size: this person's hand against the average.
 * Returns { P: Float32Array(63) camera space (y up, -z forward), rms: misfit of the lengths in metres, quality 0..1 }.
 */
export function solveHand(lm, world, tx, ty, size = 1, opt = SOLVE) {
  let sum = 0, mx = 0, my = 0; for (let i = 1; i < N; i++) { const p = PARENT[i]; sum += hyp(world[i * 3] - world[p * 3], world[i * 3 + 1] - world[p * 3 + 1], world[i * 3 + 2] - world[p * 3 + 2]); }
  const s = LSUM * size / (sum || 1);
  // how straight the last three fingers are. The tracker draws a pointing or closed hand 5% small, an open or gripping one at full size (measured on two rendered people)
  let open = 0; for (const b of [9, 13, 17]) { const l = (i, j) => hyp(world[i * 3] - world[j * 3], world[i * 3 + 1] - world[j * 3 + 1], world[i * 3 + 2] - world[j * 3 + 2]); open += l(b, b + 3) / (l(b, b + 1) + l(b + 1, b + 2) + l(b + 2, b + 3) || 1) / 3; }
  const seen = opt.seen + (opt.seenOpen - opt.seen) * Math.min(1, Math.max(0, (open - .75) / .15));
  for (let i = 0; i < N; i++) { X[i * 3] = world[i * 3] * s; X[i * 3 + 1] = -world[i * 3 + 1] * s; X[i * 3 + 2] = -world[i * 3 + 2] * s; mx += A[i * 2] = (lm[i * 3] * 2 - 1) * tx; my += A[i * 2 + 1] = (1 - lm[i * 3 + 1] * 2) * ty; }
  mx /= N; my /= N;
  // depth of each joint against the middle of the hand, seen along the ray to the hand rather than along the camera's axis
  let rm = 0, cx = 0, cy = 0; for (let i = 0; i < N; i++) { cx += X[i * 3] / N; cy += X[i * 3 + 1] / N; }
  const n = hyp(mx, my, 1); for (let i = 0; i < N; i++) { R[i] = (-X[i * 3 + 2] * opt.zs + (mx * (X[i * 3] - cx) + my * (X[i * 3 + 1] - cy)) * opt.zs) / n; rm += R[i] / N; } for (let i = 0; i < N; i++) R[i] -= rm;
  // first distance: spread of the shape seen from the front against the spread in the picture
  let sx = 0, sa = 0; for (let i = 0; i < N; i++) { sx += (X[i * 3] - cx) ** 2 + (X[i * 3 + 1] - cy) ** 2; sa += (A[i * 2] - mx) ** 2 + (A[i * 2 + 1] - my) ** 2; }
  const z0 = Math.min(4, Math.max(.08, Math.sqrt(sx / Math.max(sa, 1e-9)))); for (let i = 0; i < N; i++) D[i] = Math.max(.04, z0 + R[i]);
  const iB = 1 / (opt.sigL * opt.sigL), iP = 1 / (opt.sigP * opt.sigP), iZ = 1 / (opt.sigZ * opt.sigZ); let rms = 0;
  for (let it = 0; it < opt.iters; it++) {
    for (let i = 0; i < N; i++) { H[i].fill(-iZ / N); H[i][i] += iZ; }                              // relative depth: free to move as a whole
    let m = 0; for (let i = 0; i < N; i++) m += (D[i] - R[i]) / N; for (let i = 0; i < N; i++) g[i] = -iZ * (D[i] - R[i] - m); rms = 0;
    for (let k = 0; k < EDGE.length; k++) {
      const [i, j, L0, p] = EDGE[k], L = (opt.len ? opt.len[k] : L0 * seen) * size, ax = A[i * 2], ay = A[i * 2 + 1], bx = A[j * 2], by = A[j * 2 + 1], dx = ax * D[i] - bx * D[j], dy = ay * D[i] - by * D[j], dz = D[i] - D[j], l = hyp(dx, dy, dz) || 1e-6, e = l - L; rms += e * e;
      const w = (p ? iP : iB) / (1 + (e / .012) ** 2), a = (dx * ax + dy * ay + dz) / l, b = -(dx * bx + dy * by + dz) / l;
      H[i][i] += w * a * a; H[j][j] += w * b * b; H[i][j] += w * a * b; H[j][i] += w * a * b; g[i] -= w * a * e; g[j] -= w * b * e;
    }
    for (let i = 0; i < N; i++) H[i][i] += 40; T.set(g); if (!chol(H, T, N)) break; let step = 0;
    for (let i = 0; i < N; i++) { const d = Math.max(-.15, Math.min(.15, T[i])); D[i] = Math.max(.04, D[i] + d); step = Math.max(step, Math.abs(d)); } if (step < 2e-4) break;
  }
  rms = Math.sqrt(rms / EDGE.length); const P = new Float32Array(63); for (let i = 0; i < N; i++) { P[i * 3] = A[i * 2] * D[i]; P[i * 3 + 1] = A[i * 2 + 1] * D[i]; P[i * 3 + 2] = -D[i]; }
  return { P, rms, quality: 1 / (1 + (rms / .012) ** 2) };
}
