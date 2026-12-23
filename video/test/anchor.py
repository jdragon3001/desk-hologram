"""anchor.py <job> <truth.json> ...   where a hologram put down on the desk lands, seen in all frames, in px at 1080p, from saved solves only.
plane: the one global desk plane (now). local: ridge plane through the solved points near the spot, pulled towards the desk plane where they are few.
six: the published points. grid: true desk points spread over what the first frame sees (not hidden there, by true depth)."""
import sys, os, json, numpy as np
H = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, H); import evaluate as ev
from scipy.spatial.transform import Rotation as Ro
G = np.diag([1., -1, -1])
sys.path.insert(0, H + '/..'); from points import world as points
def local(P, spot, y, dist, rad=.10, prior=12., sig=.002):
    """height and slope of the surface at the spot. rad and sig are fractions of the distance to the camera; prior counts as that many points."""
    d = P[:, [0, 2]] - spot; r = rad * dist; h = (P[:, 1] - y) / dist; q = ((d ** 2).sum(1) < (2.5 * r) ** 2) & (np.abs(h) < 5 * sig); d, h = d[q] / r, h[q]; w0 = np.exp(-.5 * (d ** 2).sum(1)); A = np.c_[np.ones(len(d)), d]; x = np.zeros(3)
    for _ in range(12): w = w0 / (1 + ((h - A @ x) / sig) ** 2); x = np.linalg.solve(A.T @ (w[:, None] * A) + np.diag([prior, prior, prior]), A.T @ (w * h))
    return x[0] * dist, x[1:] * dist / r, w0.sum()
def run(job, truth, **kw):
    S = json.load(open(job + '/solve.json')); T = ev.load(truth); raw = json.load(open(truth)); E = np.array(T['w2c']); fr = S['frames']; F = min(len(E), len(fr)); s = S['w'] / T['w']; f0 = T.get('f') or T['fx']; k = 1920 / max(S['w'], S['h'])
    R = Ro.from_quat([f['quat'] for f in fr[:F]]).as_matrix(); C = np.array([f['pos'] for f in fr[:F]]); Rw = G @ R.transpose(0, 2, 1); fx = np.array([f['fx'] for f in fr[:F]]); c = np.array([S['w'] / 2, S['h'] / 2]); P = points(job, S); y = S['desk']['y']
    def true(X): p = E[:F, :, :3] @ X + E[:F, :, 3]; uv = (p[:, :2] / p[:, 2:] * f0 + [T['w'] / 2, T['h'] / 2]) * s; uv = ev.seen(uv, T, S, f0, s); return uv, p[:, 2], (p[:, 2] > .05) & (uv > 0).all(1) & (uv < [S['w'], S['h']]).all(1)
    six = np.array(T['points'], float); grid = np.zeros((0, 3))
    if 'path' in raw:
        D = np.fromfile(os.path.dirname(truth) + '/depth.bin', '<u2').reshape(-1, raw['depth']['h'], raw['depth']['w'])[0] / 1000; yy = raw['room']['desk']['y']; Rt, Ct = E[0, :, :3], -E[0, :, :3].T @ E[0, :, 3]; g = []
        for v in np.linspace(.08, .95, 14):
            for u in np.linspace(.05, .95, 18):
                r = Rt.T @ np.r_[(u - .5) * T['w'] / f0, (v - .5) * T['h'] / f0, 1]
                if r[1] > -.05: continue
                z = (yy - Ct[1]) / r[1]
                if abs(D[int(v * D.shape[0]), int(u * D.shape[1])] / z - 1) < .006: g.append(Ct + r * z)
        grid = np.array(g).reshape(-1, 3)
    out = {}
    for name, Q in (('six', six), ('grid', grid)):
        e = dict(plane=[], local=[]); n = []
        for X in Q:
            uv, z, vis = true(X)
            if vis.sum() < 5: continue
            i = int(np.flatnonzero(vis)[0]); r = R[i] @ G @ np.r_[(uv[i] - c) / fx[i], 1]; A = C[i] + r * (y - C[i, 1]) / r[1]; dist = np.linalg.norm(A - C[i]); h, sl, m = local(P, A[[0, 2]], y, dist, **kw); n.append(m)
            # the ray meets the plane y + h + sl.(x - spot)
            q = (y + h + sl @ (C[i, [0, 2]] - A[[0, 2]]) - C[i, 1]) / (r[1] - sl @ r[[0, 2]]); B = C[i] + r * q
            for key, W in (('plane', A), ('local', B)): p = (Rw @ (W - C)[:, :, None])[:, :, 0]; e[key].append(np.linalg.norm(p[:, :2] / p[:, 2:] * fx[:, None] + c - uv, axis=1)[vis] * k)
        if n: out[name] = dict(n=len(n), support=round(float(np.median(n)), 1), **{a: [round(float(np.quantile(np.concatenate(v), t)), 2) for t in (.5, .95, 1)] for a, v in e.items()})
    return out
if __name__ == '__main__':
    for j, t in zip(sys.argv[1::2], sys.argv[2::2]):
        for n, v in run(j, t).items(): print(os.path.basename(j), n, json.dumps(v))
