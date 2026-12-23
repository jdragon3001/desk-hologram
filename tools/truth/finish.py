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
BANK = {}
def grain(shape, rng):
    """Unit grain, slightly blotchy as a webcam's own cleaning leaves it: one big field, a new place and flip each frame."""
    h, w = shape[:2]
    if (h, w) not in BANK:
        r = np.random.default_rng(7); n = r.standard_normal((h + 512, w + 512, 3), np.float32); m = cv2.GaussianBlur(n, (0, 0), .7); n = .55 * n + .45 * m / m.std(); BANK[h, w] = n / n.std()
    y, x = rng.integers(0, 512, 2); n = BANK[h, w][y:y + h, x:x + w]; n = n[::-1] if rng.random() < .5 else n; n = n[:, ::-1] if rng.random() < .5 else n; return n if rng.random() < .5 else -n
LUT = (srgb(shoulder(np.linspace(0, 4, 65536))) * 255).astype(np.float32)
def webcam(lin, exposure, rng, a=2e-6, b=1.2e-4, blur=.55, black=.002):
    """Lens softness, then shot and read noise in linear light, then the display curve; 8 bit with dither."""
    x = np.maximum(lin, 0).astype(np.float32) * np.float32(exposure); x = cv2.GaussianBlur(x, (0, 0), blur) if blur else x; x = x + grain(x.shape, rng) * np.sqrt(np.float32(a) + np.float32(b) * np.minimum(x, 1.5)); x = np.maximum(x, 0) * (1 - black) + black
    y = LUT[(np.minimum(x, 4) * (65535 / 4)).astype(np.uint16)]; d = grain(x.shape, rng)[..., :1]; return np.clip(y + .5 + .3 * d, 0, 255).astype(np.uint8)
def encoder(path, w, h, fps, crf=15): return subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{w}x{h}', '-r', str(fps), '-i', '-', '-c:v', 'libx264', '-crf', str(crf), '-preset', 'medium', '-g', '15', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'iec61966-2-1', '-vf', 'scale=out_color_matrix=bt709:out_range=tv', '-color_range', 'tv', '-movflags', '+faststart', path], stdin=subprocess.PIPE)
def depth_mask(p):
    c = exr(p); z = next(v for k, v in c.items() if 'Depth' in k or k.endswith('.Z')); i = next(v for k, v in c.items() if 'Material Index' in k or 'IndexMA' in k); z = z[..., 0] if z.ndim == 3 else z; i = i[..., 0] if i.ndim == 3 else i
    return np.clip(np.where(z > 60, 0, z) * 1000 + .5, 0, 65535).astype('<u2'), np.select([i == 8, i == 9, i == 10, i == 11], [1, 2, 3, 4], 0).astype(np.uint8)
def join(plate, x, soft=14):
    """The still room everywhere, the new frame where the person or their shadow changes it, with a soft edge."""
    a = x.any(2); r, c = np.where(a.any(1))[0], np.where(a.any(0))[0]; H, W = a.shape
    ramp = lambda n, lo, hi: np.minimum(np.where(lo > 0, (np.arange(n) - lo) / soft, 1), np.where(hi < n - 1, (hi - np.arange(n)) / soft, 1)).clip(0, 1); q = lambda t: t * t * (3 - 2 * t); w = (q(ramp(H, r[0], r[-1]))[:, None] * q(ramp(W, c[0], c[-1]))[None]).astype(np.float32)
    lp, lx = (np.log(cv2.GaussianBlur(np.maximum(v, 0), (0, 0), 1.5) + .004) for v in (plate, x)); d = cv2.GaussianBlur(cv2.dilate(np.abs(lp - lx).max(2), np.ones((5, 5))), (0, 0), 2); d = np.clip((d - .008) / .05, 0, 1); w = (w * d * d * (3 - 2 * d))[..., None]
    return cv2.resize(plate * (1 - w) + x * w, (1280, 720), interpolation=cv2.INTER_CUBIC)
START = {'t04-cup-desk': 22}        # first frame used (even): before it the hand came up through the desk
GROW = {'t04-cup-desk': .005}      # the palm stopped 2 mm under the unseen ball: a bigger ball rests in it. gap = |skin - centre| - radius, so every gap falls by the same 5 mm
def grow(J, by):
    J['ball']['radius'] = round(J['ball']['radius'] + by, 5); ev = []
    for q, h in J['hands'].items():
        g = np.round(np.array(h['gap']) - by, 5); h['gap'] = g.tolist()
        for k in range(6):
            for f in range(len(g) - 1):
                a, b = g[f, k], g[f + 1, k]
                if (a > 0) != (b > 0): t = (f + a / (a - b)) / J['fps']; ev.append(dict(type='begin' if a > 0 else 'end', hand=q, part=k, t=round(float(t), 4), held=any(e['begin'] <= t <= e['end'] for e in J['holds'])))
    J['contacts'] = sorted(ev, key=lambda e: e['t'])
def touch(name):
    d = f'{RAW}/{name}'; J = json.load(open(d + '/truth.json')); n = J['frames']; have = len([x for x in os.listdir(d + '/b') if x[4:] == '.exr']); o = f'{PUB}/touch/{name}'; os.makedirs(o, exist_ok=True); noise = dict(a=2e-6, b=1.2e-4, blur=.55, black=.002); rng = np.random.default_rng(1)
    if name in GROW: grow(J, GROW[name])
    if have < n:          # the end was left out on purpose (`stop` in touch.py): cut the truth to match
        cut = lambda v: v[:have] if isinstance(v, list) and len(v) == n else {k: cut(x) for k, x in v.items()} if isinstance(v, dict) else v
        J.update({k: cut(J[k]) for k in ('hands', 'ball')}, frames=have, contacts=[e for e in J['contacts'] if e['t'] < have / J['fps']]); n = have
    s0 = START.get(name, 0)
    if s0:
        tail = lambda v: v[s0:] if isinstance(v, list) and len(v) == n else {k: tail(x) for k, x in v.items()} if isinstance(v, dict) else v; dt = s0 / J['fps']
        J.update({k: tail(J[k]) for k in ('hands', 'ball')}, frames=n - s0, contacts=[{**e, 't': round(e['t'] - dt, 4)} for e in J['contacts'] if e['t'] >= dt], holds=[{**e, 'begin': round(e['begin'] - dt, 4), 'end': round(e['end'] - dt, 4)} for e in J['holds']])
    enc = encoder(o + '/clip.part.mp4', 1280, 720, J['fps']); plate = rgb(d + '/plate.exr').astype(np.float32)
    for f in range(s0, n): enc.stdin.write(webcam(join(plate, rgb(f'{d}/b/{f:04d}.exr').astype(np.float32), 90 if 'desk' in name else 14), J['exposure'], rng, **noise).tobytes())
    enc.stdin.close(); assert enc.wait() == 0; os.replace(o + '/clip.part.mp4', o + '/clip.mp4')
    with open(o + '/depth.bin', 'wb') as Z, open(o + '/mask.bin', 'wb') as K:
        for f in range(s0, n, J['depth'].get('every', 1)): z, k = depth_mask(f'{d}/t/{f:04d}.exr'); Z.write(z.tobytes()); K.write(k.tobytes())
    J['noise'] = noise; J['clip'] = 'clip.mp4'; json.dump(J, open(o + '/truth.json', 'w')); print('published', name)
def layer(c, *names): return next(v for k, v in c.items() if any(n in k for n in names))
def save_exr(p, x):
    with OpenEXR.File({'compression': OpenEXR.ZIP_COMPRESSION, 'type': OpenEXR.scanlineimage}, {'RGB': np.ascontiguousarray(x[..., :3].astype(np.float16))}) as f: f.write(p)
def png(p, lin, e): cv2.imwrite(p, cv2.cvtColor((srgb(shoulder(np.maximum(lin, 0) * e)) * 255 + .5).astype(np.uint8), cv2.COLOR_RGB2BGR))
def rooms(name):
    d = f'{RAW}/rooms/{name}'; J = json.load(open(d + '/truth.json')); o = f'{PUB}/rooms/{name}'; os.makedirs(o, exist_ok=True); x = rgb(d + '/b.exr'); z, _ = depth_mask(d + '/t.exr'); z.tofile(o + '/depth.bin'); save_exr(o + '/linear.exr', x); png(o + '/picture.png', x, J['exposure'])
    noise = dict(a=2e-6, b=1.2e-4, blur=.55, black=.002); rng = np.random.default_rng(1); enc = encoder(o + '/clip.part.mp4', 1280, 720, 30)       # the still as a webcam would send it: 3 s of living grain
    for f in range(90): enc.stdin.write(webcam(x, J['exposure'], rng, **noise).tobytes())
    enc.stdin.close(); assert enc.wait() == 0; os.replace(o + '/clip.part.mp4', o + '/clip.mp4'); J.update(noise=noise, clip='clip.mp4', picture='picture.png', linear='linear.exr', depth=dict(file='depth.bin', w=1280, h=720, type='uint16', unit='mm')); json.dump(J, open(o + '/truth.json', 'w')); print('published', name)
BALL = (1, .35, .56)
def light(name):
    d = f'{RAW}/light/{name}'; J = json.load(open(d + '/truth.json')); o = f'{PUB}/light/{name}'; os.makedirs(o, exist_ok=True); L = 4 / J['exposure']
    for w in ('empty', 'hand'):
        a, b = rgb(f'{d}/{w}-room.exr'), rgb(f'{d}/{w}-ball.exr'); on = a + b * L * np.array(BALL, np.float32); t = exr(f'{d}/{w}-t.exr'); z, k = depth_mask(f'{d}/{w}-t.exr'); z.tofile(f'{o}/{w}-depth.bin'); k.tofile(f'{o}/{w}-mask.bin')
        for n, x in (('off', a), ('on', on), ('unit', b)): save_exr(f'{o}/{w}-{n}.exr', x)
        for n, x in (('off', a), ('on', on)): png(f'{o}/{w}-{n}.png', x, J['exposure'])
        png(f'{o}/{w}-albedo.png', layer(t, 'Diffuse Color', 'DiffCol'), 1)
    J['ball'].update(color=BALL, radiance=round(L, 4), intensity=round(L * np.pi * .01, 5), note='on = off + unit * radiance * color, exactly: light only adds. intensity = radiance * pi * r^2'); J['files'] = '{empty|hand}-{off|on|unit}.exr linear, -{off|on}.png display, -depth.bin uint16 mm 1280x720, -mask.bin uint8, -albedo.png sRGB'; json.dump(J, open(o + '/truth.json', 'w')); print('published', name)
def move(name):
    d = f'{RAW}/{name}'; J = json.load(open(d + '/truth.json')); o = f'{PUB}/move/{name}'; os.makedirs(o, exist_ok=True); noise = dict(a=1e-6, b=6e-5, blur=.6, black=.002); rng = np.random.default_rng(1); enc = encoder(o + '/clip.part.mp4', 1920, 1080, 30, 17)
    for f in range(J['frames']): enc.stdin.write(webcam(cv2.resize(rgb(f'{d}/b/{f:04d}.exr').astype(np.float32), (1920, 1080), interpolation=cv2.INTER_CUBIC), J['exposure'], rng, **noise).tobytes())
    enc.stdin.close(); assert enc.wait() == 0; os.replace(o + '/clip.part.mp4', o + '/clip.mp4')
    with open(o + '/depth.bin', 'wb') as Z:
        for f in range(0, J['frames'], 10): Z.write(depth_mask(f'{d}/t/{f:04d}.exr')[0].tobytes())
    J['noise'] = noise; json.dump(J, open(o + '/truth.json', 'w')); print('published', name)
def trackcheck(name):
    """Follow the picture itself around each point with optical flow and compare with the written tracks."""
    o = f'{PUB}/move/{name}'; J = json.load(open(o + '/truth.json')); T = np.array([p['px'] for p in J['points']], np.float32); Vz = np.array([p['visible'] for p in J['points']]); prev, err, F0 = None, [], []
    for f, im in enumerate(frames(o + '/clip.mp4')):
        g = cv2.cvtColor(im, cv2.COLOR_BGR2GRAY)
        if prev is not None:
            q, st, _ = cv2.calcOpticalFlowPyrLK(prev, g, (T[:, f - 1] - .5).reshape(-1, 1, 2), None, winSize=(41, 41), maxLevel=4); e = np.linalg.norm(q[:, 0] + .5 - T[:, f], axis=1); err += [x for x, a, b, c in zip(e, st[:, 0], Vz[:, f], Vz[:, f - 1]) if a and b and c]
        if f in (3, 45, 87): v = im.copy(); [cv2.circle(v, (int(x), int(y)), 9, (0, 255, 0) if s else (0, 0, 255), 2) for (x, y), s in zip(T[:, f], Vz[:, f])]; F0.append(cv2.resize(v, (960, 540)))
        prev = g
    cv2.imwrite(f'{RAW}/{name}-check.jpg', np.vstack(F0)); print(f'{name}: found flow against true track, per frame: median {np.median(err):.3f} px, 95% {np.percentile(err, 95):.3f} px, n {len(err)}')
def planecheck(name):
    """Depth file + camera must put desk pixels on the written desk plane."""
    J = json.load(open(f'{PUB}/rooms/{name}/truth.json')); c = J['camera']; z = np.fromfile(f'{PUB}/rooms/{name}/depth.bin', '<u2').reshape(720, 1280) / 1000; v, u = np.mgrid[0:720, 0:1280] + .5; P = np.stack([(u - c['cx']) / c['fx'] * z, -(v - c['cy']) / c['fy'] * z, -z], -1) @ quat(c['quat']).T + c['pos']; y = P[..., 1] - J['room']['desk']['y']; m = np.abs(y) < .01; print(f"{name}: found desk pixels {m.mean() * 100:.0f}%, height error median {np.median(y[m]) * 1000:.2f} mm, spread {y[m].std() * 1000:.2f} mm, depth {z.min():.2f}..{z.max():.2f}")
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
        vis = [np.mean([Wd[f // J['depth'].get('every', 1)][int(np.clip(T[q][f][j][1] / 2, 0, 359)), int(np.clip(T[q][f][j][0] / 2, 0, 639))] / 1000 - Dz[q][f][j] for f in range(J['frames'])]) for j in (8, 9)]
        print(f"{name} {q}: found {np.sum(seen[q])}/{want[q]} in-view frames; median 2D gap to truth {np.median(px) if len(px) else -1:.1f} px, tips {np.median(px[:, [4, 8, 12, 16, 20]]) if len(px) else -1:.1f} px; per joint %palm {np.round(np.median(er, 0) * 100).astype(int).tolist() if len(er) else ''}")
    n = len(tiles) // 3 * 3; cv2.imwrite(f'{RAW}/{name}-check.jpg', np.vstack([np.hstack(tiles[i:i + 3]) for i in range(0, n, 3)]))
if __name__ == '__main__':
    [globals()[sys.argv[1]](n) for n in sys.argv[2:]]
