# python sheet.py out.png cols width a.png b.png ...   labelled contact sheet; a.png@x,y,w,h crops
import sys; from PIL import Image, ImageDraw
o, c, W = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]); L = []
for f in sys.argv[4:]:
    p, _, k = f.partition('@'); i = Image.open(p).convert('RGB')
    if k: x, y, w, h = map(int, k.split(',')); i = i.crop((x, y, x + w, y + h))
    i = i.resize((W, round(i.height * W / i.width)), Image.LANCZOS); ImageDraw.Draw(i).text((6, 4), p.split('/')[-1], fill=(255, 255, 0)); L.append(i)
R = [L[i:i + c] for i in range(0, len(L), c)]; H = [max(i.height for i in r) for r in R]; s = Image.new('RGB', (W * c, sum(H))); y = 0
for r, h in zip(R, H):
    for n, i in enumerate(r): s.paste(i, (n * W, y))
    y += h
s.save(o)
