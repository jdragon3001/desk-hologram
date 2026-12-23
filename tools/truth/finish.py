"""Turn renders into the published set, then check it with the real hand model.
media/truth/_assets/py/bin/python -I tools/truth/finish.py touch <clip> [...]    -> media/truth/touch/<clip>/{clip.mp4,truth.json,depth.bin,mask.bin}
                                                          check <clip> [...]     -> MediaPipe against the truth joints
display = sRGB(shoulder(noise(linear * exposure))), shoulder(x) = x below .7, .7 + .3 (1 - exp(-(x-.7)/.3)) above."""
import sys, os, json, glob, subprocess, shutil
import numpy as np, OpenEXR, cv2
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../..')); RAW = ROOT + '/out/truth'; PUB = ROOT + '/media/truth'
def exr(p):
    with OpenEXR.File(p) as f: return {k: np.asarray(v.pixels) for part in f.parts for k, v in part.channels.items()}
def rgb(p): c = exr(p); return c['RGB'] if 'RGB' in c else next(v for k, v in c.items() if k.endswith('RGB') or v.ndim == 3)[..., :3]
def srgb(x): x = np.clip(x, 0, 1); return np.where(x <= .0031308, x * 12.92, 1.055 * x ** (1 / 2.4) - .055)
def shoulder(x): return np.where(x < .7, x, .7 + .3 * (1 - np.exp(-(np.maximum(x, .7) - .7) / .3)))
def webcam(lin, exposure, rng, a=2e-6, b=1.2e-4, blur=.55, black=.002):
    """Lens softness, then shot + read noise in linear light, slightly blotchy as a webcam's own cleaning leaves it."""
    x = np.maximum(lin, 0) * exposure; x = cv2.GaussianBlur(x.astype(np.float32), (0, 0), blur) if blur else x; n = rng.normal(size=x.shape).astype(np.float32); m = cv2.GaussianBlur(n, (0, 0), .7); n = .55 * n + .45 * m / m.std(); n /= n.std()
    return srgb(shoulder(np.maximum(x + n * np.sqrt(a + b * np.minimum(x, 1.5)), 0) * (1 - black) + black))
def encoder(path, w, h, fps, crf=15): return subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{w}x{h}', '-r', str(fps), '-i', '-', '-c:v', 'libx264', '-crf', str(crf), '-preset', 'medium', '-g', '15', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'iec61966-2-1', '-vf', 'scale=out_color_matrix=bt709:out_range=tv', '-color_range', 'tv', '-movflags', '+faststart', path], stdin=subprocess.PIPE)
def depth_mask(p):
    c = exr(p); z = next(v for k, v in c.items() if 'Depth' in k or k.endswith('.Z')); i = next(v for k, v in c.items() if 'Material Index' in k or 'IndexMA' in k); z = z[..., 0] if z.ndim == 3 else z; i = i[..., 0] if i.ndim == 3 else i
    return np.clip(np.where(z > 60, 0, z) * 1000 + .5, 0, 65535).astype('<u2'), np.select([i == 8, i == 9, i == 10, i == 11], [1, 2, 3, 4], 0).astype(np.uint8)
def touch(name):
    d = f'{RAW}/{name}'; J = json.load(open(d + '/truth.json')); n = J['frames']; o = f'{PUB}/touch/{name}'; os.makedirs(o, exist_ok=True); noise = dict(a=2e-6, b=1.2e-4, blur=.55, black=.002); rng = np.random.default_rng(1)
    enc = encoder(o + '/clip.part.mp4', 1280, 720, J['fps'])
    for f in range(n): enc.stdin.write((webcam(rgb(f'{d}/b/{f:04d}.exr'), J['exposure'], rng, **noise) * 255 + rng.uniform(0, 1, (720, 1280, 1))).clip(0, 255).astype(np.uint8).tobytes())
    enc.stdin.close(); assert enc.wait() == 0; os.replace(o + '/clip.part.mp4', o + '/clip.mp4')
    with open(o + '/depth.bin', 'wb') as Z, open(o + '/mask.bin', 'wb') as K:
        for f in range(n): z, k = depth_mask(f'{d}/t/{f:04d}.exr'); Z.write(z.tobytes()); K.write(k.tobytes())
    J['noise'] = noise; J['clip'] = 'clip.mp4'; json.dump(J, open(o + '/truth.json', 'w')); print('published', name)
def project(J, P): c = J['camera']; P = np.asarray(P); R = quat(c['quat']); q = (P - np.array(c['pos'])) @ R; return np.stack([c['cx'] - c['fx'] * q[..., 0] / q[..., 2], c['cy'] + c['fy'] * q[..., 1] / q[..., 2]], -1), -q[..., 2]
def quat(q): x, y, z, w = q; return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
def frames(path):
    v = cv2.VideoCapture(path)
    while True:
        ok, f = v.read()
        if not ok: break
        yield f
def check(name, sheet=True):
    import mediapipe as mp
    from mediapipe.tasks.python import vision, BaseOptions
    o = f'{PUB}/touch/{name}'; J = json.load(open(o + '/truth.json')); det = vision.HandLandmarker.create_from_options(vision.HandLandmarkerOptions(base_options=BaseOptions(model_asset_path=ROOT + '/vendor/models/hand_landmarker.task'), running_mode=vision.RunningMode.VIDEO, num_hands=2, min_hand_detection_confidence=.5, min_tracking_confidence=.5))
    T = {q: project(J, h['joints'])[0] for q, h in J['hands'].items()}; seen = {q: [] for q in T}; want = {q: 0 for q in T}; E = {q: [] for q in T}; tiles = []; Wd = np.fromfile(o + '/depth.bin', '<u2').reshape(-1, 360, 640); Dz = {q: project(J, h['joints'])[1] for q, h in J['hands'].items()}
    for f, im in enumerate(frames(o + '/clip.mp4')):
        r = det.detect_for_video(mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(im, cv2.COLOR_BGR2RGB)), int(f * 1000 / 30)); L = [np.array([[p.x * 1280, p.y * 720] for p in h]) for h in r.hand_landmarks]
        for q in T:
            t = T[q][f]; ins = ((t > [0, 0]) & (t < [1280, 720])).all(1).mean() > .8
            size = np.linalg.norm(t[0] - t[9]) + 1
            best = min(L, key=lambda l: np.linalg.norm(l - t, axis=1).mean(), default=None); hit = best is not None and np.linalg.norm(best - t, axis=1).mean() < .5 * size
            if ins: want[q] += 1; seen[q].append(hit)
            if hit and ins: E[q].append(np.concatenate([(best - t) / size, [[size, 0]]]))
        if f % max(1, J['frames'] // 12) == 3:
            v = im.copy()
            for l in L: [cv2.circle(v, tuple(int(x) for x in p), 4, (0, 255, 0), -1) for p in l]
            for q in T: [cv2.circle(v, tuple(int(x) for x in p), 6, (0, 0, 255), 1) for p in T[q][f]]
            c, z = project(J, J['ball']['centre'][f]); cv2.circle(v, tuple(int(x) for x in c), int(J['camera']['fx'] * J['ball']['radius'] / z), (255, 160, 0), 1); tiles.append(cv2.resize(v, (640, 360)))
    for q in T:
        e = np.array(E[q]) if E[q] else np.zeros((0, 22, 2)); er = np.linalg.norm(e[:, :21], axis=2); px = er * e[:, 21:, 0] if len(e) else er
        vis = [np.mean([Wd[f][int(np.clip(T[q][f][j][1] / 2, 0, 359)), int(np.clip(T[q][f][j][0] / 2, 0, 639))] / 1000 - Dz[q][f][j] for f in range(J['frames'])]) for j in (8, 9)]
        print(f"{name} {q}: found {np.sum(seen[q])}/{want[q]} in-view frames; median 2D gap to truth {np.median(px) if len(px) else -1:.1f} px, tips {np.median(px[:, [4, 8, 12, 16, 20]]) if len(px) else -1:.1f} px; per joint %palm {np.round(np.median(er, 0) * 100).astype(int).tolist() if len(er) else ''}")
    n = len(tiles) // 3 * 3; cv2.imwrite(f'{RAW}/{name}-check.jpg', np.vstack([np.hstack(tiles[i:i + 3]) for i in range(0, n, 3)]))
if __name__ == '__main__':
    for n in sys.argv[2:]: globals()[sys.argv[1]](n)
