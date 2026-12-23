#!/usr/bin/env python3
"""Phone clip in, camera + depth + desk out.   solve.py <clip> <job folder> [--max-s 20]
Prints one JSON line per step {stage, progress, message}. Writes frames.mp4, solve.json, depth.bin (docs/briefs/solver.md).
Method: sub-pixel tracks on every frame (tracks.py) -> learned first guess of cameras and depth on ~20 key frames
(learned.py) -> bundle adjustment of all cameras, points and focal length (ba.py) -> metric scale -> dense depth fitted
to the solved points -> gravity and desk from the depth."""
import sys, os, json, time, subprocess, argparse, shutil
import numpy as np, cv2
from scipy.spatial.transform import Rotation, Slerp
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import ba, tracks
T0 = time.time(); LOG = {}
LIM = os.environ.get('SOLVE_THREADS')               # a thread limit for shared machines; OpenCV here knows only 'all' or 1
if LIM: cv2.setNumThreads(1); os.environ['OPENCV_FFMPEG_CAPTURE_OPTIONS'] = f'threads;{LIM}'
TH = ['-threads', LIM] if LIM else []


class Fail(Exception): pass


def say(stage, p, msg): print(json.dumps(dict(stage=stage, progress=round(p, 3), message=msg)), flush=True); LOG[stage] = round(time.time() - T0, 1)
def note(*a): print(f'[{time.time() - T0:6.1f} cpu {time.process_time():6.1f}]', *a, file=sys.stderr, flush=True)
DEFER = None                                      # test mode, solve.py --defer: network work is left on disk for learned.py, so each part queues on its own
def memo(name, f):
    if not DEFER: return f()
    import pickle; p = f'{DEFER}/memo_{name}.pkl'
    if os.path.exists(p): return pickle.load(open(p, 'rb'))
    v = f(); pickle.dump(v, open(p + '.tmp', 'wb'), 4); os.replace(p + '.tmp', p)
    if time.time() - T0 > 60: note('saved', name, 'and handing over to the next part'); sys.exit(75)
    return v
STEP = [0]
def part(f, *a, **k):      # one adjustment round, saved under its number: the same input gives the same rounds in the same order
    STEP[0] += 1; return memo(f'round{STEP[0]}', lambda: f(*a, **k))
def tool(n): return next((d + n for d in ('/opt/homebrew/bin/', '/usr/local/bin/', '/usr/bin/') if os.path.exists(d + n)), n)


# ---------- 1 the clip ----------
def ingest(src, out, max_s):
    r = subprocess.run([tool('ffprobe'), '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,avg_frame_rate,r_frame_rate,color_transfer,duration:format=duration', '-of', 'json', src], capture_output=True, text=True)
    try: j = json.loads(r.stdout); s = j['streams'][0]
    except Exception: raise Fail('This file has no video in it that can be read. Export it again as an mp4 or mov.')
    rate = lambda x: (lambda a, b: float(a) / float(b) if float(b) else 0)(*(x.split('/') if '/' in x else (x, 1)))
    fps = rate(s.get('avg_frame_rate', '0/1')) or rate(s.get('r_frame_rate', '30/1')); dur = float(s.get('duration') or j.get('format', {}).get('duration') or 0)
    if fps > 40: fps = fps / round(fps / 30)                      # 60 -> 30, 50 -> 25; variable rate becomes constant
    fps = next((k for k in (24, 25, 30, 24000 / 1001, 30000 / 1001) if abs(fps - k) < .012), round(fps, 3))
    vf = f"fps={fps:.6f},scale='if(gte(iw,ih),min(1920,iw),-2)':'if(gte(iw,ih),-2,min(1920,ih))':flags=lanczos,scale=trunc(iw/2)*2:trunc(ih/2)*2,setsar=1,format=yuv420p"
    if s.get('color_transfer') in ('arib-std-b67', 'smpte2084'): note('HDR clip: shown through the simple bt709 conversion')
    p = subprocess.run([tool('ffmpeg'), '-y', '-v', 'error', *TH, '-i', src, '-t', str(max_s), '-map', '0:v:0', '-an', '-vf', vf, '-fps_mode', 'cfr', *TH, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '14', '-g', '12', '-bf', '0', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', out], capture_output=True, text=True)
    if p.returncode: raise Fail('This video could not be opened. It may be damaged. Export it again as an mp4 or mov.')
    n = len(decode(out))
    if n < max(12, fps * .8): raise Fail(f'This clip is only {n / fps:.1f} seconds long. It needs at least one second, and 5 to 15 is best.')
    return fps, dur
def decode(p):
    cap = cv2.VideoCapture(p); col = []
    while True:
        ok, f = cap.read()
        if not ok: break
        col.append(f)
    return col


# ---------- helpers ----------
def to44(R, t): M = np.tile(np.eye(4), (len(R), 1, 1)); M[:, :3, :3] = R; M[:, :3, 3] = t; return M
def centre(R, t): return -np.einsum('nji,nj->ni', R, t)
def interp(ks, R, t, F):
    """cameras of every frame from the key frames"""
    if len(ks) == 1: return np.repeat(R, F, 0), np.repeat(t, F, 0)
    C = centre(R, t); f = np.clip(np.arange(F), ks[0], ks[-1]); Rf = Slerp(ks, Rotation.from_matrix(R))(f).as_matrix(); Cf = np.stack([np.interp(f, ks, C[:, i]) for i in range(3)], 1)
    return Rf, -np.einsum('nij,nj->ni', Rf, Cf)


def sample(D, x, y):
    h, w = D.shape; x = np.clip(x, 0, w - 1.001); y = np.clip(y, 0, h - 1.001); i, j = y.astype(int), x.astype(int); a, b = y - i, x - j
    q = np.stack([D[i, j], D[i, j + 1], D[i + 1, j], D[i + 1, j + 1]]); v = (q * np.stack([(1 - a) * (1 - b), (1 - a) * b, a * (1 - b), a * b])).sum(0)
    return np.where(q.max(0) > 1.12 * q.min(0), 0, v)               # nothing on a depth edge


def choose_keys(fi, ti, xy, F, W, most):
    """a new key frame each time the picture has moved enough; never more than `most`"""
    order = np.argsort(fi, kind='stable'); st = np.searchsorted(fi[order], np.arange(F + 1)); per = [(ti[order[st[f]:st[f + 1]]], xy[order[st[f]:st[f + 1]]]) for f in range(F)]
    step = W * .06
    while True:
        ks = [0]
        for f in range(1, F):
            a, b = per[ks[-1]], per[f]; _, i, j = np.intersect1d(a[0], b[0], return_indices=True)
            if len(i) < 60 or np.median(np.linalg.norm(a[1][i] - b[1][j], axis=1)) > step or len(i) < .35 * len(a[0]): ks.append(f if len(i) >= 60 or f - 1 == ks[-1] else f - 1)
        if ks[-1] < F - 1: ks.append(F - 1)
        ks = np.unique(ks)
        if len(ks) <= most: break
        if step > W * .6: ks = ks[np.unique(np.linspace(0, len(ks) - 1, most).round().astype(int))]; break
        step *= 1.25
    while len(ks) < min(6, F): ks = np.unique(np.r_[ks, (ks[:-1] + ks[1:])[np.argmax(np.diff(ks))] // 2])
    return ks


# ---------- 2 cameras ----------
def parallax(R, t, X, ci, pi):
    """how wide apart, in degrees, the rays are that fix a typical point"""
    v = X[pi] - centre(R, t)[ci]; v /= np.maximum(np.linalg.norm(v, axis=1, keepdims=True), 1e-9); m = np.stack([np.bincount(pi, v[:, i], len(X)) for i in range(3)], 1); m /= np.maximum(np.linalg.norm(m, axis=1, keepdims=True), 1e-9)
    ang = np.degrees(np.arccos(np.clip((v * m[pi]).sum(1), -1, 1))); par = np.zeros(len(X)); np.maximum.at(par, pi, ang); return 2 * float(np.median(par))


def cameras(gray, small, fi, ti, xy, ks, o, W, H):
    F = len(gray); c = np.array([W / 2, H / 2]); sh, sw = small[0].shape[:2]; sx, sy = sw / W, sh / H
    Rk, tk = o['w2c'][:, :3, :3].astype(float), o['w2c'][:, :3, 3].astype(float); f = float(np.median(np.r_[o['K'][:, 0, 0] / sx, o['K'][:, 1, 1] / sy])); fL = f
    R0, t0 = Rk[0].copy(), tk[0].copy(); tk = tk - np.einsum('nij,j->ni', Rk @ R0.T, t0); Rk = Rk @ R0.T         # first camera = identity
    unit = float(np.median(o['depth'])); tk /= unit; Dk = o['depth'] / unit; note(f'learned focal {f:.0f} px, path {np.linalg.norm(np.diff(centre(Rk, tk), axis=0), axis=1).sum():.3f} x scene depth')
    conf = o['conf'] if o['conf'] is not None else np.ones_like(Dk)
    # observations on key frames, with learned depth
    kf = np.full(F, -1); kf[ks] = np.arange(len(ks)); on = kf[fi] >= 0; ci, tk_id, uv = kf[fi[on]], ti[on], xy[on]
    # far links: SIFT between key frames that no track joins
    feats = memo('sift', lambda: [tracks.sift(cv2.resize(gray[k], None, fx=min(1, 1280 / max(W, H)), fy=min(1, 1280 / max(W, H)), interpolation=cv2.INTER_AREA)) for k in ks]); fs = max(W, H) / min(max(W, H), 1280)
    seen = [set(tk_id[ci == k]) for k in range(len(ks))]; parent = {}
    def find(a):
        while parent.setdefault(a, a) != a: parent[a] = parent[parent[a]]; a = parent[a]
        return a
    links = 0
    pairs = memo('links', lambda: [(a, b, tracks.match(feats[a], feats[b])) for a in range(len(ks)) for b in range(a + 1, len(ks)) if b == a + 1 or len(seen[a] & seen[b]) <= 150])
    for a, b, m in pairs:
        links += len(m) > 0 and b > a + 1
        for i, j in m: parent[find((a, int(i)))] = find((b, int(j)))
    groups = {}
    for n in list(parent): groups.setdefault(find(n), []).append(n)
    base = ti.max() + 1; ex = []
    for g, v in enumerate(v for v in groups.values() if len(v) > 1 and len({x[0] for x in v}) == len(v)): ex += [(a, base + g, *((feats[a][0][i] + .5) * fs)) for a, i in v]
    if ex: ex = np.array(ex); ci = np.r_[ci, ex[:, 0].astype(int)]; tk_id = np.r_[tk_id, ex[:, 1].astype(int)]; uv = np.r_[uv, ex[:, 2:]]
    note('far links', links, 'sift points', len(set(ex[:, 1])) if len(ex) else 0)
    dep = np.zeros(len(ci))
    for k in range(len(ks)): q = ci == k; dep[q] = sample(Dk[k], uv[q, 0] * sx - .5, uv[q, 1] * sy - .5)
    # keep tracks seen on 2+ key frames; the best 2500 spread over the picture
    u, pi, n = np.unique(tk_id, return_inverse=True, return_counts=True); good = np.bincount(pi, dep > 0) > 0; keep = (n > 1) & good
    q = keep[pi]; ci, uv, dep, tk_id = ci[q], uv[q], dep[q], tk_id[q]; u, pi = np.unique(tk_id, return_inverse=True)
    if len(u) < 60: raise Fail('There is too little detail to hold on to in this clip, such as bare walls, darkness or heavy blur. Film with more light and some objects in view.')
    ray = np.c_[(uv - c) / f, np.ones(len(uv))] * np.maximum(dep, 0)[:, None]; Xw = np.einsum('nji,nj->ni', Rk[ci], ray - tk[ci]); wgt = (dep > 0).astype(float); X = np.stack([np.bincount(pi, Xw[:, i] * wgt, len(u)) for i in range(3)], 1) / np.bincount(pi, wgt, len(u))[:, None]
    # BA on key frames: wide net first, then tight
    s = max(.6, max(W, H) / 1920); k1 = 0.; w_dep = 8.
    free = False                 # the focal length may leave the learned value only when the movement can tell it: real parallax or a wide turn
    for sig, it in ((12 * s, 12), (4 * s, 12), (1.5 * s, 15), (1. * s, 15)):
        par = parallax(Rk, tk, X, ci, pi); turn = float(np.degrees(np.arccos(np.clip((Rk[:, 2] @ Rk[:, 2].T).min(), -1, 1)))); free = sig < 12 * s and (par > 3 or turn > 20)
        Rk, tk, f, k1, X, e = part(ba.solve, Rk, tk, f, k1, c, X, ci, pi, uv, dep, w_dep, iters=it, sigma=sig, f0=fL, w_f=12., free_f=free); inl = e < 4 * sig
        note(f'ba sigma {sig:.1f}: inliers {inl.mean():.2f}, median {np.median(e[inl]):.2f} px, focal {f:.0f}{"" if free else " (held)"}, parallax {par:.1f}, turn {turn:.0f}')
        z = np.einsum('ij,ij->i', Rk[ci, 2], X[pi]) + tk[ci, 2]; keep = inl & (z > .02); n = np.bincount(pi[keep], minlength=len(X)); keep &= n[pi] > 1; ci, uv, dep, tk_id, pi = ci[keep], uv[keep], dep[keep], tk_id[keep], pi[keep]
        u, pi = np.unique(pi, return_inverse=True); X = X[u]
        if len(u) < 50: raise Fail('The camera path could not be worked out. Most of the picture is moving, blurred or without detail. Film slowly, with still things in view.')
    # a bent wide lens: accepted only when it explains the picture clearly better and moves the corners by more than 3 px
    if free:
        sig = 2 * s; A = (Rk, tk, f, 0., c, X, ci, pi, uv, dep, w_dep); o0 = part(ba.solve, *A, iters=8, sigma=sig, f0=fL, w_f=12.); o1 = part(ba.solve, *A, iters=25, sigma=sig, f0=fL, w_f=6., free_k=True)
        m0, m1 = np.mean(np.log1p((o0[5] / sig) ** 2)), np.mean(np.log1p((o1[5] / sig) ** 2)); rc2 = (c @ c) / o1[2] ** 2; bend = o1[2] * np.sqrt(rc2) * o1[3] * rc2; note(f'lens bend {bend:.1f} px at the corners, fit {m0:.4f} -> {m1:.4f}')
        if abs(bend) > 3 * s and m1 < .94 * m0: Rk, tk, f, k1, X, e = o1
    names = np.zeros(len(u), int); names[pi] = tk_id
    # every frame: start between the key frames, line up with the fixed points, then refine all together
    Ra, ta = interp(ks, Rk, tk, F); lut = np.full(max(ti.max(), names.max()) + 1, -1); lut[names] = np.arange(len(names)); p = lut[ti]; q = p >= 0; aci, api, auv = fi[q], p[q], xy[q]
    for sig in (12 * s, 3 * s, 1 * s): Ra, ta, ea = part(ba.resect, Ra, ta, f, k1, c, X, aci, api, auv, sig)
    note(f'all frames lined up: median {np.median(ea):.2f} px')
    adep = np.zeros(len(aci)); isk = kf[aci] >= 0
    for k, kk in enumerate(ks): q = aci == kk; adep[q] = sample(Dk[k], auv[q, 0] * sx - .5, auv[q, 1] * sy - .5)
    extra = ~np.isin(tk_id, ti); aci = np.r_[aci, ks[ci[extra]]]; api = np.r_[api, pi[extra]]; auv = np.r_[auv, uv[extra]]; adep = np.r_[adep, dep[extra]]; isk = np.r_[isk, np.ones(extra.sum(), bool)]
    # longest tracks first, evenly over the picture, so the system stays small
    L = np.bincount(api, minlength=len(X)); most = 3200
    if len(X) > most:
        first = np.zeros((len(X), 2)); first[api[::-1]] = auv[::-1]; cell = (first // (W / 16)).astype(int); key = cell[:, 0] * 1000 + cell[:, 1]; o2 = np.lexsort((-L, key)); rank = np.empty(len(X), int); ks_, st, cn = np.unique(key[o2], return_index=True, return_counts=True); rank[o2] = np.arange(len(X)) - np.repeat(st, cn); pick = np.argsort(rank, kind='stable')[:most]
    else: pick = np.arange(len(X))
    lut = np.full(len(X), -1); lut[pick] = np.arange(len(pick)); api = lut[api]; q = api >= 0; aci, api, auv, adep = aci[q], api[q], auv[q], adep[q]; X = X[pick]
    for sig, it in ((1.5 * s, 6), (.7 * s, 10)):
        Ra, ta, f, k1, X, e = part(ba.solve, Ra, ta, f, k1, c, X, aci, api, auv, adep, w_dep, iters=it, sigma=sig, f0=fL, w_f=12., smooth=250., free_f=free); inl = e < 4 * sig; note(f'full ba sigma {sig:.1f}: inliers {inl.mean():.2f}, median {np.median(e[inl]):.2f} px, focal {f:.0f}')
        n = np.bincount(api[inl], minlength=len(X)); inl &= n[api] > 2; aci, api, auv, adep, e = aci[inl], api[inl], auv[inl], adep[inl], e[inl]; u, api = np.unique(api, return_inverse=True); X = X[u]
    return dict(k1=k1, R=Ra, t=ta, f=f, X=X, ci=aci, pi=api, uv=auv, e=e, ks=ks, parallax=parallax(Ra, ta, X, aci, api), fL=fL, c=c, W=W, H=H)


def straighten(S, col, fps, out):
    """rewrite the clip as a straight lens would have seen it, and move the tracks with it"""
    W, H, f, k, c = S['W'], S['H'], S['f'], S['k1'], S['c']; b = np.array([[0, 0], [W / 2, 0], [0, H / 2]]) - c; g = max(1., float((1 + k * (b ** 2).sum(1) / f ** 2).max())); fo = f * g
    y, x = np.mgrid[0:H, 0:W].astype(np.float32) + .5; x = (x - c[0]) / fo; y = (y - c[1]) / fo; q = 1 + k * (x * x + y * y); mx, my = (x * q * f + c[0] - .5).astype(np.float32), (y * q * f + c[1] - .5).astype(np.float32)
    p = subprocess.Popen([tool('ffmpeg'), '-y', '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{W}x{H}', '-r', f'{fps:.6f}', '-i', '-', '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', *TH, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '14', '-g', '12', '-bf', '0', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', out + '.part.mp4'], stdin=subprocess.PIPE)
    for i in range(len(col)): col[i] = cv2.remap(col[i], mx, my, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE); p.stdin.write(col[i].tobytes())
    p.stdin.close()
    if p.wait(): raise RuntimeError('the straightened clip could not be written')
    os.replace(out + '.part.mp4', out)
    d = (S['uv'] - c) / f; u = d.copy()
    for _ in range(20): u = d / (1 + k * (u ** 2).sum(1, keepdims=True))
    S.update(uv=u * fo + c, f=fo, k1=0.)


# ---------- 3 depth ----------
def dense(S, small, learned, on):
    """depth for every frame, each fitted to the solved points; same units as the cameras"""
    F = len(small); sh, sw = small[0].shape[:2]; sx, sy = sw / S['W'], sh / S['H']; K = np.array([[S['f'] * sx, 0, sw / 2], [0, S['f'] * sy, sh / 2], [0, 0, 1]]); w2c = to44(S['R'], S['t'])[:, :3]
    z = np.einsum('ij,ij->i', S['R'][S['ci'], 2], S['X'][S['pi']]) + S['t'][S['ci'], 2]; D = np.zeros((F, sh, sw), np.float32); B = 10; anch = S['ks'][np.linspace(0, len(S['ks']) - 1, min(3, len(S['ks']))).round().astype(int)]
    order = np.argsort(S['ci'], kind='stable'); st = np.searchsorted(S['ci'][order], np.arange(F + 1))
    chunks = [np.arange(a, min(F, a + B)) for a in range(0, F, B)]; got = learned.many({'depth': ('multi', [dict(rgb=[small[i] for i in np.r_[anch, fr]], w2c=w2c[np.r_[anch, fr]], K=K, skip=len(anch)) for fr in chunks])}, DEFER, on)['depth']
    for fr, o in zip(chunks, got): D[fr] = o['depth']
    # the network's depth bends slowly across the picture: correct it with a smooth field through the solved points,
    # which falls back to one number per frame where there are none, and changes slowly over time
    gw, gh = (16, 9) if sw >= sh else (9, 16); num, den, fit = np.zeros((F, gh, gw)), np.zeros((F, gh, gw)), np.full(F, np.nan)
    for f in range(F):
        q = order[st[f]:st[f + 1]]; d = sample(D[f], S['uv'][q, 0] * sx - .5, S['uv'][q, 1] * sy - .5); ok = (d > 0) & (z[q] > 0)
        if ok.sum() < 12: continue
        l = np.log(z[q][ok] / d[ok]); fit[f] = np.median(l); i = np.abs(l - fit[f]) < .25; x, y = (S['uv'][q][ok][i] / [S['W'], S['H']] * [gw, gh] - .5).T; x0, y0 = np.floor(x).astype(int), np.floor(y).astype(int)
        for dx in (0, 1):
            for dy in (0, 1): k = np.abs(1 - dx - (x - x0)) * np.abs(1 - dy - (y - y0)); u, v = np.clip(x0 + dx, 0, gw - 1), np.clip(y0 + dy, 0, gh - 1); np.add.at(num[f], (v, u), k * l[i]); np.add.at(den[f], (v, u), k)
    g = ~np.isnan(fit); fit = np.interp(np.arange(F), np.flatnonzero(g), fit[g]) if g.any() else np.zeros(F)
    from scipy.ndimage import gaussian_filter, gaussian_filter1d
    fit = gaussian_filter1d(fit, 3., mode='nearest'); num, den = (gaussian_filter(v, (3., .8, .8), mode='nearest') for v in (num, den)); G = (num + .15 * fit[:, None, None]) / (den + .15)
    for f in range(F): D[f] *= np.exp(cv2.resize(G[f].astype(np.float32), (sw, sh), interpolation=cv2.INTER_CUBIC))
    err = []
    for f in range(0, F, 5): q = order[st[f]:st[f + 1]]; d = sample(D[f], S['uv'][q, 0] * sx - .5, S['uv'][q, 1] * sy - .5); ok = d > 0; err += np.abs(np.log(z[q][ok] / d[ok])).tolist()
    return D, float(np.median(err)) if err else 1.


def metric(S, D, small, ids, got):
    """how many metres one unit is, from the metric depth model on a few frames"""
    sw = small[0].shape[1]; r = []
    for i, o in zip(ids, got): m = o['depth'][0] * S['f'] * sw / S['W'] / 300.; ok = (m > .1) & (m < 15) & ((o['sky'][0] < .3).reshape(m.shape) if o['sky'] is not None else True); r.append(np.median(np.log(m[ok] / D[i][ok])) if ok.any() else np.nan)
    r = np.array(r); note('metres per unit', np.exp(r).round(3).tolist()); return float(np.exp(np.nanmedian(r))), float(np.nanstd(r))


# ---------- 4 gravity and the desk ----------
def ground(S, D):
    """Up = the shared normal of the level surfaces, starting from how people hold a phone. Desk = the biggest level surface looked at."""
    F = len(D); h, w = D.shape[1:]; f = S['f'] * w / S['W']; yy, xx = np.mgrid[0:h, 0:w]; ray = np.stack([(xx + .5 - w / 2) / f, (yy + .5 - h / 2) / f, np.ones((h, w))], -1); P, N, Wt, fr = [], [], [], []
    for i in np.unique(np.linspace(0, F - 1, 14).round().astype(int)):
        d = cv2.medianBlur(D[i], 5); X = ray * d[..., None]; X = cv2.GaussianBlur(X, (0, 0), 1.5); a = X[3:-3, 6:] - X[3:-3, :-6]; b = X[6:, 3:-3] - X[:-6, 3:-3]; n = np.cross(b, a); n /= np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-12); x = X[3:-3, 3:-3]; n = np.where((n * x).sum(-1, keepdims=True) > 0, -n, n)
        edge = np.maximum(np.linalg.norm(a, axis=-1), np.linalg.norm(b, axis=-1)) > .12 * x[..., 2]; g = (~edge)[::4, ::4]; R, t = S['R'][i], S['t'][i]
        P.append(((x[::4, ::4][g] - t) @ R)); N.append(n[::4, ::4][g] @ R); q = 1 - .6 * np.hypot((xx[3:-3, 3:-3][::4, ::4][g] / w - .5) * 2, (yy[3:-3, 3:-3][::4, ::4][g] / h - .5) * 2) / 1.42; Wt.append(q); fr.append(np.full(g.sum(), i))
    P, N, Wt, fr = map(np.concatenate, (P, N, Wt, fr)); up = -S['R'][:, 1].mean(0); up /= np.linalg.norm(up); Cam = centre(S['R'], S['t'])
    # a phone looks down at a desk: the true up may lie up to ~65 degrees from the picture's up, and never sideways
    side = S['R'][:, 0].mean(0); side /= np.linalg.norm(side); cand = []
    sub = np.random.default_rng(1).choice(len(N), min(400, len(N)), replace=False)
    for n in N[sub]:
        if n @ up < .3 or abs(n @ side) > .42: continue
        for _ in range(4): q = N @ n > .97; n = (N[q] * Wt[q, None]).sum(0) if q.any() else n; n = n / np.linalg.norm(n)
        q = N @ n > .97; wall = (np.abs(N @ n) < .1); cand.append((Wt[q].sum() + .25 * Wt[wall].sum(), *n))
    total = Wt.sum()
    if not cand: return up, None, 0.
    n = np.array(max(cand)[1:]); level = N @ n > .95; y = P @ n; lo = y[level]; q = np.histogram(lo, 400, weights=Wt[level]); s = np.convolve(q[0], np.ones(5), 'same'); best = None; camy = np.median(Cam @ n); peaks = s.copy()
    for _ in range(6):
        k = int(peaks.argmax()); y0 = (q[1][k] + q[1][k + 1]) / 2; area = peaks[k] / total; bw = q[1][1] - q[1][0]; peaks[max(0, k - 6):k + 7] = 0
        if area < .03 or y0 > camy: continue
        near = np.median(np.linalg.norm(P[level][np.abs(lo - y0) < 3 * bw] - Cam.mean(0), axis=1)); score = area / (near ** .7)
        if best is None or score > best[0]: best = (score, y0, area)
    if best is None: return n, None, 0.
    y0 = best[1]; tol = .02 * abs(camy - y0) + 1e-6
    for _ in range(4):
        q = level & (np.abs(P @ n - y0) < max(tol, 1e-4) * 1.5)
        if q.sum() < 30: break
        m = np.average(P[q], axis=0, weights=Wt[q]); u, _, v = np.linalg.svd((P[q] - m) * np.sqrt(Wt[q])[:, None], full_matrices=False); n2 = v[2] * np.sign(v[2] @ n)
        if n2 @ n > .985: n = n2
        y0 = float(m @ n)
    return n, dict(y=y0, pts=P[q], w=Wt[q]), best[2]


def look(col, S, small):
    """noise and light of the clip, simple and honest: linear-light averages"""
    lin = lambda b: np.where(b <= .04045, b / 12.92, ((b + .055) / 1.055) ** 2.4); ids = np.linspace(0, len(col) - 1, 6).round().astype(int); A, B = [], []
    for i in ids:
        g = lin(cv2.cvtColor(col[i], cv2.COLOR_BGR2GRAY).astype(np.float32) / 255); r = g - cv2.GaussianBlur(g, (0, 0), 1.2); h, w = (x // 16 * 16 for x in g.shape); b = r[:h, :w].reshape(h // 16, 16, w // 16, 16).std((1, 3)).ravel(); m = g[:h, :w].reshape(h // 16, 16, w // 16, 16).mean((1, 3)).ravel(); A.append(m); B.append(b)
    A, B = np.concatenate(A), np.concatenate(B); x, y = [], []
    for lo in np.quantile(A, np.arange(0, .95, .1)): q = (A >= lo) & (A < lo * 1.3 + 1e-4); x.append(np.median(A[q])); y.append(np.quantile(B[q], .1) ** 2 * 1.4)
    k, a = np.polyfit(x, y, 1); im = lin(np.stack([cv2.resize(col[i], (64, 64), interpolation=cv2.INTER_AREA)[..., ::-1] for i in ids]) / 255.); L = im.mean(-1); hot = im[L > np.quantile(L, .9)].mean(0); amb = im.mean((0, 1, 2))
    return dict(a=float(max(a, 1e-7)), b=float(max(k, 0))), hot, amb, float(L.mean())


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('clip'); ap.add_argument('out'); ap.add_argument('--max-s', type=float, default=20); ap.add_argument('--defer', action='store_true'); a = ap.parse_args(); os.makedirs(a.out, exist_ok=True)
    global DEFER; DEFER = a.out if a.defer else None
    out = lambda n: os.path.join(a.out, n); say('read', .01, 'Reading the clip'); fps, dur = memo('clip', lambda: ingest(a.clip, out('frames.mp4'), a.max_s)); have = lambda n: DEFER and os.path.exists(f'{DEFER}/{n}.pkl')
    # between the links and the finished cameras no picture is needed: a part that only adjusts does not read the film again
    blind = have('memo_shape') and have('memo_keys') and have('memo_sift') and have('net_keys') and have('net_metric') and not have('memo_cams')
    col = None if blind else decode(out('frames.mp4')); F, H, W = memo('shape', lambda: (len(col), *col[0].shape[:2])); note(f'{W}x{H} {fps:.3f} fps, {F} frames of {dur:.1f} s')
    q = dict(verdict='ok', reason='', clip_s=round(F / fps, 2)); base = dict(fps=fps, w=W, h=H, start=0)
    try:
        gray = [np.broadcast_to(np.uint8(99), (H, W))] * F if blind else [cv2.cvtColor(f, cv2.COLOR_BGR2GRAY) for f in col]; lum = float(np.mean([g.mean() for g in gray[::10]])); note('mean brightness', round(lum, 1))
        if lum < 6: raise Fail('This clip is almost black. Turn a lamp on and film again.')
        say('track', .05, 'Following points through the clip'); fi, ti, xy, alive, motion, cuts = memo('tracks', lambda: tracks.track(gray, lambda p: say('track', .05 + .2 * p, 'Following points through the clip'))); note(f'{ti.max() + 1} tracks, survival median {np.median(alive):.2f} min {alive.min():.2f}, motion {np.median(motion):.1f} px; cuts {cuts}')
        xy += .5                                                     # pixel centres sit at .5 from here on
        if cuts: raise Fail(f'This clip has a cut at {cuts[0] / fps:.1f} seconds. Use one continuous shot.')
        bad = np.convolve((alive < .3).astype(int), np.ones(max(3, int(fps / 5)), int), 'valid')
        if bad.max(initial=0) >= max(3, int(fps / 5)): raise Fail(f'The picture is too blurred or moves too fast near {int(bad.argmax()) / fps:.1f} seconds to follow. Move the phone more slowly.')
        import learned
        sw, sh = learned.size14(W, H); shrink = lambda: [cv2.resize(f, (sw, sh), interpolation=cv2.INTER_AREA)[..., ::-1].copy() for f in col]; small = [np.zeros((sh, sw, 3), np.uint8)] * F if blind else shrink(); say('camera', .27, 'Working out where the camera was')
        ks = memo('keys', lambda: choose_keys(fi, ti, xy, F, W, 20)); note('key frames', len(ks), ks.tolist()); mi = np.unique(np.linspace(0, F - 1, 6).round().astype(int)); got = learned.many({'keys': ('multi', [dict(rgb=[small[k] for k in ks])]), 'metric': ('metric', [dict(rgb=[small[i]]) for i in mi])}, DEFER)
        def cams():
            S = cameras(gray, small, fi, ti, xy, ks, got['keys'][0], W, H)
            if S['k1']: S['lens'] = round(S['k1'], 4); note('straightening the picture'); straighten(S, col or decode(out('frames.mp4')), fps, out('frames.mp4'))
            return S
        S = memo('cams', cams); del gray; say('depth', .55, 'Measuring the room')
        if blind: col = decode(out('frames.mp4'))
        if S.get('lens'): q['lens_k1'] = S['lens']
        if S.get('lens') or blind: small = shrink()
        s1080 = 1920 / max(W, H); per = np.bincount(S['ci'], minlength=F); rep = float(np.median(S['e']) * s1080); worst = int(per.argmin()); raw = np.bincount(fi, minlength=F); share = float(np.median(per / np.maximum(raw, 1))); q.update(reproj_px=round(rep, 3), parallax_deg=round(S['parallax'], 2), points=len(S['X']), points_per_frame=int(np.median(per)), fewest_points=int(per.min()), focal_px=round(S['f'], 1), learned_focal_px=round(S['fL'], 1))
        if rep * min(1., 2 / s1080) > 1.5: raise Fail('The room in this clip does not hold together as one still place. Too much of it moves, or the video was heavily stabilised or edited. Try the original clip from the phone.')
        if per.min() < 12: raise Fail(f'The camera loses the room near {worst / fps:.1f} seconds, where nearly everything is blurred, blank or covered. Trim that part off or film more slowly.')
        D, derr = dense(S, small, learned, lambda p: say('depth', .55 + .33 * p, 'Measuring the room')); q['depth_fit'] = round(derr, 4)
        say('scale', .9, 'Finding the real size'); m, spread = metric(S, D, small, mi, got['metric']); S['t'] *= m; S['X'] *= m; D *= m; q['metres_spread'] = round(spread, 3)
        say('desk', .94, 'Finding the desk'); up, desk, area = ground(S, D); note('up', up.round(3).tolist(), 'desk share', round(area, 3))
        # world: y up, the first camera at x = z = 0 looking towards -z, origin at its height
        z = S['R'][0, 2] - (S['R'][0, 2] @ up) * up
        if np.linalg.norm(z) < .1: z = -S['R'][0, 1] - (-S['R'][0, 1] @ up) * up
        bz = -z / np.linalg.norm(z); bx = np.cross(up, bz); A = np.stack([bx, up, bz]); C = centre(S['R'], S['t']); C0 = C[0].copy(); pos = (C - C0) @ A.T; Rc = np.einsum('ij,njk->nik', A, S['R'].transpose(0, 2, 1)) @ np.diag([1., -1, -1]); quat = Rotation.from_matrix(Rc).as_quat()
        for i in range(1, F):
            if quat[i] @ quat[i - 1] < 0: quat[i] *= -1
        res = dict(base, frames=[dict(fx=S['f'], fy=S['f'], cx=W / 2, cy=H / 2, pos=pos[i].round(6).tolist(), quat=quat[i].round(8).tolist()) for i in range(F)], depth=dict(w=sw, h=sh))
        if desk is not None:
            p = (desk['pts'] - C0) @ A.T; y = float(np.median(p[:, 1])); mid = np.average(p[:, [0, 2]], axis=0, weights=desk['w'] / np.maximum(np.linalg.norm(p, axis=1), .1)); g = .05; key = np.floor((p[:, [0, 2]] - mid) / g).astype(int); ext = min(60, np.abs(key).max()); img = np.zeros((2 * ext + 1,) * 2, np.uint8); ok = (np.abs(key) <= ext).all(1); img[key[ok, 1] + ext, key[ok, 0] + ext] = 1
            img = cv2.morphologyEx(img, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8)); n, lab, st, cen = cv2.connectedComponentsWithStats(img); k = 1 + int(st[1:, 4].argmax()); con = max(cv2.findContours((lab == k).astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)[0], key=cv2.contourArea); hull = cv2.convexHull(con)[:, 0]
            inside = lab[np.clip(key[:, 1] + ext, 0, 2 * ext), np.clip(key[:, 0] + ext, 0, 2 * ext)] == k; mid2 = np.median(p[inside][:, [0, 2]], axis=0); res['desk'] = dict(y=y, center=[float(mid2[0]), y, float(mid2[1])], polygon=[[float((x - ext + .5) * g + mid[0]), y, float((zz - ext + .5) * g + mid[1])] for x, zz in hull], share=round(area, 3)); q['desk'] = round(-y, 2)
        noise, hot, amb, lev = look(col, S, small); res.update(noise=noise, light=dict(dir=[.25, .9, .35], color=(hot / max(hot.max(), 1e-3)).tolist(), ambient=(amb / max(amb.max(), 1e-3) * .4).tolist(), level=lev))
        np.clip(D * 1000, 0, 65535).astype('<u2').tofile(out('depth.bin'))
        if S['parallax'] < 1: q['note'] = 'still camera: depth comes from the learned model only'
        if dur > a.max_s + .5: q['reason'] = f'Ready. Only the first {a.max_s:.0f} seconds are used.'
        if desk is None: q['reason'] = (q['reason'] + ' No desk or floor was found, so the hologram floats.').strip()
        res['quality'] = q; q['seconds'] = round(time.time() - T0, 1); q['cpu_seconds'] = round(time.process_time(), 1); q['steps'] = LOG; json.dump(res, open(out('solve.json'), 'w')); np.savez(out('cams.npz'), R=S['R'], t=S['t'], f=S['f'], X=S['X']); say('done', 1, q['reason'] or 'Ready'); note(json.dumps(q))
    except Fail as e:
        q.update(verdict='fail', reason=str(e), seconds=round(time.time() - T0, 1)); json.dump(dict(base, frames=[], desk=None, depth=dict(w=0, h=0), quality=q), open(out('solve.json'), 'w')); say('failed', 1, str(e)); sys.exit(2)


if __name__ == '__main__':
    try: main()
    except Fail as e:
        out = sys.argv[2]; os.makedirs(out, exist_ok=True); json.dump(dict(fps=30, w=0, h=0, frames=[], depth=dict(w=0, h=0), quality=dict(verdict='fail', reason=str(e))), open(os.path.join(out, 'solve.json'), 'w')); say('failed', 1, str(e)); sys.exit(2)
