"""evaluate.py <job folder> <truth.json>: drift of pinned points against exact truth, in pixels at 1080p.
locked: the 3D point in OUR world that best follows the true pixels in all frames (does our camera swim?).
placed: the point is put down once, on frame 0, using OUR depth map (what the app does), then watched in all frames."""
import sys, json, os, numpy as np
from scipy.optimize import least_squares
def evaluate(job, truth):
    S = json.load(open(job + '/solve.json')); T = json.load(open(truth)); q = S['quality']
    if q['verdict'] == 'fail': return dict(verdict='fail', reason=q['reason'])
    E = np.array(T['w2c']); fr = S['frames']; F = min(len(E), len(fr)); s = S['w'] / T['w']; f0 = T.get('f') or T['fx']
    from scipy.spatial.transform import Rotation as Ro
    R = Ro.from_quat([f['quat'] for f in fr[:F]]).as_matrix(); C = np.array([f['pos'] for f in fr[:F]]); f = np.array([x['fx'] for x in fr[:F]]); c = np.array([S['w'] / 2, S['h'] / 2]); G = np.diag([1., -1, -1]); Rw = G @ R.transpose(0, 2, 1); tw = -np.einsum('nij,nj->ni', Rw, C)
    def ours(X): p = Rw @ X + tw; return p[:, :2] / p[:, 2:] * f[:, None] + c
    lock, place, n = [], [], 0; dep = job + '/depth.bin'; D = np.memmap(dep, '<u2', 'r').reshape(-1, S['depth']['h'], S['depth']['w']) if os.path.exists(dep) else None
    for P in np.array(T['points'], float):
        p = E[:F, :, :3] @ P + E[:F, :, 3]; uv = (p[:, :2] / p[:, 2:] * f0 + [T['w'] / 2, T['h'] / 2]) * s; vis = (p[:, 2] > .05) & (uv > 0).all(1) & (uv < [S['w'], S['h']]).all(1)
        if vis.sum() < 5: continue
        i = int(np.flatnonzero(vis)[0]); z = p[i, 2]
        if D is not None: x, y = uv[i] / [S['w'], S['h']] * [D.shape[2], D.shape[1]]; z = D[i][int(y), int(x)] / 1000
        X0 = Rw[i].T @ (np.r_[(uv[i] - c) / f[i], 1] * z - tw[i]); g = lambda X: (ours(X)[vis] - uv[vis]).ravel(); X = least_squares(g, X0, loss='soft_l1').x; k = 1920 / max(S['w'], S['h'])
        lock.append(np.linalg.norm(g(X).reshape(-1, 2), axis=1) * k); place.append(np.linalg.norm(g(X0).reshape(-1, 2), axis=1) * k); n += 1
    Ct = -np.einsum('nji,nj->ni', E[:F, :, :3], E[:F, :, 3]); size = np.linalg.norm(C - C.mean(0)) / max(np.linalg.norm(Ct - Ct.mean(0)), 1e-9); L, Q = np.concatenate(lock), np.concatenate(place)
    return dict(verdict=q['verdict'], points=n, locked_median=round(float(np.median(L)), 3), locked_p95=round(float(np.quantile(L, .95)), 3), locked_max=round(float(L.max()), 3), placed_median=round(float(np.median(Q)), 3), placed_p95=round(float(np.quantile(Q, .95)), 3), focal_error_pct=round(100 * (f[0] / (f0 * s) - 1), 2), size_ratio=round(float(size), 3), reproj_px=q.get('reproj_px'), parallax=q.get('parallax_deg'), seconds=q.get('seconds'))
if __name__ == '__main__': print(json.dumps(evaluate(sys.argv[1], sys.argv[2])))
