# Plates without any of the reference's own light, shadow or beads. uv run --offline --no-project --with opencv-python-headless --with numpy python tools/ref/cleanplate.py
# Table: its slow colour is refitted from wood far from the creature, then the wood's own fine grain is put back. Above the table: inpainted.
import cv2, numpy as np
D = 'media/thread-ref/'; T = {117: (228, 258, 118, 92), 141: (230, 254, 112, 96), 147: (235, 252, 112, 100), 157: (240, 250, 128, 112)}
yy, xx = np.mgrid[:741, :440].astype(np.float32); rng = np.random.default_rng(2)
for t, (cx, cy, rx, ry) in T.items():
    a = cv2.imread(f'{D}ref{t:04d}.png')[:741, :440].astype(np.float32); hole = (((xx-cx)/rx)**2 + ((yy-cy)/ry)**2 < 1)
    s = a - cv2.GaussianBlur(a, (0, 0), 9); bead = (s.min(2) > 16) & (yy > 130) & (yy < 470) & ~((xx < 145) & (yy < 225))
    edge = 205 + (xx-120) * .13                                          # lower edge of the grey roll
    table = (yy > edge+7) & (yy < 640) & (yy < 640 + (xx-0)*.15); far = table & ((yy > 505) | (xx < 45)) & (yy < 600) & (xx > 4)
    P = np.stack([np.ones_like(xx), xx/440, yy/741, (yy/741)**2], -1); W = np.zeros_like(a)
    g = cv2.GaussianBlur(a, (0, 0), 3)
    for c in range(3):
        k, *_ = np.linalg.lstsq(P[far], np.log(g[..., c][far]+1), rcond=None); W[..., c] = np.exp(P @ k) - 1
    grain = np.clip(a / (cv2.GaussianBlur(a, (0, 0), 5) + 1), .8, 1.25); m0 = np.uint8(table & (yy < 480))
    away = np.roll(grain, -190, 0); grain = np.where(m0[..., None] > 0, away, grain)   # under the creature: grain from nearer wood
    wood = np.clip(W, 0, 90) * grain
    big = (((xx-cx)/(rx+16))**2 + ((yy-cy)/(ry+16))**2 < 1) & (yy > 125); u = np.sqrt(np.clip(1 - ((yy-cy)/(ry+16))**2, 0, 1)) * (rx+16) + 3; sl = .13
    xl, xr = np.maximum(cx-u, 147), np.minimum(cx+u, 436); src = cv2.GaussianBlur(a, (0, 0), 1.2)
    at = lambda x: cv2.remap(src, x.astype(np.float32), (yy + (x-xx)*sl).astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    k = np.clip((xx-xl)/np.maximum(xr-xl, 1), 0, 1)[..., None]; fill = at(xl)*(1-k) + at(xr)*k + cv2.GaussianBlur(rng.normal(0, 1, a.shape).astype(np.float32), (0, 0), .8)*3
    big &= xx > 147; mb = cv2.GaussianBlur(np.float32(big), (0, 0), 1.5)[..., None]; up = a*(1-mb) + fill*mb
    up = cv2.inpaint(np.uint8(np.clip(up, 0, 255)), cv2.dilate(np.uint8(bead & ~big & ~table & (yy > 150)), np.ones((5, 5))), 5, cv2.INPAINT_TELEA).astype(np.float32)
    mt = cv2.GaussianBlur(np.float32(table & (yy < 520)), (0, 0), 3)[..., None]; out = wood * mt + up * (1 - mt)
    cv2.imwrite(f'{D}clean{t:04d}.png', np.uint8(np.clip(out, 0, 255)))
