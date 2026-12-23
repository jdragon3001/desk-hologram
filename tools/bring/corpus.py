"""Collects 60 files the importer has never seen into media/corpus: real models from public repositories, chosen by hash order (not by me),
plus hard cases made here (huge, broken, far off centre, on its side, NaN). python3 -I tools/bring/corpus.py <folder with the repo trees>"""
import hashlib, json, os, random, struct, sys, urllib.parse, urllib.request, zipfile, math
from concurrent.futures import ThreadPoolExecutor
T = sys.argv[1]; O = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../media/corpus"); os.makedirs(O, exist_ok=True); out = []
REPO = {"three.js": ("mrdoob/three.js", "dev"), "glTF-Sample-Assets": ("KhronosGroup/glTF-Sample-Assets", "main"), "occt-import-js": ("kovacsv/occt-import-js", "main"), "Online3DViewer": ("kovacsv/Online3DViewer", "master")}
def pick(repo, exts, n, lo=600, hi=25e6, skip=("draco", "ktx", "webp", "meshopt", "basis", "quantiz")):
    t = json.load(open(f"{T}/{repo}.json"))["tree"]; c = [x for x in t if x["type"] == "blob" and x["path"].rsplit(".", 1)[-1].lower() in exts and lo < x.get("size", 0) < hi and not any(s in x["path"].lower() for s in skip)]
    c.sort(key=lambda x: hashlib.md5(x["path"].encode()).hexdigest()); seen = set(); r = []
    for x in c:
        b = os.path.basename(x["path"]).rsplit(".", 1)[0].lower()
        if b in seen: continue
        seen.add(b); r.append(x["path"])
        if len(r) == n: break
    return [(repo, p) for p in r]
jobs = pick("glTF-Sample-Assets", {"glb"}, 12) + pick("three.js", {"glb"}, 5, 2e4) + pick("three.js", {"fbx"}, 6) + pick("three.js", {"obj"}, 4) + pick("three.js", {"stl"}, 4) + pick("three.js", {"ply"}, 4) + pick("three.js", {"usdz"}, 1) + pick("three.js", {"spz", "splat"}, 2, hi=60e6) + pick("occt-import-js", {"stp", "step"}, 6, 5e3) + pick("Online3DViewer", {"obj"}, 2) + pick("Online3DViewer", {"stl"}, 2, 100) + pick("three.js", {"3mf"}, 1) + pick("three.js", {"dae"}, 1)
def get(j):
    repo, p = j; n, br = REPO[repo]; f = repo[:2].lower() + "_" + os.path.basename(p).replace(" ", "_"); d = os.path.join(O, f)
    try:
        if not os.path.exists(d):
            u = f"https://raw.githubusercontent.com/{n}/{br}/" + urllib.parse.quote(p); b = urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "desk-hologram"}), timeout=90).read(); open(d, "wb").write(b)
        return {"file": f, "expect": "load", "from": f"{n}/{p}"}
    except Exception as e: print("miss", p, e)
with ThreadPoolExecutor(6) as ex: out += [x for x in ex.map(get, jobs) if x]
def stl(path, tris):
    with open(path, "wb") as f:
        f.write(b"made here".ljust(80, b" ") + struct.pack("<I", len(tris)))
        for t in tris: f.write(struct.pack("<12fH", 0, 0, 0, *[c for v in t for c in v], 0))
def torus(R, r, n, m, f=lambda p: p):
    P = lambda i, j: f(((R + r * math.cos(j * 6.28318 / m)) * math.cos(i * 6.28318 / n), (R + r * math.cos(j * 6.28318 / m)) * math.sin(i * 6.28318 / n), r * math.sin(j * 6.28318 / m)))
    return [t for i in range(n) for j in range(m) for t in ((P(i, j), P(i + 1, j), P(i + 1, j + 1)), (P(i, j), P(i + 1, j + 1), P(i, j + 1)))]
def made(n, e, fn, note):
    p = os.path.join(O, n)
    if not os.path.exists(p): fn(p)
    out.append({"file": n, "expect": e, "from": "made here: " + note})
made("far_away.stl", "load", lambda p: stl(p, torus(30, 9, 60, 24, lambda v: (v[0] + 5000, v[1] - 90000, v[2] + 120))), "90 m off centre")
made("tiny_metres.stl", "load", lambda p: stl(p, torus(.0003, .0001, 60, 24)), "0.8 mm wide")
def nan(p):
    t = torus(30, 9, 60, 24); t[5] = ((float("nan"), 0, 0), (1, 1, 1), (2, 0, 1)); t[9] = ((float("inf"), 0, 0), (1, 1, 1), (2, 0, 1)); stl(p, t)
made("nan_points.stl", "load", nan, "NaN and infinity inside")
def huge(p):
    import array
    n, m = 2000, 500; R, r = 40., 14.
    pts = [[((R + (r + 1.2 * math.sin(i * .0628 * 6) * math.sin(j * .0126 * 9)) * math.cos(j * 6.2831853 / m)) * math.cos(i * 6.2831853 / n), (R + (r + 1.2 * math.sin(i * .0628 * 6) * math.sin(j * .0126 * 9)) * math.cos(j * 6.2831853 / m)) * math.sin(i * 6.2831853 / n), r * math.sin(j * 6.2831853 / m)) for j in range(m)] for i in range(n)]
    with open(p, "wb") as f:
        f.write(b"two million".ljust(80, b" ") + struct.pack("<I", n * m * 2)); k = struct.Struct("<12fH")
        for i in range(n):
            a, b = pts[i], pts[(i + 1) % n]; f.write(b"".join(k.pack(0, 0, 0, *a[j], *b[j], *b[(j + 1) % m], 0) + k.pack(0, 0, 0, *a[j], *b[(j + 1) % m], *a[(j + 1) % m], 0) for j in range(m)))
made("two_million.stl", "load", huge, "2,000,000 triangles, 95 MB")
def cut(src, frac):
    def f(p): b = open(os.path.join(O, src), "rb").read(); open(p, "wb").write(b[:int(len(b) * frac)])
    return f
g = next(x["file"] for x in out if x["file"].endswith(".glb")); made("cut_short.glb", "fail", cut(g, .4), "download cut off"); made("empty.stl", "fail", lambda p: open(p, "wb").write(b""), "0 bytes"); made("not_a_model.obj", "fail", lambda p: open(p, "w").write("hello, this is a shopping list\nmilk\neggs\n"), "text renamed"); made("notes.docx", "fail", lambda p: open(p, "wb").write(b"PK\x03\x04" + b"\0" * 400), "wrong kind")
def obj_zip(p):
    with zipfile.ZipFile(p, "w") as z: z.writestr("box/box.mtl", "newmtl red\nKd 0.8 0.1 0.08\nnewmtl blue\nKd 0.05 0.2 0.8\n"); z.writestr("box/box.obj", "mtllib box.mtl\nv 0 0 0\nv 1 0 0\nv 1 1 0\nv 0 1 0\nv 0 0 1\nv 1 0 1\nv 1 1 1\nv 0 1 1\nusemtl red\nf 1 4 3 2\nf 5 6 7 8\nf 1 2 6 5\nusemtl blue\nf 2 3 7 6\nf 3 4 8 7\nf 4 1 5 8\n")
made("box_with_colours.zip", "load", obj_zip, "OBJ and MTL in a zip")
json.dump(out, open(os.path.join(O, "list.json"), "w"), indent=1); print(len(out), "files;", sum(x["expect"] == "load" for x in out), "should load")
