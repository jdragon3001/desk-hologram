"""Ray-cast desk room with exact truth, for solver tests.  synth.py <out folder> [walk|tripod|pan|bent] [seconds]   (bent: its own path, and a lens bend k1 = -0.12)
Writes clip.mp4 and truth.json {fps,w,h,f,w2c (OpenCV, metres), points (6 desk points)}, depth0.npy style depth on request."""
import sys, os, json, glob, subprocess, numpy as np, cv2
from scipy.spatial.transform import Rotation as Ro
_K = float(os.environ.get('SYNTH_SCALE', 1)); W, H, F0, FPS = int(1920 * _K), int(1080 * _K), 1450. * _K, 30
def textures():
    here = os.path.dirname(os.path.abspath(__file__)); fs = [f for n in ('wood_floor', 'fabric_pattern_05', 'brick_wall_001', 'plywood', 'concrete_wall_003') for f in glob.glob(here + f'/../../media/truth/_assets/poly/tex/{n}/diff.jpg')]; t = [cv2.resize(cv2.imread(f), (1024, 1024), interpolation=cv2.INTER_AREA) for f in fs[:5]]; rng = np.random.default_rng(4)
    while len(t) < 5:
        n = sum(cv2.resize(rng.random((2 ** k, 2 ** k, 3)).astype(np.float32), (1024, 1024), interpolation=cv2.INTER_CUBIC) / 1.5 ** (k - 2) for k in range(2, 10)); n = (n - n.min()) / np.ptp(n); t.append((n * np.array([90, 130, 190]) * (.6 + .1 * len(t)) + 20).clip(0, 255).astype(np.uint8))
    return t
# boxes: centre, half size, texture, metres per tile;  desk top is y = 0, y up
BOX = [((0, -.02, 0), (.8, .02, .45), 0, 1.), ((-.35, .09, -.15), (.09, .09, .06), 1, .3), ((.3, .05, -.1), (.05, .05, .05), 2, .25), ((.05, .015, .12), (.14, .015, .1), 3, .4), ((.5, .16, -.3), (.05, .16, .05), 4, .3), ((0, .6, -1.6), (2.5, 1.5, .02), 1, 1.6), ((-2, .6, 0), (.02, 1.5, 2.5), 2, 1.7), ((2, .6, 0), (.02, 1.5, 2.5), 3, 1.7), ((0, -.75, 0), (2.5, .02, 2.5), 4, 1.2)]
def cast(R, t, tex, w=W, h=H, f=F0, img=True, k1=0.):
    C = -R.T @ t; x, y = np.meshgrid((np.arange(w) + .5 - w / 2) / f, (np.arange(h) + .5 - h / 2) / f); x0, y0 = x, y
    for _ in range(30 if k1 else 0): q = 1 + k1 * (x * x + y * y); x, y = x0 / q, y0 / q
    d = np.stack([x, y, np.ones_like(x)], -1).astype(np.float32) @ R.astype(np.float32); inv = 1 / np.where(np.abs(d) < 1e-9, 1e-9, d); best = np.full((h, w), 1e9, np.float32); out = np.zeros((h, w, 3), np.uint8)
    for c, s, k, m in BOX:
        a, b = (np.array(c) - s - C) * inv, (np.array(c) + s - C) * inv; lo, hi = np.minimum(a, b), np.maximum(a, b); n = lo.max(-1); hit = (n < hi.min(-1)) & (n > .01) & (n < best); best[hit] = n[hit]
        if not img: continue
        ax = lo.argmax(-1)[hit]; p = C + d[hit] * n[hit][:, None]; uv = np.where((ax == 0)[:, None], p[:, [2, 1]], np.where((ax == 1)[:, None], p[:, [0, 2]], p[:, [0, 1]])); q = (uv / m * 1024 % 1024).astype(np.float32); shade = np.array([.75, 1., .88])[ax]
        if len(q): out[hit] = np.concatenate([cv2.remap(tex[k], q[i:i + 30000, 0][None], q[i:i + 30000, 1][None], cv2.INTER_LINEAR, borderMode=cv2.BORDER_WRAP)[0] for i in range(0, len(q), 30000)]) * shade[:, None]
    return best, out
def path(kind, n):
    s = np.linspace(0, 1, n); rng = np.random.default_rng(2); wob = lambda a: sum(a / k * np.sin(2 * np.pi * (k * s * n / FPS * .5 + rng.random())) for k in (1, 2, 4))
    if kind == 'walk': an = np.radians(-35 + 70 * s); C = np.stack([1. * np.sin(an) + wob(.012), .45 + .1 * s + wob(.01), 1. * np.cos(an) + wob(.012)], 1); T = np.array([0, .03, 0]) + np.stack([wob(.01), wob(.01), 0 * s], 1)
    elif kind == 'bent': an = np.radians(30 - 60 * s); C = np.stack([.85 * np.sin(an) + wob(.012), .55 - .15 * s + wob(.01), .85 * np.cos(an) + wob(.012)], 1); T = np.array([.03, .02, .02]) + np.stack([wob(.01), wob(.01), 0 * s], 1)
    elif kind == 'tripod': C = np.tile([.1, .5, 1.], (n, 1)) + np.stack([wob(.0015), wob(.0015), wob(.0015)], 1); T = np.array([0, .05, 0]) + np.stack([wob(.003), wob(.003), 0 * s], 1)
    else: C = np.tile([.0, .5, 1.1], (n, 1)) + np.stack([.05 * s, wob(.005), wob(.005)], 1); T = np.stack([-.7 + 1.4 * s, .0 * s + wob(.01), 0 * s - .2], 1)
    out = []
    for c, g in zip(C, T): z = g - c; z /= np.linalg.norm(z); x = np.cross(z, [0, 1, 0]); x /= np.linalg.norm(x); R = np.stack([x, np.cross(z, x), z]); out.append(np.c_[R, -R @ c])
    return np.array(out)
if __name__ == '__main__':
    out, kind, sec = sys.argv[1], (sys.argv[2:] or ['walk'])[0], float((sys.argv[3:] or ['6'])[0]); os.makedirs(out, exist_ok=True); tex = textures(); k1 = -.12 if kind == 'bent' else 0.; E = path(kind, int(sec * FPS)); rng = np.random.default_rng(0)
    p = subprocess.Popen(['ffmpeg', '-y', '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-', '-c:v', 'libx264', '-crf', '20', '-pix_fmt', 'yuv420p', out + '/clip.mp4'], stdin=subprocess.PIPE)
    for e in E: _, im = cast(e[:, :3], e[:, 3], tex, k1=k1); im = cv2.GaussianBlur(im, (0, 0), .8).astype(np.float32) + rng.normal(0, 3, im.shape); p.stdin.write(im.clip(0, 255).astype(np.uint8).tobytes())
    p.stdin.close(); p.wait(); json.dump(dict(fps=FPS, w=W, h=H, f=F0, lens_k1=k1, w2c=E.tolist(), points=[[-.5, 0, .2], [.5, 0, .2], [0, 0, .3], [-.2, 0, .3], [.2, 0, -.3], [-.1, 0, -.3]]), open(out + '/truth.json', 'w')); print('ok', len(E))
