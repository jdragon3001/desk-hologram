"""Runs solve.py with noisy TRUE depth and cameras in place of the network: tests tracks + adjustment + desk without weights.
oracle.py <clip> <job> <truth.json>   (never a result to report: the network is what users get)"""
import sys, os, types, json, zlib, numpy as np, cv2
H = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [H, H + '/..']; import synth, solve
from scipy.spatial.transform import Rotation as Ro
clip, job, truth = sys.argv[1:4]; T = json.load(open(truth)); E = np.array(T['w2c']); idx = {}; rng = np.random.default_rng(5); FIX = rng.normal(0, .06, (5, 8))
size = lambda w, h, long=504: (round(w * long / max(w, h) / 14) * 14, round(h * long / max(w, h) / 14) * 14)
dec = solve.decode
def decode(p): c = dec(p); known(c); return c
def known(col):
    w, h = size(col[0].shape[1], col[0].shape[0])
    for i, f in enumerate(col): idx[zlib.crc32(cv2.resize(f, (w, h), interpolation=cv2.INTER_AREA)[..., ::-1].tobytes())] = i
old = solve.straighten
def straighten(S, col, *a): old(S, col, *a); known(col)
solve.straighten = straighten
def run(net, rgb, w2c=None, K=None):
    ids = [idx[zlib.crc32(np.ascontiguousarray(i).tobytes())] for i in rgb]; h, w = rgb[0].shape[:2]; f = T['f'] * w / T['w']; D, P = [], []
    for i in ids:
        d = synth.cast(E[i, :, :3], E[i, :, 3], None, w, h, f, img=False)[0]; low = cv2.resize((FIX + rng.normal(0, .01, (5, 8))).astype(np.float32), (w, h), interpolation=cv2.INTER_CUBIC); D.append(np.minimum(d, 20) * np.exp(low) * (1 if net == 'metric' else .4)); e = E[i].copy(); e[:, :3] = Ro.from_rotvec(rng.normal(0, .012, 3)).as_matrix() @ e[:, :3]; e[:, 3] = (e[:, 3] + rng.normal(0, .02, 3)) * .4; P.append(e)
    k = np.array([[f * 1.05, 0, w / 2], [0, f * 1.05, h / 2], [0, 0, 1]]); D = np.array(D, np.float32)
    return dict(depth=D * 300 / f if net == 'metric' else D, conf=None, w2c=np.array(P), K=np.tile(k, (len(ids), 1, 1)), sky=None)
def many(work, defer=None, on=None):
    out = {}
    for n, (m, calls) in work.items():
        out[n] = []
        for c in calls: c = dict(c); k = c.pop('skip', 0); r = run(m, **c); r['depth'] = r['depth'][k:]; out[n].append(r)
    return out
sys.modules['learned'] = types.SimpleNamespace(run=run, many=many, size14=size); solve.decode = decode; sys.argv = ['solve.py', clip, job] + sys.argv[4:]; solve.main()
