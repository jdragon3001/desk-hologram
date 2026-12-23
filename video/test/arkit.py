"""arkit.py <job folder> <clip.pbdata>: our camera beside the phone's own (ARKit, camera + motion sensors). A reference, not exact truth.
path_pct: rms distance between the two paths after best fit, in % of path length. size: ours / ARKit (1 = right metres). up_deg: gravity error."""
import sys, json, struct, numpy as np
from scipy.spatial.transform import Rotation as Ro
def fields(b):
    i, out = 0, []
    def var():
        nonlocal i; r = s = 0
        while True:
            c = b[i]; i += 1; r |= (c & 127) << s; s += 7
            if c < 128: return r
    while i < len(b):
        k = var(); w = k & 7
        if w == 0: v = var()
        elif w == 1: v = b[i:i + 8]; i += 8
        elif w == 5: v = b[i:i + 4]; i += 4
        elif w == 2: n = var(); v = b[i:i + n]; i += n
        else: raise ValueError(w)
        out.append((k >> 3, w, v))
    return out
def load(p):
    """camera to world (4x4) and landscape intrinsics of every frame"""
    b = open(p, 'rb').read(); i, T, K = 0, [], []
    while i + 4 <= len(b):
        n = struct.unpack('<I', b[i:i + 4])[0]; m = b[i + 4:i + 4 + n]; i += 4 + n
        for no, w, v in fields(m):
            if w != 2: continue
            try: sub = fields(v)
            except Exception: continue
            by = {}
            for a, ww, x in sub: by.setdefault(a, []).append((ww, x))
            fl = {a: (np.frombuffer(b''.join(x for _, x in xs), '<f4') if all(ww in (2, 5) for ww, _ in xs) and sum(len(x) for _, x in xs) % 4 == 0 else np.zeros(0)) for a, xs in by.items()}
            t = [x.reshape(4, 4) for x in fl.values() if len(x) == 16 and np.allclose(x[12:], [0, 0, 0, 1], atol=1e-4) and np.allclose(x.reshape(4, 4)[:3, :3] @ x.reshape(4, 4)[:3, :3].T, np.eye(3), atol=1e-2)]; k = [x.reshape(3, 3) for x in fl.values() if len(x) == 9 and x[0] > 300 and abs(x[8] - 1) < 1e-4]
            if t and k: T.append(t[0]); K.append(k[0]); break
    return np.array(T, float), np.array(K, float)
def compare(job, pb):
    S = json.load(open(job + '/solve.json')); q = S['quality']
    if q['verdict'] == 'fail': return dict(verdict='fail', reason=q['reason'])
    T, K = load(pb); fr = S['frames']; n = min(len(T), len(fr)); idx = np.round(np.linspace(0, len(T) - 1, len(fr))).astype(int) if abs(len(T) - len(fr)) > 3 else np.arange(n); fr = fr[:len(idx)]; T, K = T[idx], K[idx]
    A = T[:, :3, 3]; B = np.array([f['pos'] for f in fr]); Rb = Ro.from_quat([f['quat'] for f in fr]).as_matrix(); best = None
    for deg in (90, -90, 0, 180):          # the sensor lies on its side
        Ra = T[:, :3, :3] @ Ro.from_euler('z', deg, degrees=True).as_matrix(); M = np.einsum('nij,nkj->ik', Ra, Rb); u, _, v = np.linalg.svd(M); Rw = u @ np.diag([1, 1, np.linalg.det(u @ v)]) @ v; e = np.degrees(np.median(Ro.from_matrix(np.einsum('nji,jk,nkl->nil', Ra, Rw, Rb)).magnitude()))
        if best is None or e < best[0]: best = (e, Rw)
    e, Rw = best; a, b = A - A.mean(0), (B - B.mean(0)) @ Rw.T; s = (a * b).sum() / (b * b).sum(); L = np.linalg.norm(np.diff(A, axis=0), axis=1).sum(); k = max(S['w'], S['h']) / 1920
    return dict(verdict=q['verdict'], frames=(len(fr), len(T)), path_m=round(L, 2), path_pct=round(100 * float(np.sqrt(((a - s * b) ** 2).sum(1).mean())) / L, 2), turn_deg=round(float(e), 2), size=round(float(1 / s), 3), up_deg=round(float(np.degrees(np.arccos(np.clip(Rw[1, 1], -1, 1)))), 2), focal_pct=round(100 * (fr[0]['fx'] / k / np.median(K[:, 0, 0]) - 1), 2), reproj=q.get('reproj_px'), parallax=q.get('parallax_deg'), cpu=q.get('cpu_seconds'), s=q.get('seconds'))
if __name__ == '__main__': print(json.dumps(compare(sys.argv[1], sys.argv[2])))
