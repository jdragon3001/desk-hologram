"""Depth Anything 3 on this Mac (Metal). Loads only the network, not its app, so none of its heavy extras are needed."""
import os, sys; os.environ.setdefault('PYTORCH_ENABLE_MPS_FALLBACK', '1')
import numpy as np, torch, cv2
if not hasattr(torch.jit, 'script'): torch.jit.script = lambda f=None, *a, **k: f if callable(f) else (lambda g: g)      # gone from new PyTorch; plain Python does the same
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(HERE, 'third_party/da3/src'))
DEV = 'mps' if torch.backends.mps.is_available() else 'cpu'
MEAN, STD = np.array([.485, .456, .406], np.float32), np.array([.229, .224, .225], np.float32)


def size14(w, h, long=504):
    k = long / max(w, h); return max(14, round(w * k / 14) * 14), max(14, round(h * k / 14) * 14)


def load(name):
    from huggingface_hub import hf_hub_download; from safetensors.torch import load_file
    from depth_anything_3.cfg import create_object, load_config; from depth_anything_3.registry import MODEL_REGISTRY
    repo, cfg = {'multi': ('depth-anything/DA3-LARGE-1.1', 'da3-large'), 'metric': ('depth-anything/DA3METRIC-LARGE', 'da3metric-large')}[name]
    try: p = hf_hub_download(repo, 'model.safetensors', local_files_only=True)
    except Exception: p = hf_hub_download(repo, 'model.safetensors')
    net = create_object(load_config(MODEL_REGISTRY[cfg])); sd = {k.removeprefix('model.'): v for k, v in load_file(p).items()}
    miss, extra = net.load_state_dict(sd, strict=False); miss = [m for m in miss if 'gs_' not in m and 'output_conv2_aux' not in m]   # the ray heads are not used here
    if miss: raise RuntimeError(f'{repo}: missing weights {miss[:4]}')
    return net.eval().to(DEV)


@torch.inference_mode()
def run(net, rgb, w2c=None, K=None):
    """rgb: list of uint8 images at the network size. Returns depth, conf, w2c (N,3,4), K at that size."""
    x = torch.from_numpy(np.stack([(i.astype(np.float32) / 255 - MEAN) / STD for i in rgb]).transpose(0, 3, 1, 2))[None].to(DEV)
    ex = ix = None; s = 1.
    if w2c is not None:
        E = np.tile(np.eye(4), (len(rgb), 1, 1)); E[:, :3] = w2c; E = E @ np.linalg.inv(E[0]); C = np.linalg.inv(E)[:, :3, 3]; s = max(float(np.median(np.linalg.norm(C, axis=1))), 1e-3); E[:, :3, 3] /= s
        ex, ix = torch.from_numpy(E).float()[None].to(DEV), torch.from_numpy(np.broadcast_to(K, (len(rgb), 3, 3)).copy()).float()[None].to(DEV)
    with torch.autocast(DEV, dtype=torch.float16, enabled=DEV == 'mps'): o = net(x, ex, ix, [], False, False, 'saddle_balanced')
    g = lambda k: o[k][0].float().cpu().numpy() if k in o and o[k] is not None else None
    r = dict(depth=g('depth'), conf=g('depth_conf'), w2c=g('extrinsics'), K=g('intrinsics'), sky=g('sky')); del o, x
    if DEV == 'mps': torch.mps.empty_cache()
    r['depth'] = r['depth'].reshape(len(rgb), *rgb[0].shape[:2]); return r


def free():
    import gc; gc.collect()
    if DEV == 'mps': torch.mps.empty_cache()


HELD = {}
def careful(net, c):
    """One call. macOS cancels graphics work that makes the screen hang; then the wanted frames go in two halves, each with the same leading views."""
    k = c.pop('skip', 0); n = len(c['rgb'])
    try: r = run(net, **c); r['depth'] = r['depth'][k:]; return r
    except RuntimeError as e:
        if 'command buffer' not in str(e) or c.get('w2c') is None or n - k < 2: raise
    free(); m = k + (n - k + 1) // 2; print(f'graphics work was cancelled by the system: {n - k} frames again in two halves', file=sys.stderr, flush=True)
    a, b = (careful(net, dict(c, rgb=[c['rgb'][i] for i in ids], w2c=c['w2c'][ids], skip=k)) for ids in (list(range(m)), list(range(k)) + list(range(m, n))))
    return dict(a, depth=np.concatenate([a['depth'], b['depth']]))
def many(work, defer=None, on=lambda p: None):
    """work: {name: (model, [calls])}. A call is run()'s arguments, plus skip = leading views whose depth is not wanted back.
    With defer (a folder) nothing is computed here: finished answers are read from it, or the questions are left there and the program ends with code 75."""
    if defer:
        import pickle
        if all(os.path.exists(f'{defer}/net_{n}.pkl') for n in work): return {n: pickle.load(open(f'{defer}/net_{n}.pkl', 'rb')) for n in work}
        for n, w in work.items(): pickle.dump(w, open(f'{defer}/need_{n}.pkl.tmp', 'wb'), 4); os.replace(f'{defer}/need_{n}.pkl.tmp', f'{defer}/need_{n}.pkl')
        print('waiting for the network', list(work), file=sys.stderr); sys.exit(75)
    out, total, done = {}, sum(len(c) for _, c in work.values()), 0
    for n, (model, calls) in work.items():
        if model not in HELD: HELD.clear(); free(); HELD[model] = load(model)
        out[n] = []
        for c in calls: out[n].append(careful(HELD[model], dict(c))); done += 1; on(done / total)
    return out


if __name__ == '__main__':          # learned.py <job folder>... : answers every question left by solve.py --defer
    import glob, pickle, time; t = time.time()
    todo = sorted((p for d in sys.argv[1:] for p in glob.glob(d + '/need_*.pkl')), key=lambda p: 'metric' in p)
    for p in todo:                  # each answer is saved as it comes; after 100 s the rest is left for the next part (code 75)
        v = pickle.load(open(p, 'rb')); part = p.replace('need_', 'part_'); r = pickle.load(open(part, 'rb')) if os.path.exists(part) else []
        while len(r) < len(v[1]):
            if time.time() - t > 100: print('handing over at', len(r), 'of', len(v[1])); sys.exit(75)
            r += many({'x': (v[0], [v[1][len(r)]])})['x']; pickle.dump(r, open(part + '.tmp', 'wb'), 4); os.replace(part + '.tmp', part)
        q = p.replace('need_', 'net_'); os.replace(part, q); os.remove(p); print(p, len(r), 'calls', round(time.time() - t, 1), 's', flush=True)
