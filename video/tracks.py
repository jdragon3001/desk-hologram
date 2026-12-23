"""Sub-pixel point tracks through the whole clip (KLT, forward-backward checked), and SIFT links between far frames."""
import numpy as np, cv2
LK = dict(winSize=(21, 21), maxLevel=4, criteria=(cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 40, .005), minEigThreshold=1e-4)


def track(gray, on=lambda f: None, target=1400):
    """gray: list of uint8 frames. Returns obs arrays (frame, track, x, y), per-frame survival and motion, and cut frames."""
    H, W = gray[0].shape; cell = max(24, int(np.sqrt(W * H / target))); cl = cv2.createCLAHE(2., (8, 8)); gw, gh = W // cell + 1, H // cell + 1
    fi, ti, xy = [], [], []; pts = np.zeros((0, 2), np.float32); ids = np.zeros(0, int); nxt = 0; alive, motion, cuts = [], [], []; pyr = None
    mind = max(6, cell // 3)
    for f, g0 in enumerate(gray):
        g = cl.apply(g0); q = cv2.buildOpticalFlowPyramid(g, LK['winSize'], LK['maxLevel'])[1]
        if f and len(pts):
            n, s, e = cv2.calcOpticalFlowPyrLK(pyr, q, pts, None, **LK); b, s2, _ = cv2.calcOpticalFlowPyrLK(q, pyr, n, None, **LK)
            fb = np.linalg.norm(b - pts, axis=1); ok = (s[:, 0] > 0) & (s2[:, 0] > 0) & (fb < .5) & (n[:, 0] > 4) & (n[:, 1] > 4) & (n[:, 0] < W - 5) & (n[:, 1] < H - 5)
            inside = (n[:, 0] > 4) & (n[:, 1] > 4) & (n[:, 0] < W - 5) & (n[:, 1] < H - 5)
            alive.append(ok.sum() / max(1, inside.sum())); motion.append(float(np.median(np.linalg.norm(n - pts, axis=1)[ok])) if ok.any() else 1e3)
            a, c = (cv2.calcHist([cv2.resize(x, (160, 90), interpolation=cv2.INTER_AREA)], [0], None, [32], [0, 256]) for x in (gray[f - 1], g0))
            if alive[-1] < .25 and (cv2.compareHist(a, c, cv2.HISTCMP_CORREL) < .8 or alive[-1] < .04): cuts.append(f)
            pts, ids = n[ok], ids[ok]
        elif f: alive.append(0.); motion.append(1e3)
        busy = np.zeros((gh, gw), bool); busy[(pts[:, 1] // cell).astype(int), (pts[:, 0] // cell).astype(int)] = True
        if (~busy).mean() > .15 or f == 0:
            m = cv2.resize((~busy).astype(np.uint8) * 255, (gw * cell, gh * cell), interpolation=cv2.INTER_NEAREST)[:H, :W]
            for p in pts: cv2.circle(m, (int(p[0]), int(p[1])), mind, 0, -1)
            c = cv2.goodFeaturesToTrack(g, target, .004, mind, mask=m, blockSize=7)
            if c is not None:
                c = c[:, 0]; key = (c[:, 1] // cell).astype(int) * gw + (c[:, 0] // cell).astype(int); c = c[np.unique(key, return_index=True)[1]]   # the strongest in each cell
                pts = np.concatenate([pts, c]).astype(np.float32); ids = np.concatenate([ids, nxt + np.arange(len(c))]); nxt += len(c)
        fi.append(np.full(len(pts), f)); ti.append(ids.copy()); xy.append(pts.copy()); pyr = q
        if f % 10 == 0: on(f / len(gray))
    return np.concatenate(fi), np.concatenate(ti), np.concatenate(xy).astype(np.float64), np.array(alive), np.array(motion), cuts


def sift(img, n=3000):
    k, d = cv2.SIFT_create(n, contrastThreshold=.01).detectAndCompute(cv2.createCLAHE(2., (8, 8)).apply(img), None)
    if d is None: return np.zeros((0, 2)), np.zeros((0, 128), np.float32)
    d = np.sqrt(d / np.maximum(d.sum(1, keepdims=True), 1e-6)); return np.array([p.pt for p in k]), d.astype(np.float32)


def match(a, b, ratio=.8):
    if len(a[1]) < 20 or len(b[1]) < 20: return np.zeros((0, 2), int)
    S = a[1] @ b[1].T; i = np.arange(len(S)); o = np.argpartition(-S, 1, 1)[:, :2]; s = np.take_along_axis(S, o, 1); w = s.argmax(1); j = o[i, w]
    d1, d2 = np.sqrt(np.maximum(2 - 2 * s.max(1), 0)), np.sqrt(np.maximum(2 - 2 * s.min(1), 0)); ok = (d1 < ratio * d2) & (S.argmax(0)[j] == i); m = np.stack([i[ok], j[ok]], 1)
    if len(m) < 15: return m[:0]
    F, k = cv2.findFundamentalMat(a[0][m[:, 0]], b[0][m[:, 1]], cv2.USAC_MAGSAC, 1.5, .999, 5000); return m[k[:, 0] > 0] if k is not None and k.sum() >= 15 else m[:0]
