"""A posable person from the MakeHuman CC0 base mesh: true skin, clothes, hands with a full finger model.
Everything is computed in numpy (forward kinematics, arm IK, finger angles), then keyed on a Blender armature, so the 21 joints
written as truth are the ones that deform the mesh. Blender axes: metres, z up; the person's rest pose faces -Y, left hand at +x."""
import bpy, os, gzip, json, math, functools
import numpy as np
from mathutils import Matrix, Quaternion, Vector
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..')); A = ROOT + '/media/truth/_assets'; SYS = A + '/mhassets/sys'
nrm = lambda v: np.asarray(v, float) / max(1e-12, np.linalg.norm(v))
def rot(axis, a):
    x, y, z = nrm(axis); c, s = math.cos(a), math.sin(a); K = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]]); return np.eye(3) + s * K + (1 - c) * K @ K
def basis(d, q):
    """Right-handed frame whose first axis is d and whose second is q made square to d."""
    d = nrm(d); q = nrm(np.asarray(q) - d * np.dot(q, d)); return np.stack([d, q, np.cross(d, q)], 1)
def swing(a, b):
    a, b = nrm(a), nrm(b); c = np.cross(a, b); s = np.linalg.norm(c); return np.eye(3) if s < 1e-9 else rot(c / s, math.atan2(s, float(a @ b)))
def twist_angle(R, ax):
    """Angle of the part of rotation R that turns around ax."""
    q = Matrix(R.tolist()).to_quaternion(); a = 2 * math.atan2(float(np.dot((q.x, q.y, q.z), ax)), q.w); return (a + math.pi) % (2 * math.pi) - math.pi

@functools.lru_cache(None)
def base():
    V, UV, F, FT, G, groups = [], [], [], [], [], {}
    g = None
    for l in open(A + '/mpfb/base.obj'):
        p = l.split()
        if not p: continue
        if p[0] == 'v': V.append([float(x) for x in p[1:4]])
        elif p[0] == 'vt': UV.append([float(x) for x in p[1:3]])
        elif p[0] == 'g': g = p[1]
        elif p[0] == 'f':
            q = [x.split('/') for x in p[1:]]; f = [int(x[0]) - 1 for x in q]; groups.setdefault(g, set()).update(f)
            if g == 'body': F.append(f); FT.append([int(x[1]) - 1 for x in q])
    W = json.load(open(A + '/mpfb/weights.default.json'))['weights']; names = list(W); M = np.zeros((len(V), len(names)), np.float32)
    for j, n in enumerate(names):
        for i, w in W[n]: M[i, j] = w
    return dict(V=np.array(V), UV=np.array(UV), F=F, FT=FT, groups={k: sorted(v) for k, v in groups.items()}, W=M, names=names)
def target(name):
    D = np.zeros((19158, 3))
    for l in gzip.open(f'{A}/mpfb/targets/{name}.target.gz', 'rt'):
        p = l.split()
        if len(p) == 4 and p[0][0] != '#': D[int(p[0])] = [float(x) for x in p[1:]]
    return D
def load_obj(path):
    V, UV, F, FT = [], [], [], []
    for l in open(path):
        p = l.split()
        if not p: continue
        if p[0] == 'v': V.append([float(x) for x in p[1:4]])
        elif p[0] == 'vt': UV.append([float(x) for x in p[1:3]])
        elif p[0] == 'f': q = [x.split('/') for x in p[1:]]; F.append([int(x[0]) - 1 for x in q]); FT.append([int(x[1]) - 1 for x in q])
    return np.array(V), np.array(UV), F, FT
def load_fit(path):
    idx, w, off, sc, dele, mode = [], [], [], {}, set(), None
    for l in open(path, encoding='utf8'):
        p = l.split()
        if not p or p[0][0] == '#': continue
        if p[0] in ('x_scale', 'y_scale', 'z_scale'): sc[p[0][0]] = (int(p[1]), int(p[2]), float(p[3])); continue
        if p[0] == 'verts': mode = 'v'; continue
        if p[0] == 'delete_verts': mode = 'd'; continue
        if not (p[0][0].isdigit() or p[0][0] == '-'): continue
        if mode == 'v':
            if len(p) == 1: idx.append([int(p[0])] * 3); w.append([1, 0, 0]); off.append([0, 0, 0])
            else: idx.append([int(x) for x in p[:3]]); w.append([float(x) for x in p[3:6]]); off.append([float(x) for x in p[6:9]])
        elif mode == 'd':
            i = 0
            while i < len(p):
                if i + 2 < len(p) and p[i + 1] == '-': dele.update(range(int(p[i]), int(p[i + 2]) + 1)); i += 3
                else: dele.add(int(p[i])); i += 1
    return np.array(idx), np.array(w), np.array(off), sc, dele

# ---- materials
def nodes(name):
    m = bpy.data.materials.new(name); m.use_nodes = True; return m, m.node_tree.nodes, m.node_tree.links, m.node_tree.nodes['Principled BSDF']
def image(N, path, colour=True, vec=None, L=None):
    t = N.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(path, check_existing=True); t.image.colorspace_settings.name = 'sRGB' if colour else 'Non-Color'
    if vec is not None: L.new(vec, t.inputs['Vector'])
    return t
def skin_mat(name, path, tint=(1, 1, 1), index=9):
    m, N, L, b = nodes(name); m.pass_index = index; c = image(N, path).outputs[0]
    x = N.new('ShaderNodeMix'); x.data_type = 'RGBA'; x.blend_type = 'MULTIPLY'; x.inputs[0].default_value = 1; L.new(c, x.inputs[6]); x.inputs[7].default_value = (*tint, 1)
    co = N.new('ShaderNodeTexCoord').outputs['Object']
    n1 = N.new('ShaderNodeTexNoise'); n1.inputs['Scale'].default_value = 45; n1.inputs['Detail'].default_value = 3; L.new(co, n1.inputs['Vector'])     # blood and tan blotches
    r = N.new('ShaderNodeMapRange'); r.inputs['From Min'].default_value = .3; r.inputs['From Max'].default_value = .7; r.inputs['To Min'].default_value = .84; r.inputs['To Max'].default_value = 1.1; L.new(n1.outputs[0], r.inputs['Value'])
    cc = N.new('ShaderNodeCombineColor'); cc.inputs[0].default_value = 1; L.new(r.outputs[0], cc.inputs[1]); L.new(r.outputs[0], cc.inputs[2])
    y = N.new('ShaderNodeMix'); y.data_type = 'RGBA'; y.blend_type = 'MULTIPLY'; y.inputs[0].default_value = 1; L.new(x.outputs[2], y.inputs[6]); L.new(cc.outputs[0], y.inputs[7])
    L.new(y.outputs[2], b.inputs['Base Color'])
    b.inputs['Subsurface Weight'].default_value = .8; b.inputs['Subsurface Radius'].default_value = (1, .3, .16); b.inputs['Subsurface Scale'].default_value = .0035
    b.inputs['Roughness'].default_value = .5; b.inputs['Coat Weight'].default_value = .06; b.inputs['Coat Roughness'].default_value = .3; b.inputs['IOR'].default_value = 1.4
    v = N.new('ShaderNodeTexVoronoi'); v.inputs['Scale'].default_value = 700; L.new(co, v.inputs['Vector'])
    w = N.new('ShaderNodeTexNoise'); w.inputs['Scale'].default_value = 190; w.inputs['Detail'].default_value = 4; L.new(co, w.inputs['Vector'])
    s = N.new('ShaderNodeMath'); s.operation = 'ADD'; L.new(v.outputs[0], s.inputs[0]); L.new(w.outputs[0], s.inputs[1])
    u = N.new('ShaderNodeBump'); u.inputs['Strength'].default_value = .8; u.inputs['Distance'].default_value = .00025; L.new(s.outputs[0], u.inputs['Height'])
    # the painted lines and knuckle folds of the picture also dent the skin
    g = N.new('ShaderNodeRGBToBW'); L.new(c, g.inputs[0]); u2 = N.new('ShaderNodeBump'); u2.inputs['Strength'].default_value = 1; u2.inputs['Distance'].default_value = .0025; L.new(g.outputs[0], u2.inputs['Height']); L.new(u2.outputs[0], u.inputs['Normal'])
    L.new(u.outputs[0], b.inputs['Normal']); return m
def cloth_mat(name, folder, stem, index=10, hsv=(.5, 1, 1), hair=False):
    m, N, L, b = nodes(name); m.pass_index = index; f = f'{folder}/{stem}_'; t = image(N, next(folder + '/' + l.split(None, 1)[1].strip() for l in open(f'{folder}/{stem}.mhmat', encoding='utf8') if l.startswith('diffuseTexture')))
    h = N.new('ShaderNodeHueSaturation'); [setattr(h.inputs[i], 'default_value', v) for i, v in zip((0, 1, 2), hsv)]; L.new(t.outputs[0], h.inputs['Color']); L.new(h.outputs[0], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = .45 if hair else .85; b.inputs['Sheen Weight'].default_value = 0 if hair else .25; b.inputs['Specular IOR Level'].default_value = .35
    if hair: L.new(t.outputs[1], b.inputs['Alpha'])
    if os.path.exists(f + 'normal.png') and not hair:
        n = N.new('ShaderNodeNormalMap'); L.new(image(N, f + 'normal.png', False).outputs[0], n.inputs['Color']); L.new(n.outputs[0], b.inputs['Normal'])
    return m

SHAPES = {   # per finger index..pinky: spread, MCP, PIP, DIP degrees; thumb: in-plane angle from the finger direction, out of the palm, MCP, IP
    'rest':  ([[6, 24, 28, 14], [1, 28, 32, 16], [-4, 32, 34, 18], [-9, 34, 34, 18]], [38, 28, 14, 16]),
    'point': ([[0, 4, 6, 3], [0, 68, 88, 45], [-2, 72, 88, 45], [-4, 72, 84, 45]], [22, 42, 28, 42]),
    'lazypoint': ([[2, 8, 12, 6], [0, 42, 52, 26], [-3, 52, 58, 30], [-7, 55, 58, 30]], [32, 34, 18, 24]),
    'flat':  ([[8, 2, 4, 2], [1, 1, 4, 2], [-7, 2, 5, 3], [-16, 4, 6, 3]], [48, 14, 4, 2]),
    'relaxed': ([[7, 12, 16, 8], [1, 13, 18, 9], [-6, 15, 20, 10], [-13, 17, 20, 10]], [44, 22, 8, 10]),
    'pre':   ([[7, 22, 26, 12], [1, 24, 26, 12], [-6, 26, 28, 14], [-13, 28, 28, 14]], [40, 44, 6, 10]),
    'grab':  ([[7, 38, 40, 22], [1, 40, 42, 22], [-6, 42, 44, 24], [-13, 44, 44, 24]], [30, 54, 14, 24]),
    'cup':   ([[5, 16, 20, 10], [1, 16, 20, 10], [-4, 18, 22, 12], [-10, 24, 24, 12]], [40, 26, 8, 12]),
    'fist':  ([[2, 78, 95, 50], [0, 80, 96, 52], [-2, 82, 96, 52], [-4, 84, 94, 50]], [20, 46, 30, 45]),
    'flick0': ([[2, 58, 70, 30], [0, 34, 42, 22], [-3, 36, 40, 22], [-8, 38, 40, 22]], [18, 48, 22, 40]),
    'flick1': ([[4, 2, 4, 2], [0, 26, 36, 18], [-3, 32, 38, 20], [-8, 36, 38, 20]], [34, 36, 12, 18]),
}
def shape(name): f, t = SHAPES[name]; return np.array([t] + f, float)       # 5x4, thumb first

class Human:
    def __init__(s, name, sex='male', skin='young_caucasian_male', clothes='male_casualsuit02', hair='short02', eyes='brown', hand=0., fingers=0., thick=0., scale=1., hsv=(.5, 1, 1), tint=(1, 1, 1), hairhsv=(.5, 1, 1), sub=1, clothsub=0, arms=''):
        """arms: 'R', 'L' or 'RL': only those arms and sleeves, for a camera that stands where the chest or head would be."""
        B = base(); V = B['V'].copy(); s.name = name
        for t, k in ((f'caucasian-{sex}-young', 1), (f'universal-{sex}-young-averagemuscle-averageweight', 1)): V += k * target(t)
        for side in 'lr':
            for key, k in (('scale', hand), ('fingers-length', fingers), ('fingers-diameter', thick)):
                if k: V += abs(k) * target(f'{side}-hand-{key}-' + ('incr' if k > 0 else 'decr'))
        P = np.stack([V[:, 0], -V[:, 2], V[:, 1]], 1) * .1 * scale; s.P = P
        rig = json.load(open(A + '/mpfb/rig.default.json')); s.rest = {}
        def at(e): ix = B['groups'][e['cube_name']] if e['strategy'] == 'CUBE' else e.get('vertex_indices') or [e['vertex_index']]; return P[ix].mean(0)
        order = []
        def add(b):
            if b in s.rest: return
            p = rig[b]['parent']
            if p: add(p)
            s.rest[b] = dict(parent=p or None, head=at(rig[b]['head']), tail=at(rig[b]['tail'])); order.append(b)
        for b in rig: add(b)
        s.order = order; arm = bpy.data.armatures.new(name + '_rig'); s.arm = bpy.data.objects.new(name + '_rig', arm); bpy.context.scene.collection.objects.link(s.arm)
        bpy.context.view_layer.objects.active = s.arm; bpy.ops.object.mode_set(mode='EDIT')
        for b in order:
            e = arm.edit_bones.new(b); r = s.rest[b]; e.head, e.tail = r['head'], r['tail']
            if e.length < 1e-4: e.tail = e.head + Vector((0, 0, .01))
            if r['parent']: e.parent = arm.edit_bones[r['parent']]
        bpy.ops.object.mode_set(mode='OBJECT')
        for b in order: s.rest[b]['R'] = np.array(arm.bones[b].matrix_local.to_3x3()); s.arm.pose.bones[b].rotation_mode = 'QUATERNION'
        s.arm.hide_render = True; s.D = {}; s.meshes = []
        hide = set()
        low = V[:, 1] < np.mean(V[B['groups']['joint-l-knee'], 1])
        if arms: low = B['W'][:, [j for j, n in enumerate(B['names']) if n.startswith(('upperarm', 'lowerarm', 'wrist', 'finger', 'metacarpal')) and n[-1] in arms]].sum(1) < .5; hair = None
        def fit(folder, stem, mat, use_hide=True, subd=1):
            idx, w, off, sc, dele = load_fit(f'{SYS}/{folder}/{stem}/{stem}.mhclo'); OV, UV, F, FT = load_obj(f'{SYS}/{folder}/{stem}/{stem}.obj')
            k = np.array([abs(V[sc[a][0], i] - V[sc[a][1], i]) / sc[a][2] if a in sc else 1. for i, a in enumerate('xyz')])
            Q = (V[idx] * w[..., None]).sum(1) + off * k; Q = np.stack([Q[:, 0], -Q[:, 2], Q[:, 1]], 1) * .1 * scale
            F, FT = zip(*[(f, t) for f, t in zip(F, FT) if not all(low[idx[i]].all() for i in f)]); W = (B['W'][idx] * w[..., None]).sum(1).clip(0); W /= np.maximum(W.sum(1, keepdims=True), 1e-6)
            if use_hide: hide.update(dele)
            s.mesh(f'{name}_{stem}', Q, F, UV, FT, W, [mat], subd)
        if clothes: fit('clothes', clothes, cloth_mat(clothes, f'{SYS}/clothes/{clothes}', clothes, 10, hsv), subd=clothsub)
        if hair: fit('hair', hair, cloth_mat(hair, f'{SYS}/hair/{hair}', hair, 11, hairhsv, True), subd=0)
        if not arms: em, N, L, b = nodes('eye'); em.pass_index = 11; L.new(image(N, f'{SYS}/eyes/materials/{eyes}_eye.png').outputs[0], b.inputs['Base Color']); b.inputs['Roughness'].default_value = .08
        if not arms: fit('eyes', 'low-poly', em, False)
        path = next(f'{SYS}/skins/{skin}/{f}' for f in os.listdir(f'{SYS}/skins/{skin}') if f.endswith('.png'))
        W = B['W']; hw = W[:, [j for j, n in enumerate(B['names']) if n.startswith(('wrist', 'finger', 'metacarpal'))]].sum(1); s.handw = hw
        F, FT, mi = [], [], []
        for f, t in zip(B['F'], B['FT']):
            if all(i in hide or low[i] for i in f): continue
            F.append(f); FT.append(t); mi.append(1 if hw[f].mean() > .5 else 0)
        s.body = s.mesh(name + '_body', P, F, B['UV'], FT, W, [skin_mat('skin', path, tint, 9), skin_mat('hand', path, tint, 8)], sub, mi)
        s.hand = {q: s._hand(q) for q in 'LR'}
        # which finger each hand vertex belongs to (0-4 thumb..pinky, 5 palm), for the contact truth
        n = B['names']; used = {i for f in F for i in f}; s.contact = {}
        for q in 'LR':
            cols = np.stack([W[:, [n.index(f'finger{f}-{k}.{q}') for k in (1, 2, 3)]].sum(1) for f in range(1, 6)] + [W[:, [n.index(x + '.' + q) for x in ('wrist', 'metacarpal1', 'metacarpal2', 'metacarpal3', 'metacarpal4')]].sum(1)], 1)
            ix = np.array([i for i in np.where(cols.sum(1) > .5)[0] if i in used], int); s.contact[q] = (ix, cols[ix].argmax(1))
    def mesh(s, name, P, F, UV, FT, W, mats, sub, mi=None):
        used = np.unique(np.concatenate([np.array(f) for f in F])); re = -np.ones(len(P), int); re[used] = np.arange(len(used))
        me = bpy.data.meshes.new(name); me.from_pydata(P[used].tolist(), [], [[int(re[i]) for i in f] for f in F]); uv = me.uv_layers.new(name='UVMap'); uv.data.foreach_set('uv', np.concatenate([UV[t] for t in FT]).astype(np.float32).ravel())
        for m in mats: me.materials.append(m)
        if mi: me.polygons.foreach_set('material_index', mi)
        me.polygons.foreach_set('use_smooth', [True] * len(F)); me.update(); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); o.parent = s.arm
        for j, n in enumerate(base()['names']):
            ix = np.where(W[used, j] > .001)[0]
            if len(ix):
                g = o.vertex_groups.new(name=n)
                for i in ix: g.add([int(i)], float(W[used[i], j]), 'REPLACE')
        a = o.modifiers.new('arm', 'ARMATURE'); a.object = s.arm; a.use_deform_preserve_volume = True
        if sub: u = o.modifiers.new('sub', 'SUBSURF'); u.levels = 0; u.render_levels = sub
        o['used'] = used.tolist() if name.endswith('_body') else 0; s.meshes.append(o); return o
    # ---- hand model
    def _hand(s, q):
        r = s.rest; H = lambda b: r[f'{b}.{q}']['head']; T = lambda b: r[f'{b}.{q}']['tail']; w = H('wrist'); mid = nrm(H('finger3-1') - w)
        n = np.cross(H('finger2-1') - w, H('finger5-1') - w) * (-1 if q == 'L' else 1); n = nrm(n)   # out of the palm
        F = basis(mid, n)                                         # columns: forward, palm normal, their cross
        t = F[:, 2] if F[:, 2] @ (H('finger2-1') - H('finger5-1')) > 0 else -F[:, 2]
        return dict(f=F[:, 0], n=F[:, 1], t=t, wrist=w)
    def fingers(s, q, sh):
        """Local rotations (inside the rest hand) of the 15 finger bones for the 5x4 angles in sh."""
        h, r, out = s.hand[q], s.rest, {}; f, n, t = h['f'], h['n'], h['t']; rad = np.radians(sh)
        for i in range(5):
            b = [f'finger{i + 1}-{k}.{q}' for k in (1, 2, 3)]; d0 = [nrm(r[x]['tail'] - r[x]['head']) for x in b]
            if i == 0:
                a, e = rad[0, 0], rad[0, 1]; d = f * math.cos(a) * math.cos(e) + t * math.sin(a) * math.cos(e) + n * math.sin(e)
                q0 = -t * .8 + n * .6; opp = min(1, max(0, (sh[0, 1] - 15) / 40)); q1 = -t * (.8 - .1 * opp) + n * (.6 - .75 * opp) - f * .0      # the pad turns towards the fingers as the thumb comes out
                B1 = basis(d, q1); ang = [0, rad[0, 2], rad[0, 2] + rad[0, 3]]
                for x, dd, g in zip(b, d0, ang): fr = basis(dd, q0); out[x] = basis(B1[:, 0] * math.cos(g) + B1[:, 1] * math.sin(g), B1[:, 1] * math.cos(g) - B1[:, 0] * math.sin(g)) @ fr.T
            else:
                sp = rad[i, 0]; k0 = f * math.cos(sp) + t * math.sin(sp); g = 0
                for j, x in enumerate(b):
                    g += rad[i, 1 + j]; d = k0 * math.cos(g) + n * math.sin(g); p = n * math.cos(g) - k0 * math.sin(g)
                    s0 = nrm(d0[j] - n * (d0[j] @ n)); a0 = math.atan2(float(d0[j] @ n), float(d0[j] @ s0)); out[x] = basis(d, p) @ basis(d0[j], n * math.cos(a0) - s0 * math.sin(a0)).T
        return out
    def hand_joints(s, q, sh):
        """21 joints, rest hand frame, relative to the wrist; and the 5 pad points."""
        L = s.fingers(q, sh); r = s.rest; w = s.hand[q]['wrist']; J = np.zeros((21, 3)); pads = np.zeros((5, 3))
        for i in range(5):
            b = [f'finger{i + 1}-{k}.{q}' for k in (1, 2, 3)]; p = r[b[0]]['head'] - w; J[1 + 4 * i] = p
            for k in range(3): d = L[b[k]] @ (r[b[k]]['tail'] - r[b[k]]['head']); p = p + d; J[2 + 4 * i + k] = p
            p0 = J[3 + 4 * i]; J[4 + 4 * i] = p0 + d * TIP          # MediaPipe's tip sits a little inside the end
            pad = L[b[2]] @ (s.hand[q]['n'] if i else basis(r[b[2]]['tail'] - r[b[2]]['head'], -s.hand[q]['t'] * .8 + s.hand[q]['n'] * .6)[:, 1]); pads[i] = p0 + d * .72 + pad * .0065
        return J, pads
    @functools.lru_cache(None)
    def pinch(s, q, tight=1.):
        """Thumb and index angles that bring the two pads together (random search, then narrowing)."""
        rng = np.random.default_rng(3); lo = np.array([10, 35, 8, 8, 35, 35, 12]); hi = np.array([45, 70, 45, 50, 62, 62, 40]); pri = np.array([26, 52, 18, 26, 48, 48, 24.])
        rest = shape('pre').copy(); rest[2:, 1:] += [4, 6, 3]
        def put(x): z = rest.copy(); z[0] = x[:4]; z[1, 1:] = x[4:]; z[1, 0] = 2; return z
        def cost(x):
            J, P = s.hand_joints(q, put(x)); g = P[0] - P[1]; dt, di = nrm(J[4] - J[3]), nrm(J[8] - J[7])
            return np.linalg.norm(g) * 1000 + .02 * np.abs(x - pri).sum() + 6 * max(0, dt @ di - .75)
        best, c = pri, cost(pri); sg = (hi - lo) / 3
        for it in range(900):
            x = np.clip(best + rng.normal(size=7) * sg, lo, hi); k = cost(x)
            if k < c: best, c = x, k
            if it % 90 == 89: sg = sg * .62
        s.pinch_gap = np.linalg.norm(np.subtract(*s.hand_joints(q, put(best))[1][:2])); return put(best)
    def shape(s, q, name):
        if isinstance(name, np.ndarray): return name
        if name == 'pinch': return s.pinch(q)
        if name == 'prep': return s.pinch(q) * .55 + shape('pre') * .45
        return shape(name)
    # ---- whole body for one frame
    def place(s, loc, yaw): s.O = np.array(loc, float); s.Y = rot((0, 0, 1), yaw); s.arm.location = loc; s.arm.rotation_mode = 'QUATERNION'; s.arm.rotation_quaternion = Matrix(s.Y.tolist()).to_quaternion()
    def frame(s, hands, lean=(0, 0), look=None, sit=True):
        """hands: {side: dict(anchor, at, f, n, sh)} in world metres. Returns truth joints per side."""
        D, r = {}, s.rest; pos = {}
        spine = rot((1, 0, 0), lean[0]) @ rot((0, 1, 0), lean[1]); part = lambda k: rot((1, 0, 0), lean[0] * k) @ rot((0, 1, 0), lean[1] * k)
        fixed = {'spine04': part(.4), 'spine03': part(.7), 'spine02': spine, 'spine01': spine, 'neck01': part(.8), 'head': part(.4)}
        if sit:
            for q, sg in (('L', 1), ('R', -1)): fixed['upperleg01.' + q] = rot((0, 0, 1), .12 * sg) @ rot((1, 0, 0), -1.5); fixed['lowerleg01.' + q] = rot((1, 0, 0), .05)
        def fk(b):
            p = r[b]['parent']
            if p is None: D[b] = np.eye(3); pos[b] = r[b]['head']; return
            if p not in D: fk(p)
            pos[b] = pos[p] + D[p] @ (r[b]['head'] - r[p]['head']); D[b] = fixed.get(b, D[p])
        for b in ('head', 'shoulder01.L', 'shoulder01.R'): fk(b)
        if look is not None:
            e = nrm(s.Y.T @ (np.asarray(look) - s.O) - (pos['head'] + np.array([0, -.08, .09]))); yaw = math.atan2(e[0], -e[1]); pit = math.asin(np.clip(e[2], -1, 1)); fixed['head'] = rot((0, 0, 1), np.clip(yaw * .8, -.8, .8)) @ rot((1, 0, 0), np.clip(-pit * .75, -.5, .6) * 1.); fixed['neck01'] = rot((0, 0, 1), np.clip(yaw * .3, -.3, .3)) @ rot((1, 0, 0), np.clip(-pit * .3, -.2, .3)); D.pop('head'); [D.pop(k, None) for k in ('neck01', 'neck02', 'neck03')]; fk('head')
        out = {}
        for q in 'LR':
            sg = 1 if q == 'L' else -1; H = hands.get(q)
            if H is None:                                                    # hanging or resting on the thigh
                H = dict(anchor='wrist', at=s.O + s.Y @ np.array([sg * .17, -.40, pos['upperleg01.' + q][2] + .12] if 0 else [sg * .20, -.30, r['pelvis.' + q]['head'][2] + .10]), f=s.Y @ np.array([-sg * .25, -1, -.15]), n=np.array([0, 0, -1.]), sh=shape('rest'), idle=True)
            H = dict(H); h = s.hand[q]; sh = H['sh']; J, pads = s.hand_joints(q, sh)
            for it in range(6):      # a wrist bends about 60 degrees: past that the whole hand turns towards the forearm
                Fw = basis(H['f'], H['n']); Fr = basis(h['f'], h['n']); Rw = Fw @ Fr.T; Rl = s.Y.T @ Rw     # world and body-local hand rotation
                offs = dict(wrist=np.zeros(3), tip=pads[1] if H.get('pad', 0) else J[8] + nrm(J[8] - J[7]) * .006, palm=(J[0] + J[5] + J[17]) / 3 + h['n'] * .014 + h['f'] * .008, pinch=(pads[0] + pads[1]) / 2, middle=J[12])
                off = offs[H['anchor']] * (1 - H.get('mix', 0)) + offs[H.get('anchor2', H['anchor'])] * H.get('mix', 0)
                wrist = s.Y.T @ (np.asarray(H['at']) - s.O) - Rl @ off
                # two-bone arm
                ua, la, wr = f'upperarm01.{q}', f'lowerarm01.{q}', f'wrist.{q}'; S = pos[f'shoulder01.{q}'] + D[f'shoulder01.{q}'] @ (r[ua]['head'] - r[f'shoulder01.{q}']['head'])
                a = np.linalg.norm(r[la]['head'] - r[ua]['head']); b = np.linalg.norm(r[wr]['head'] - r[la]['head']); v = wrist - S; L = np.linalg.norm(v)
                stretch = L / (a + b); s.reach = max(getattr(s, 'reach', 0), stretch if not H.get('idle') else 0)
                if stretch > .985: S2 = S + nrm(v) * (L - .985 * (a + b)); shift = S2 - S; S = S2; v = wrist - S; L = np.linalg.norm(v)
                else: shift = np.zeros(3)
                u = nrm(v); pole = nrm(H.get('pole', np.array([sg * .55, .35, -.8]))); pole = nrm(pole - u * (pole @ u)); ca = (a * a + L * L - b * b) / (2 * a * L); E = S + u * a * ca + pole * a * math.sqrt(max(0, 1 - ca * ca))
                du, dl = nrm(E - S), nrm(wrist - E); u0, l0 = nrm(r[la]['head'] - r[ua]['head']), nrm(r[wr]['head'] - r[la]['head'])
                fw = nrm(H['f']); arm_ = s.Y @ dl; ang = math.acos(np.clip(fw @ arm_, -1, 1)); over = ang - math.radians(H.get('maxbend', 58))
                if over < .01: break
                ax = np.cross(fw, arm_); Q = rot(ax, over); H['f'] = Q @ fw; H['n'] = Q @ nrm(H['n'])
            hin0 = np.cross(u0, l0); hin = np.cross(du, dl)
            if np.linalg.norm(hin) < 1e-3: hin = np.cross(du, pole)
            D[ua] = D[f'upperarm02.{q}'] = basis(du, hin) @ basis(u0, hin0).T; base_l = basis(dl, hin) @ basis(l0, hin0).T
            tw = twist_angle(Rl @ base_l.T, dl); tw = np.clip(tw, -2.6, 2.6); s.twist = max(getattr(s, 'twist', 0), abs(tw) if not H.get('idle') else 0)
            D[la] = rot(dl, tw * .3) @ base_l; D[f'lowerarm02.{q}'] = rot(dl, tw * .8) @ base_l; D[wr] = Rl; s.bend = max(getattr(s, 'bend', 0), math.degrees(math.acos(np.clip(nrm(Rl @ h['f']) @ dl, -1, 1))) if not H.get('idle') else 0)
            for k in range(1, 5): D[f'metacarpal{k}.{q}'] = Rl
            for k, R in s.fingers(q, sh).items(): D[k] = Rl @ R
            s.shift = {**getattr(s, 'shift', {}), q: shift}
            if not H.get('idle'): out[q] = dict(joints=s.O + (s.Y @ (wrist + (Rl @ J.T).T).T).T, pads=s.O + (s.Y @ (wrist + (Rl @ pads.T).T).T).T, f=Rw @ h['f'], n=Rw @ h['n'], palm=s.O + s.Y @ (wrist + Rl @ ((J[0] + J[5] + J[17]) / 3 + h['n'] * .014 + h['f'] * .008)))
        for b in s.order:
            if b not in D:
                p = r[b]['parent']
                if p is None: D[b] = np.eye(3)
                else: D[b] = fixed.get(b, D[p])
        s.D = D; return out
    def key(s, frame):
        """Key only what moved; a joint that starts moving again gets a key just before."""
        K = s.__dict__.setdefault('_k', {})
        for b in s.order:
            p = s.rest[b]['parent']; Rb = s.rest[b]['R']; Dp = s.D[p] if p else np.eye(3); pb = s.arm.pose.bones[b]; up = b.startswith('upperarm01'); M_ = Rb.T @ Dp.T @ s.D[b] @ Rb; L_ = Rb.T @ (Dp.T @ s.shift.get(b[-1], np.zeros(3))) if up else np.zeros(3); last = K.get(b)
            if last is not None and np.abs(last[0] - M_).max() < 1e-6 and np.abs(last[1] - L_).max() < 1e-7: continue
            q = Matrix(M_.tolist()).to_quaternion()
            if last is not None:
                if last[2].dot(q) < 0: q.negate()
                if last[3] < frame - 1: pb.rotation_quaternion = last[2]; pb.keyframe_insert('rotation_quaternion', frame=frame - 1); up and (setattr(pb, 'location', Vector(last[1].tolist())), pb.keyframe_insert('location', frame=frame - 1))
            pb.rotation_quaternion = q; pb.keyframe_insert('rotation_quaternion', frame=frame)
            if up: pb.location = Vector(L_.tolist()); pb.keyframe_insert('location', frame=frame)
            K[b] = (M_, L_, q.copy(), frame)
TIP = .80
