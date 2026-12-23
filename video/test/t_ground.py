import sys, os; H = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [H, H + '/..']; import numpy as np, synth, solve, cv2
cv2.setNumThreads(1); rng = np.random.default_rng(0); bad = 0
for kind in ('walk', 'tripod', 'pan'):
    E = synth.path(kind, 14); w, h = 504, 280; f = synth.F0 * w / synth.W; D = np.array([synth.cast(e[:, :3], e[:, 3], None, w, h, f, img=False)[0] * np.exp(cv2.resize(rng.normal(0, .03, (5, 8)).astype(np.float32), (w, h), interpolation=cv2.INTER_CUBIC)) for e in E], np.float32)
    up, d, a = solve.ground(dict(R=E[:, :, :3], t=E[:, :, 3], f=synth.F0, W=synth.W), D); deg = np.degrees(np.arccos(min(1, up[1]))); y = None if d is None else d['y']; ok = deg < 3 and y is not None and abs(y) < .03; bad += not ok; print(kind, 'up off by', round(deg, 2), 'deg; desk height', y, 'true 0; share', round(a, 2), 'ok' if ok else 'BAD')
sys.exit(bool(bad))
