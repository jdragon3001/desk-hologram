# /// script
# dependencies = ["pillow", "numpy", "scipy"]
# ///
"""Real terrain from the free AWS elevation tiles into assets/mountain/height.bin (uint16, 512 x 512) + json."""
import io, json, math, urllib.request, numpy as np
from PIL import Image
from scipy.ndimage import map_coordinates
lat, lon, z, span, N = 45.9766, 7.6585, 13, 9000., 512
n = 2 ** z; fx = (lon + 180) / 360 * n; fy = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n
mpp = 156543.03392 * math.cos(math.radians(lat)) / n; half = span / 2 / mpp / 256; x0, x1, y0, y1 = int(fx - half), int(fx + half), int(fy - half), int(fy + half)
big = np.zeros(((y1 - y0 + 1) * 256, (x1 - x0 + 1) * 256), np.float32)
for y in range(y0, y1 + 1):
    for x in range(x0, x1 + 1):
        r = urllib.request.Request(f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png", headers={"User-Agent": "desk-hologram"})
        a = np.asarray(Image.open(io.BytesIO(urllib.request.urlopen(r, timeout=30).read())).convert("RGB")).astype(np.float32); big[(y - y0) * 256:(y - y0 + 1) * 256, (x - x0) * 256:(x - x0 + 1) * 256] = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
g = np.linspace(-half * 256, half * 256, N); X, Y = np.meshgrid(g + (fx - x0) * 256, g + (fy - y0) * 256); h = map_coordinates(big, [Y, X], order=1); lo, hi = float(h.min()), float(h.max())
((h - lo) / (hi - lo) * 65535).astype(np.uint16).tofile("assets/mountain/height.bin"); json.dump(dict(n=N, span=span, low=lo, high=hi, name="Matterhorn", source="AWS Terrain Tiles (Mapzen, SRTM and others)"), open("assets/mountain/height.json", "w")); print(lo, hi)
