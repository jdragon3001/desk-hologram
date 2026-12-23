"""The rivals in the bake-off.  rival.py colmap|vggt|da3 <clip> <job>   writes cams.npz + solve.json (cameras only), same frames as solve.py."""
import sys, os, time, json, tempfile, numpy as np, cv2
H = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, H + '/..'); import solve, tracks
from scipy.spatial.transform import Rotation as Ro
def frames(clip, job): fps, dur = solve.ingest(clip, job + '/frames.mp4', 20); return solve.decode(job + '/frames.mp4'), fps, dur
def write(job, col, fps, R, t, f, ok, t0, note):
    h, w = col[0].shape[:2]; C = solve.centre(R, t); q = Ro.from_matrix(R.transpose(0, 2, 1) @ np.diag([1., -1, -1])).as_quat()
    json.dump(dict(fps=fps, w=w, h=h, frames=[dict(fx=float(f[i]), fy=float(f[i]), cx=w / 2, cy=h / 2, pos=C[i].tolist(), quat=q[i].tolist()) for i in range(len(R))], depth=dict(w=0, h=0), quality=dict(verdict='ok', reason=note, seconds=round(time.time() - t0, 1), registered=int(ok))), open(job + '/solve.json', 'w')); print(note, ok, 'of', len(R), 'frames', round(time.time() - t0, 1), 's')
def colmap(clip, job):
    import pycolmap; pycolmap.set_random_seed(0); t0 = time.time(); col, fps, _ = frames(clip, job); d = tempfile.mkdtemp(); [cv2.imwrite(f'{d}/{i:05d}.jpg', f, [1, 95]) for i, f in enumerate(col)]; db = job + '/db.db'
    if os.path.exists(db): os.remove(db)
    pycolmap.extract_features(db, d, camera_mode=pycolmap.CameraMode.SINGLE, reader_options=pycolmap.ImageReaderOptions(camera_model='SIMPLE_PINHOLE')); pycolmap.match_sequential(db); os.makedirs(job + '/sparse', exist_ok=True); m = pycolmap.global_mapping(db, d, job + '/sparse')
    if not m: raise SystemExit('colmap: no model')
    r = max(m.values(), key=lambda x: x.num_reg_images()); im = {int(i.name[:5]): i for i in r.images.values() if i.has_pose}; ks = np.array(sorted(im)); M = np.stack([im[k].cam_from_world().matrix() for k in ks]); f = float(np.mean([c.mean_focal_length() for c in r.cameras.values()])); R, t = solve.interp(ks, M[:, :, :3], M[:, :, 3], len(col)); write(job, col, fps, R, t, np.full(len(col), f), len(ks), t0, 'colmap global mapper')
def vggt(clip, job):
    import torch; sys.path.insert(0, H + '/../third_party/vggt'); from vggt.models.vggt import VGGT; from vggt.utils.pose_enc import pose_encoding_to_extri_intri
    t0 = time.time(); col, fps, _ = frames(clip, job); h, w = col[0].shape[:2]; k = 518 / max(w, h); sw, sh = round(w * k / 14) * 14, round(h * k / 14) * 14; ks = np.unique(np.linspace(0, len(col) - 1, 20).round().astype(int)); x = torch.from_numpy(np.stack([cv2.resize(col[i], (sw, sh), interpolation=cv2.INTER_AREA)[..., ::-1] for i in ks]).astype(np.float32) / 255).permute(0, 3, 1, 2)[None]; dev = 'mps'; net = VGGT.from_pretrained('facebook/VGGT-1B').eval().to(dev)
    with torch.inference_mode(), torch.autocast('mps', dtype=torch.float16): tok, _ = net.aggregator(x.to(dev))
    with torch.inference_mode(): enc = net.camera_head([a.float() if a is not None else None for a in tok])[-1]; E, K = pose_encoding_to_extri_intri(enc.cpu(), (sh, sw))
    E, K = E[0].double().numpy(), K[0].numpy(); R, t = solve.interp(ks, E[:, :, :3], E[:, :, 3], len(col)); f = np.interp(np.arange(len(col)), ks, K[:, 0, 0] * w / sw); write(job, col, fps, R, t, f, len(ks), t0, 'vggt, no adjustment')
def da3(clip, job):
    import learned; t0 = time.time(); col, fps, _ = frames(clip, job); h, w = col[0].shape[:2]; sw, sh = learned.size14(w, h); ks = np.unique(np.linspace(0, len(col) - 1, 20).round().astype(int)); o = learned.run(learned.load('multi'), [cv2.resize(col[i], (sw, sh), interpolation=cv2.INTER_AREA)[..., ::-1].copy() for i in ks]); E = o['w2c'].astype(float)
    R, t = solve.interp(ks, E[:, :3, :3], E[:, :3, 3], len(col)); write(job, col, fps, R, t, np.interp(np.arange(len(col)), ks, o['K'][:, 0, 0] * w / sw), len(ks), t0, 'da3, no adjustment')
if __name__ == '__main__': os.makedirs(sys.argv[3], exist_ok=True); globals()[sys.argv[1]](sys.argv[2], sys.argv[3])
