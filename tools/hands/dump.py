# The same hand model as the app, run natively without a browser (for when the GPU queue is full). Same output as dump.mjs.
# uv run --offline --with mediapipe --with opencv-python-headless python -I tools/hands/dump.py <out folder> <clip.mp4[@start,seconds][=name]>...
import sys, os, json, time, cv2, numpy as np, mediapipe as mp
from mediapipe.tasks.python import vision, BaseOptions
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))); out = sys.argv[1]; os.makedirs(out, exist_ok=True)
def make(): return vision.HandLandmarker.create_from_options(vision.HandLandmarkerOptions(base_options=BaseOptions(model_asset_path=ROOT + '/vendor/models/hand_landmarker.task'), running_mode=vision.RunningMode.VIDEO, num_hands=2, min_hand_detection_confidence=.4, min_hand_presence_confidence=.45, min_tracking_confidence=.45))
def look(d, im, ts): return d.detect_for_video(mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(im, cv2.COLOR_BGR2RGB)), ts)
def rows(r, q):
    o = []
    for L, W, H in zip(r.hand_landmarks, r.hand_world_landmarks, r.handedness):
        cut = q and any(not .02 < v < .98 for j in (0, 5, 9, 17) for v in (L[j].x, L[j].y)); s = H[0].score; k = q or (0, 0, 1, 1)
        o.append({'apparent': H[0].category_name.lower(), 'score': round(s * .5 if cut else min(1, s * 1.02) if q else s, 3), 'zoomed': int(bool(q)), 'lm': [round(v, 5) for p in L for v in (k[0] + p.x * k[2], k[1] + p.y * k[3], p.z)], 'world': [round(v, 5) for p in W for v in (p.x, p.y, p.z)]})
    return o
for a in sys.argv[2:]:
    f, _, name = a.partition('='); name = name or os.path.splitext(os.path.basename(f.split('@')[0]))[0]; f, _, cut = f.partition('@'); a0, n0 = map(float, (cut or '0,1e9').split(',')); v = cv2.VideoCapture(f); fps = v.get(5); v.set(0, a0 * 1000); most = n0 * fps; step = max(1, round(fps / 30)); fps /= step; full, near, F, i = make(), make(), [], -1
    spot = json.load(open(ROOT + f'/media/truth/touch/{name}/truth.json')) if '/truth/touch/' in f else None
    while True:
        ok, im = v.read(); i += 1
        if not ok or i > most: break
        if i % step: continue
        h, w = im.shape[:2]; k = min(1, 640 / max(w, h)); im = cv2.resize(im, (round(w * k), round(h * k)), interpolation=cv2.INTER_AREA); h, w = im.shape[:2]; bw = .5; bh = min(1, bw * w / h); cx, cy = .5, .5
        if spot: c = spot['camera']; q = np.array(c['quat']); R = lambda p, q=q: p - 2 * q[3] * np.cross(q[:3], p) + 2 * np.cross(q[:3], np.cross(q[:3], p)); p = R(np.array(spot['ball']['home']) - c['pos']); cx, cy = (c['cx'] - c['fx'] * p[0] / p[2]) / 1280, (c['cy'] + c['fy'] * p[1] / p[2]) / 720
        x, y = min(1 - bw, max(0, cx - bw / 2)), min(1 - bh, max(0, cy - bh / 2)); X, Y, W, H = round(x * w), round(y * h), round(bw * w), round(bh * h); t0 = time.time(); ts = round(i * 1000 / fps / step)
        F.append({'hands': rows(look(near, cv2.resize(im[Y:Y + H, X:X + W], (384, 384)), ts), (x, y, bw, bh)) + rows(look(full, im, ts), None), 'ms': round((time.time() - t0) * 1000, 1)})
    json.dump({'src': f, 'fps': fps, 'mirror': False, 'delegate': 'native CPU', 'w': w, 'h': h, 'frames': F}, open(f'{out}/{name}.json', 'w')); print(name, len(F), 'frames, hands per frame', round(sum(len(x['hands']) for x in F) / max(1, len(F)), 2), 'median ms', sorted(x['ms'] for x in F)[len(F) // 2], flush=True)
