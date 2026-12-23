# NYUv2 validation pictures with Kinect depth -> media/truth/room (bake-off set). uv run --with pyarrow --with numpy --with pillow python tools/room/nyu.py [step]
import pyarrow.parquet as pq, numpy as np, json, os, sys
from PIL import Image
f = pq.ParquetFile('media/truth/nyu/val0.parquet'); print(f.schema_arrow, f.metadata.num_rows); os.makedirs('media/truth/room', exist_ok=True); step = int(sys.argv[1]) if len(sys.argv) > 1 else 6; n = 0; sheet = []
for b in f.iter_batches(batch_size=8):
    for r in b.to_pylist():
        n += 1
        if n % step: continue
        im = np.array(r['image'], np.float32); d = np.array(r['depth'], np.float32)
        if im.shape[0] == 3: im = im.transpose(1, 2, 0)
        d = d.squeeze(); im = (im * (255 if im.max() <= 1.01 else 1)).clip(0, 255).astype(np.uint8); h, w = d.shape
        # white Kinect border off (8 px of 480), then a centred 16:9 cut like a webcam. fy 519 at 480 rows
        c = int(round(h * 10 / 480)); hh = (w - 2*c) * 9 // 16; y0 = (h - hh) // 2; im = im[y0:y0+hh, c:w-c]; d = d[y0:y0+hh, c:w-c]; fy = 519 * h / 480; fov = 2*np.degrees(np.arctan(hh/2/fy))
        name = f'nyu{n:03d}'; Image.fromarray(im).save(f'media/truth/room/{name}.png'); d.astype('<f2').tofile(f'media/truth/room/{name}.f16')
        json.dump(dict(img=f'/media/truth/room/{name}.png', dep=f'media/truth/room/{name}.f16', w=int(d.shape[1]), h=int(hh), fov=round(float(fov), 2)), open(f'media/truth/room/{name}.json', 'w')); sheet.append((name, im, d))
print(len(sheet), sheet[0][1].shape, [round(float(np.median(s[2])), 2) for s in sheet])
W = 6; h, w = sheet[0][1].shape[:2]; S = np.zeros((h * ((len(sheet) + W - 1)//W), w * W, 3), np.uint8)
for i, (_, im, d) in enumerate(sheet): S[i//W*h:(i//W+1)*h, i%W*w:(i%W+1)*w] = im
Image.fromarray(S).resize((S.shape[1]//2*1, S.shape[0]//2)).save('out/raw/room/nyu.png')
