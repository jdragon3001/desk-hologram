# Measures the reference creature: colour, size, thickness and rhythm. Usage: python measure.py <dir of full 440x960 frames 0001.jpg..>
import sys, glob
import numpy as np
from PIL import Image, ImageFilter
d = sys.argv[1]; rows = []
def luma(a): return a @ np.array([.2126, .7152, .0722])
for f in sorted(glob.glob(d + '/*.jpg'))[:346]:
    im = Image.open(f).convert('RGB').crop((0, 265, 440, 595)); a = np.asarray(im, float)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    m = (np.minimum(r, b) - g > 14) & (r > 85) & (r - b < 70)          # pink light, not lamp red, not wood
    L = luma(a); e = np.asarray(Image.fromarray(np.uint8(m * 255)).filter(ImageFilter.MinFilter(3))) > 0
    ys, xs = np.nonzero(m); n = len(xs)
    q = lambda v, p: float(np.percentile(v, p)) if len(v) else 0
    rows.append([n, e.sum() / max(n, 1), q(xs, 97) - q(xs, 3), q(ys, 97) - q(ys, 3), *[q(a[m][:, c], 50) for c in range(3)]])
R = np.array(rows); thick = R[:, 1]
s = np.convolve(thick, np.ones(3) / 3, 'same')
pk = [i for i in range(2, len(s) - 2) if s[i] == s[i-4 if i > 3 else 0:i+5].max() and s[i] > np.median(s[max(0, i-20):i+20]) * 1.08]
print('dash (thick) peaks at frame', [p + 1 for p in pk]); print('gaps', np.diff(pk), 'median', np.median(np.diff(pk)) / 30, 's')
for i in range(0, len(R), 6): print(i + 1, ' '.join(f'{v:7.2f}' for v in R[i]))
def col(fr, name):
    a = np.concatenate([np.asarray(Image.open(f'{d}/{i:04d}.jpg').convert('RGB').crop((60, 380, 340, 560)), float).reshape(-1, 3) for i in fr])
    L = luma(a); m = (np.minimum(a[:, 0], a[:, 2]) - a[:, 1] > 8)
    for lo, hi in [(60, 90), (90, 120), (120, 150), (150, 180), (180, 210), (210, 235), (235, 256)]:
        k = (L >= lo) & (L < hi) & (m | (L > 200)); 
        if k.sum() > 20: print(name, f'luma {lo}-{hi}: n={k.sum()} sRGB', np.round(np.median(a[k], 0)).astype(int))
col(range(138, 143), 'shell'); col(range(145, 153), 'threads'); col(range(116, 127), 'white burst')
