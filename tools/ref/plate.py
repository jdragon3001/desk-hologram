# Clean background plates (creature removed) from the reference, for side-by-side tests. python plate.py <full frames dir> <out dir>
# The creature hangs in front of a grey roll and a table that both run along one slant, so each hole pixel is
# interpolated along that slant between the clean pixels on either side of the hole, with fresh grain.
import sys, os, cv2, numpy as np
src, out = sys.argv[1], sys.argv[2]; os.makedirs(out, exist_ok=True); rng = np.random.default_rng(1)
T = { 117: (228, 258, 150, 112, .13), 141: (230, 254, 122, 100, .15), 147: (235, 262, 140, 122, .15), 157: (235, 262, 135, 130, .13) }
for t, (cx, cy, rx, ry, sl) in T.items():
    a = cv2.imread(f'{src}/{t:04d}.jpg')[219:960]; f = cv2.GaussianBlur(a, (0, 0), 1.2).astype(np.float32)
    yy, xx = np.mgrid[:741, :440].astype(np.float32); u = np.clip(1 - ((yy - cy) / ry) ** 2, 0, 1) ** .5 * rx + 3
    xl, xr = np.clip(cx - u, 2, 437), np.clip(cx + u, 2, 437)
    s = lambda x: cv2.remap(f, x, yy + (x - xx) * sl, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    k = np.clip((xx - xl) / np.maximum(xr - xl, 1), 0, 1)[..., None]; p = s(xl) * (1 - k) + s(xr) * k
    p += cv2.GaussianBlur(rng.normal(0, 1, p.shape).astype(np.float32), (0, 0), .8) * 3
    m = np.zeros((741, 440), np.uint8); cv2.ellipse(m, (cx, cy), (rx, ry), 0, 0, 360, 255, -1); m = cv2.GaussianBlur(m, (0, 0), 5)[..., None] / 255.
    cv2.imwrite(f'{out}/plate{t:04d}.png', np.uint8(np.clip(p * m + a * (1 - m), 0, 255))); cv2.imwrite(f'{out}/ref{t:04d}.png', a)
