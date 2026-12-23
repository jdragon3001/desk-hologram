"""One photo -> a 3D model. python photo3d/make.py in.jpg out.glb   (TripoSR, MIT; runs on this Mac's graphics chip)
Prints one JSON line. The object is cut out first; the hidden side is a guess."""
import json, os, sys, time, types
os.environ.setdefault("PYTORCH_ENABLE_MPS_FALLBACK", "1"); H = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(H, "src"))
import numpy as np, torch, trimesh
from PIL import Image, ImageOps
from skimage.measure import marching_cubes
def mc(level, iso):  # stands in for torchmcubes, which does not build here; same axis order (x last)
    v, f, _, _ = marching_cubes(level.cpu().numpy(), iso); return torch.from_numpy(v[:, ::-1].copy()).float(), torch.from_numpy(f[:, ::-1].astype(np.int64).copy())
m = types.ModuleType("torchmcubes"); m.marching_cubes = mc; sys.modules["torchmcubes"] = m
from tsr.system import TSR
import rembg
t0 = time.time(); src, out = sys.argv[1:3]; dev = "mps" if torch.backends.mps.is_available() else "cpu"
im = ImageOps.exif_transpose(Image.open(src)); im.thumbnail((1400, 1400))
if im.mode != "RGBA" or np.asarray(im)[..., 3].min() > 250: im = rembg.remove(im.convert("RGB"), session=rembg.new_session("isnet-general-use"))
a = np.asarray(im).astype(np.float32) / 255; ys, xs = np.where(a[..., 3] > .5)
if len(ys) < 400: print(json.dumps({"error": "I can't see one clear object in this photo."})); sys.exit(3)
x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1; c = a[y0:y1, x0:x1]; n = int(max(c.shape[:2]) / .85); sq = np.zeros((n, n, 4), np.float32); oy, ox = (n - c.shape[0]) // 2, (n - c.shape[1]) // 2; sq[oy:oy + c.shape[0], ox:ox + c.shape[1]] = c
rgb = Image.fromarray(((sq[..., :3] * sq[..., 3:] + .5 * (1 - sq[..., 3:])) * 255).astype(np.uint8))
net = TSR.from_pretrained("stabilityai/TripoSR", "config.yaml", "model.ckpt"); net.renderer.set_chunk_size(8192 * 8); net.to(dev)
with torch.no_grad(): code = net([rgb], device=dev); mesh = net.extract_mesh(code, True, resolution=int(os.environ.get("RES", 256)))[0]
parts = mesh.split(only_watertight=False); mesh = max(parts, key=lambda p: len(p.faces)) if len(parts) else mesh
trimesh.smoothing.filter_taubin(mesh, iterations=8)
mesh.apply_transform(trimesh.transformations.rotation_matrix(-np.pi / 2, [1, 0, 0])); mesh.apply_transform(trimesh.transformations.rotation_matrix(-np.pi / 2, [0, 1, 0]))
_ = mesh.vertex_normals; mesh.export(out); print(json.dumps({"faces": len(mesh.faces), "size": mesh.extents.round(3).tolist(), "seconds": round(time.time() - t0, 1), "device": dev}))
