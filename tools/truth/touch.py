"""Touch set: blender -b --factory-startup -P tools/truth/touch.py -- <clip> <all|truth|preview> [spp]   (resumable: frames on disk are skipped)
all: truth first, then the pictures: linear half EXR per frame in out/truth/<clip>/b. truth: depth + mask EXR in t, and truth.json. finish.py makes the published files."""
import sys, os, json, math; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import time
import bpy, numpy as np, common as C, rooms as R, motion as M
from human import Human, rot
from mathutils import Matrix, Vector
P = M
# cam: position and target in the room frame, fov. ball c: room frame. person: shoulders' middle, yaw (0 faces -y, 180 faces +y)
def laptop(dist=.5, x=0, z=.17, r=.085, person=.95, fov=52, cam=(0, .17, .235), pitch=2): return dict(cam=cam, yaw=180, pitch=pitch, fov=fov, c=(x, cam[1] - dist, z), r=r, yawp=180, sh=(x * .4, cam[1] - person, .27))
def desk(c=(0, -.06, .15), r=.085, fov=60, cam=(0, -.345, .50), look=None, sh=(0, -.50, .36), pitch=None): return dict(cam=cam, look=look or (c[0] * .6, c[1] + .02, c[2] * .55), fov=fov, c=c, r=r, yawp=180, sh=sh)
def two(k): return k
CL = {}
def clip(name, room, sec, view, human, script, **o): CL[name] = dict(room=room, sec=sec, view=view, human=human, script=script, **o)
clip('t01-poke-laptop', 'daylight', 6, laptop(.48, .02), dict(sex='male', skin='young_caucasian_male', clothes='male_casualsuit01', hair='short02'),
     lambda r: dict(R=M.poke(r, 1, .2) + M.poke(r, 1, 2.1, side=(.1, .55, -.75), deep=.045, dwell=.3) + M.poke(r, 1, 4.0, side=(.75, .1, -.6), deep=.02, dwell=.08)))
clip('t02-pass-desk', 'office', 6,  desk((.0, -.08, .16), .08), dict(sex='female', skin='young_asian_female', clothes='female_elegantsuit01', hair='bob01', hand=-.3),
     lambda r: dict(R=M.sweep(r, 1, .1, -(r + .075), y=.03, T=1.15) + M.sweep(r, 1, 1.75, r + .075, y=0, T=1.3, back=True) + M.sweep(r, 1, 3.6, 0, y=.0, T=1.5, x=.22) + [M.K(5.9, 'middle', (.05, .0, -(r + .10)), (-.2, .25, .95), (-.1, -1, .2), 'relaxed')]), stop=156)
def _pinch(r): k, e = M.pinchhold(r, 1, .3); return dict(R=k, holds=[e])
clip('t03-pinch-laptop', 'office', 3, laptop(.42, -.02, .16, .07), dict(sex='male', skin='young_african_male', clothes='male_casualsuit06', hair='afro01'), _pinch)
def _cup(r): k, e = M.cup(r, 1, .2, hold=.95); return dict(R=k, holds=[e])
clip('t04-cup-desk', 'kitchen', 3, desk((.02, -.06, .19), .075, cam=(0, -.34, .53)), dict(sex='male', skin='middleage_caucasian_male', clothes='male_casualsuit03', hair='short04', hand=.4), _cup)
def _two(r): k, e = M.stretch(r, .3); return dict(R=k[1], L=k[-1], holds=[e])
clip('t05-stretch-laptop', 'evening', 5, laptop(.52, 0, .17, .085), dict(sex='female', skin='young_caucasian_female', clothes='female_casualsuit01', hair='ponytail01', hand=-.2, hsv=(.95, .6, 1.1)), _two)
def _throw(r): k, e = M.grab(r, 1, 2.4, hold=.35, throw=(-.6, .45, .6)); return dict(R=M.flick(r, 1, .2) + k, holds=[e], flick=1.07)
clip('t06-flick-throw-desk', 'daylight', 5.6, desk((-.02, -.05, .17), .075), dict(sex='male', skin='young_asian_male', clothes='male_casualsuit02', hair='short01', hsv=(.0, .35, .8)), _throw)
# front pass on the line from the camera to the ball (t02's low pass misses the outline): over the ball at 8 cm, back at 6 cm, no contact
clip('t13-front-desk', 'daylight', 3, desk((.0, -.08, .15), .075), dict(sex='male', skin='young_asian_male', clothes='male_casualsuit02', hair='short01', hsv=(.0, .35, .8)),
     lambda r: dict(R=M.sweep(r, 1, .1, -(r + .08) * .6, y=(r + .08) * .8, T=1.15) + M.sweep(r, 1, 1.55, -(r + .06) * .6, y=(r + .06) * .8, T=1.2, back=True, shape='flat')), every=1)
def _two_pokes(r): a = M.poke(r, -1, 0, side=(.3, .4, -.85), shape='lazypoint', deep=.025); b = M.poke(r, -1, 1.3, side=(.15, .55, -.75), shape='lazypoint', deep=.04, dwell=.1); return dict(L=[k for k in a if k['t'] < 1.4] + b[1:])
clip('t14-poke-left-evening', 'evening', 3, laptop(.52, -.02, .18, .08, person=1.0, fov=56), dict(sex='female', skin='young_african_female', clothes='female_elegantsuit01', hair='braid01', hand=-.5, hsv=(.62, .7, 1.2)), _two_pokes, blur=.5, every=1, screen=3)
clip('t08-pass-near', 'night', 6, laptop(.33, .0, .20, .05, person=.8, fov=60, pitch=-1), dict(sex='male', skin='young_caucasian_male2', clothes='male_casualsuit05', hair='short03', hand=.5, thick=.4),
     lambda r: dict(R=M.sweep(r, 1, .1, -(r + .05), y=.0, T=1.2, x=.15, shape='flat', f=(-.2, 1, .2), n=(0, -.15, 1), anchor='palm') + M.sweep(r, 1, 2.0, .0, y=.0, T=1.5, x=.15, shape='relaxed', f=(-.25, .95, .25), n=(-.1, -.2, 1), back=True, anchor='palm') + M.poke(r, 1, 4.0, deep=.025)))
def _two2(r): k, e = M.stretch(r, .4, far=.10, tilt=-.2, hold=.8); return dict(R=k[1], L=k[-1], holds=[e])
clip('t09-stretch-desk', 'red', 5.4, desk((0, -.05, .16), .08), dict(sex='male', skin='old_african_male', clothes='male_elegantsuit01', hair='short04'), _two2)
def _grab(r): k, e = M.grab(r, -1, .3, hold=1.4); return dict(L=k, holds=[e])
clip('t10-grab-left-laptop', 'kitchen', 5, laptop(.55, .03, .16, .07), dict(sex='female', skin='middleage_asian_female', clothes='female_elegantsuit01', hair='bob01', hsv=(.4, .8, 1.2)), _grab)
clip('t11-palm-wave-laptop', 'evening', 5.6, laptop(.58, -.06, .19, .085, person=1.05), dict(sex='male', skin='old_caucasian_male', clothes='male_casualsuit03', hair='short02', hairhsv=(.5, .1, 2.2)),
     lambda r: dict(R=M.openpalm(r, 1, .1, at=(.17, -.04, -.05)) + M.wave(r, 1, 2.9)))
def _type(r):
    K = []; rng = np.random.default_rng(4)
    for i in range(24): K.append(M.K(i * .25, 'palm', (.10 + .02 * math.sin(i), -.135 + .006 * (i % 2), -.075 + .01 * math.cos(i * 1.7)), (-.25, -.08, .95), (0, -1, -.1), 'rest' if i % 2 else 'relaxed'))
    return dict(R=K, L=[{**k, 'at': k['at'] * [-1, 1, 1] + [0, .006 * math.sin(k['t'] * 21), 0], 'f': k['f'] * [-1, 1, 1], 't': k['t'] + .12} for k in K])
clip('t12-typing-desk', 'night', 6, desk((-.03, .0, .20), .075, cam=(.10, -.345, .52), look=(-.02, -.03, .06), sh=(-.03, -.52, .36)), dict(sex='female', skin='old_caucasian_female', clothes='female_elegantsuit01', hair='bob02', hsv=(.55, .7, 1.1)), _type)

if __name__ == '__main__':
    a = sys.argv[sys.argv.index('--') + 1:]; name, mode = a[0], a[1]; spp = int(a[2]) if len(a) > 2 else 32; c = CL[name]; v = c['view']; EV = c.get('every', 1 if name[:3] == 't01' else 2); W, H, FPS = 1280, 720, 30; NF = round(c['sec'] * FPS); D = f'{C.ROOT}/out/truth/{name}'; os.makedirs(D, exist_ok=True)
    S = C.start(W, H, spp); info = R.build(c['room']); scr = c.get('screen'); scr and (R.LIGHTS.clear(), R.area((0, v['cam'][1] + .01, v['cam'][2] - .11), (0, v['cam'][1] - 1, v['cam'][2] - .02), .32, scr, (.84, .92, 1), .2, name='laptop screen'), info.update(lights=list(info['lights']) + list(R.LIGHTS))); cam = C.camera(v['cam'], v.get('look'), v['fov'], math.radians(v.get('yaw', 0)), math.radians(v.get('pitch', 0))); bpy.context.view_layer.update(); F = C.Frame(cam)
    close = 'desk' in name or v['r'] < .06; h = Human('p', **c['human'], sub=2 if close else 1, clothsub=1 if close else 0, arms=''.join(q for q in 'RL' if q in c['script'](v['r'])) if 'desk' in name else ''); Y = rot((0, 0, 1), math.radians(v['yawp'])); mid = (h.rest['upperarm01.L']['head'] + h.rest['upperarm01.R']['head']) / 2; h.place(np.array(v['sh']) - Y @ mid, math.radians(v['yawp']))
    ctr = np.array(v['c'], float); r = v['r']; to_dir = lambda d: Y @ np.array([-d[0], -d[2], d[1]]); to = lambda p: ctr + to_dir(p); s = c['script'](r); holds = s.pop('holds', []); fl = s.pop('flick', None)      # person: right=-x, up=z, forward=-y
    tr = {q: M.Track(k, h, q, NF, FPS, to, to_dir, seed=hash(name) % 1000 if 0 else sum(map(ord, name)) + ord(q)) for q, k in s.items()}
    truth = {q: [] for q in tr}; t_ = np.arange(NF + 1) / FPS
    for f in range(NF + 1):
        o = h.frame({q: T.at(f) for q, T in tr.items()}, lean=(.012 * math.sin(f / 37 + 1), .01 * math.sin(f / 51)), look=ctr + [0, 0, .02]); h.key(f + 1)
        for q in tr: truth[q].append(o[q])
    print(name, 'reach %.2f twist %.0f bend %.0f' % (h.reach, math.degrees(h.twist), h.bend), 'pinch gap mm', getattr(h, 'pinch_gap', 0) * 1000)
    for m in {m for o in h.meshes for m in [o]}: pass
    if mode == 'dry': sys.exit()
    if mode == 'preview':
        C.beauty(12); S.render.resolution_percentage = 40; S.view_settings.view_transform = 'Standard'; S.view_settings.exposure = math.log2(info['exposure']); i = S.render.image_settings; i.file_format = 'PNG'; i.color_depth = '8'
        ball = None
        if len(a) > 3:
            bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=ctr.tolist(), segments=48, ring_count=24); ball = bpy.context.object; ball.data.materials.append(R.mat('ball', (.3, .6, 1), .3, trans=.0)); ball.data.materials[0].node_tree.nodes['Principled BSDF'].inputs['Alpha'].default_value = .5
        n = int(a[4]) if len(a) > 4 else 8
        for k in range(n): f = round((k + .5) * NF / n) + 1; S.frame_set(f); S.render.filepath = f'/tmp/dh/pv/{name}_{k:02d}.png'; bpy.ops.render.render(write_still=True)
        sys.exit()
    # ---- truth (kept from an earlier turn when the hands are the same)
    try: old = json.load(open(D + '/truth.json')); same = all(np.abs(np.array(old['hands'][dict(R='right', L='left')[q]]['joints']) - np.array([F.p(truth[q][f]['joints']) for f in range(NF)])).max() < 2e-5 for q in tr) and old['ball']['radius'] == r
    except Exception: same = False
    if not same:
        for x in ('t', 'b'): os.path.isdir(f'{D}/{x}') and [os.remove(f'{D}/{x}/{y}') for y in os.listdir(f'{D}/{x}')]
        centre = np.repeat(ctr[None], NF + 1, 0); held = np.zeros(NF + 1, bool)
        for e in holds:          # while held the ball rides with the hand
            i0, i1 = math.ceil(e['begin'] * FPS), math.floor(e['end'] * FPS); q = 'R' if 'R' in tr else 'L'
            ref = lambda i: (truth['R'][i]['pads'][:2].mean(0) + truth['L'][i]['pads'][:2].mean(0)) / 2 if e['mode'] == 'two' else truth[q][i]['pads'][:2].mean(0) if e['mode'] == 'pinch' else truth[q][i]['palm']
            off = centre[i0] - ref(i0)
            for i in range(i0, min(i1, NF) + 1): centre[i] = ref(i) + off; held[i] = True
            if i1 < NF:
                vel = (centre[i1] - centre[i1 - 3]) / 3 if e.get('throw') else np.zeros(3)
                for i in range(i1 + 1, NF + 1): centre[i] = centre[i1] + vel * (i - i1) if e.get('throw') else centre[i1]
            e['side'] = 'both' if e['mode'] == 'two' else dict(R='right', L='left')[q]
        body = h.body; body.modifiers['sub'].levels = 1; [setattr(o, 'hide_viewport', True) for o in bpy.data.objects if o.type == 'MESH' and o != body]; used = np.array(body['used']); inv = -np.ones(19158, int); inv[used] = np.arange(len(used)); gaps = {q: np.zeros((NF + 1, 6)) for q in tr}
        for f in range(NF + 1):
            S.frame_set(f + 1); ev = body.evaluated_get(bpy.context.evaluated_depsgraph_get()); co = np.zeros(len(ev.data.vertices) * 3, np.float32); ev.data.vertices.foreach_get('co', co); co = co.reshape(-1, 3)[:len(used)]; Mw = np.array(ev.matrix_world); co = co @ Mw[:3, :3].T + Mw[:3, 3]
            for q in tr:
                ix, part = h.contact[q]; d = np.linalg.norm(co[inv[ix]] - centre[f], axis=1) - r
                for k in range(6): gaps[q][f, k] = d[part == k].min()
        ev_ = []
        for q in tr:
            for k in range(6):
                g = gaps[q][:, k]
                for f in range(1, NF + 1):
                    for sgn, nm in ((1, 'begin'), (-1, 'end')):
                        if g[f - 1] * sgn > 0 >= g[f] * sgn: u = g[f - 1] / (g[f - 1] - g[f]); ev_.append(dict(type=nm, hand=dict(R='right', L='left')[q], part=k, t=round((f - 1 + u) / FPS, 4), held=bool(held[f])))
        pos, quat = F.cam(cam.matrix_world); from human import base
        size = {q: float(np.linalg.norm(truth[q][0]['joints'][0] - truth[q][0]['joints'][9])) for q in tr}
        J = dict(name=name, fps=FPS, frames=NF, set='touch', room=C.room_truth(info, F), camera=dict(**C.intrinsics(cam, W, H), pos=pos, quat=quat, static=True, mirrored=False), depth=dict(file='depth.bin', w=640, h=360, type='uint16', unit='mm', every=EV), mask=dict(every=EV, file='mask.bin', w=640, h=360, type='uint8', values={'0': 'room', '1': 'hand', '2': 'other skin', '3': 'clothes', '4': 'hair or eyes'}),
            person={k: v_ for k, v_ in c['human'].items()}, handLength={dict(R='right', L='left')[q]: round(x, 5) for q, x in size.items()}, shutter=c.get('blur', .4 if name[:3] in ('t01', 't06', 't11') else 0) / FPS, exposure=info['exposure'],
            ball=dict(radius=r, home=C.rnd(F.p(ctr)), centre=C.rnd(F.p(centre[:NF]))), hands={dict(R='right', L='left')[q]: dict(joints=C.rnd([F.p(truth[q][f]['joints']) for f in range(NF)]), palm=dict(pos=C.rnd([F.p(truth[q][f]['palm']) for f in range(NF)]), normal=C.rnd([F.d(truth[q][f]['n']) for f in range(NF)])), gap=C.rnd(gaps[q][:NF])) for q in tr},
            contacts=sorted(ev_, key=lambda e: e['t']), holds=[{**e, **({'throw': C.rnd(F.d(to_dir(e['throw'])))} if 'throw' in e else {})} for e in holds], **({'flick': fl} if fl else {}))
        json.dump(J, open(D + '/truth.json', 'w')); print('contacts', [(e['type'], e['part'], e['t']) for e in J['contacts'] if e['type'] == 'begin'][:12])
    body = h.body; print('kept old truth' if same else 'new truth')
    [setattr(o, 'hide_viewport', False) for o in bpy.data.objects if o.type == 'MESH']; body.modifiers['sub'].levels = 0; C.truth_pass(640, 360); os.makedirs(D + '/t', exist_ok=True)
    for f in range(0, NF, EV):
        p = f'{D}/t/{f:04d}.exr'
        if os.path.exists(p): continue
        C.clock()
        S.frame_set(f + 1); S.render.filepath = p[:-4] + '.part.exr'; bpy.ops.render.render(write_still=True); os.replace(p[:-4] + '.part.exr', p)
    if mode == 'truth': sys.exit()
    # pictures: the still room once and well, then only the box around the person; finish.py joins them
    os.makedirs(D + '/b', exist_ok=True); S.render.resolution_x, S.render.resolution_y = 960, 540; print('time to first picture', round(time.time() - C.T0)); sys.stdout.flush()
    if not os.path.exists(D + '/plate.exr'): C.beauty(96); [setattr(o, 'hide_render', True) for o in h.meshes]; C.render(D + '/plate.exr'); [setattr(o, 'hide_render', False) for o in h.meshes]
    C.beauty(spp, blur=c.get('blur', .4 if name[:3] in ('t01', 't06', 't11') else 0))
    for f in range(c.get('stop', NF)):
        p = f'{D}/b/{f:04d}.exr'
        if not os.path.exists(p): S.frame_set(f + 1); C.border([f'{D}/t/{k:04d}.exr' for k in range(f - 2, f + 3)], pad=80 if 'desk' in name else 26) or (setattr(S.render, 'border_max_x', .02), setattr(S.render, 'border_max_y', .02)); C.render(p)
