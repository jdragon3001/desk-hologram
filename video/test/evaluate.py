"""evaluate.py <job folder> <truth.json>: drift of pinned points against exact truth, in pixels at 1080p.
locked: the 3D point in OUR world that best follows the true pixels in all frames (does our camera swim?).
placed: the point is put down once, on frame 0, using OUR depth map (what the app does), then watched in all frames."""
import sys, json, os, numpy as np
from scipy.optimize import least_squares
def load(truth):
    """Blender rooms (docs/TRUTH.md, set D: exact pixels and visibility) or test/synth.py rooms, in one shape"""
    T = json.load(open(truth))
    if 'path' not in T: return T
    from scipy.spatial.transform import Rotation as Ro
    R = Ro.from_quat([p['quat'] for p in T['path']]).as_matrix(); C = np.array([p['pos'] for p in T['path']]); Rw = np.diag([1., -1, -1]) @ R.transpose(0, 2, 1); c = T['camera']
    return dict(w=c['w'], h=c['h'], f=c['fy'], fps=T['fps'], w2c=np.concatenate([Rw, -np.einsum('nij,nj->ni', Rw, C)[:, :, None]], 2), points=[p['world'] for p in T['points']], px=[p['px'] for p in T['points']], visible=[p['visible'] for p in T['points']])
def seen(uv, T, S, f0, s):
    """where a point of a bent-lens room (truth lens_k1) really is in OUR picture, which the solver straightened with its own bend"""
    kt = T.get('lens_k1', 0.); ke = S['quality'].get('lens_k1', 0.)
    if not kt and not ke: return uv
    c = np.array([S['w'] / 2, S['h'] / 2]); x = (uv - c) / (f0 * s); d = x * (1 + kt * (x ** 2).sum(-1, keepdims=True)); F = f = S['frames'][0]['fx']; b = max(c[0] ** 2, c[1] ** 2)     # bent as filmed; then the solver's focal length before it zoomed out for the edges
    for _ in range(30): f = F / max(1., 1 + ke * b / f ** 2)
    d = d * f0 * s / f; u = d.copy()
    for _ in range(30): u = d / (1 + ke * (u ** 2).sum(-1, keepdims=True))
    return u * F + c
def evaluate(job, truth):
    S = json.load(open(job + '/solve.json')); T = load(truth); q = S['quality']
    if q['verdict'] == 'fail': return dict(verdict='fail', reason=q['reason'])
    E = np.array(T['w2c']); fr = S['frames']; F = min(len(E), len(fr)); s = S['w'] / T['w']; f0 = T.get('f') or T['fx']
    from scipy.spatial.transform import Rotation as Ro
    R = Ro.from_quat([f['quat'] for f in fr[:F]]).as_matrix(); C = np.array([f['pos'] for f in fr[:F]]); f = np.array([x['fx'] for x in fr[:F]]); c = np.array([S['w'] / 2, S['h'] / 2]); G = np.diag([1., -1, -1]); Rw = G @ R.transpose(0, 2, 1); tw = -np.einsum('nij,nj->ni', Rw, C)
    def ours(X): p = Rw @ X + tw; return p[:, :2] / p[:, 2:] * f[:, None] + c
    lock, place, desk, n = [], [], [], 0; dep = job + '/depth.bin'; D = np.memmap(dep, '<u2', 'r').reshape(-1, S['depth']['h'], S['depth']['w']) if os.path.exists(dep) else None
    for pn, P in enumerate(np.array(T['points'], float)):
        p = E[:F, :, :3] @ P + E[:F, :, 3]; uv = (p[:, :2] / p[:, 2:] * f0 + [T['w'] / 2, T['h'] / 2]) * s; uv = seen(uv, T, S, f0, s); vis = (p[:, 2] > .05) & (uv > 0).all(1) & (uv < [S['w'], S['h']]).all(1)
        if 'px' in T: uv = np.array(T['px'][pn], float)[:F] * s; vis = np.array(T['visible'][pn], bool)[:F]
        if vis.sum() < 5: continue
        i = int(np.flatnonzero(vis)[0]); z = p[i, 2]
        if D is not None: x, y = uv[i] / [S['w'], S['h']] * [D.shape[2], D.shape[1]]; z = D[i][int(y), int(x)] / 1000
        X0 = Rw[i].T @ (np.r_[(uv[i] - c) / f[i], 1] * z - tw[i]); g = lambda X: (ours(X)[vis] - uv[vis]).ravel(); X = least_squares(g, X0, loss='soft_l1').x; k = 1920 / max(S['w'], S['h'])
        if S.get('desk') and T.get('on_desk', True): r = Rw[i].T @ np.r_[(uv[i] - c) / f[i], 1]; Xd = C[i] + r * (S['desk']['y'] - C[i, 1]) / r[1]; desk.append(np.linalg.norm(g(Xd).reshape(-1, 2), axis=1) * k)      # dropped on our desk plane, as the app does
        lock.append(np.linalg.norm(g(X).reshape(-1, 2), axis=1) * k); place.append(np.linalg.norm(g(X0).reshape(-1, 2), axis=1) * k); n += 1
    Ct = -np.einsum('nji,nj->ni', E[:F, :, :3], E[:F, :, 3]); size = np.linalg.norm(C - C.mean(0)) / max(np.linalg.norm(Ct - Ct.mean(0)), 1e-9); L, Q = np.concatenate(lock), np.concatenate(place)
    return dict(verdict=q['verdict'], points=n, locked_median=round(float(np.median(L)), 3), locked_p95=round(float(np.quantile(L, .95)), 3), locked_max=round(float(L.max()), 3), placed_median=round(float(np.median(Q)), 3), placed_p95=round(float(np.quantile(Q, .95)), 3), desk_median=round(float(np.median(np.concatenate(desk))), 3) if desk else None, desk_p95=round(float(np.quantile(np.concatenate(desk), .95)), 3) if desk else None, focal_error_pct=round(100 * (f[0] / (f0 * s) - 1), 2), size_ratio=round(float(size), 3), reproj_px=q.get('reproj_px'), parallax=q.get('parallax_deg'), seconds=q.get('seconds'))
if __name__ == '__main__': print(json.dumps(evaluate(sys.argv[1], sys.argv[2])))
