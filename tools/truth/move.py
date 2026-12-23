"""Set D, handheld phone clips. blender -b --factory-startup -P tools/truth/move.py -- <clip> <beauty|truth|preview> [spp]"""
import sys, os, json, math; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, numpy as np, common as C, rooms as R
from mathutils import Matrix, Vector
W, H, FPS, NF = 1920, 1080, 30, 90
# way: camera positions, targets (room frame) spread evenly over the 8 s; shake: metres / degrees; shutter in frames
CL = {
    'm1-arc-daylight': dict(room='daylight', fov=42, way=[(-.6, -.9, .60), (-.25, -.98, .57), (.1, -.95, .54), (.4, -.88, .56)], look=[(0, .05, .05), (.02, .05, .05), (.0, .02, .05), (-.03, .05, .05)], shake=(.006, .35), shutter=.3),
    'm2-push-evening': dict(room='evening', fov=43, way=[(.3, -1.25, .75), (.15, -1.0, .62), (0, -.75, .5), (-.12, -.55, .42)], look=[(0, .1, .1), (0, .1, .08), (-.05, .12, .06), (-.08, .15, .05)], shake=(.008, .5), shutter=.5),
    'm3-side-kitchen': dict(room='kitchen', fov=41, way=[(-.9, -.9, .7), (-.35, -.95, .66), (.2, -.9, .72), (.6, -.95, .66)], look=[(-.4, .2, .05), (-.1, .15, .05), (.2, .15, .05), (.35, .2, .05)], shake=(.010, .7), shutter=.35),
    'm4-orbit-red': dict(room='red', fov=44, way=[(1.25, -.35, .6), (.95, -.85, .62), (.35, -1.15, .6), (-.4, -1.1, .55)], look=[(0, .1, .05), (.0, .08, .06), (0, .08, .08), (0, .1, .05)], shake=(.007, .45), shutter=.5)}
def spline(P, u):
    P = np.array(P, float); P = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]]); x = u * (len(P) - 3); i = min(int(x), len(P) - 4); t = x - i; a, b, c, d = P[i:i + 4]; return .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)
def wob(seed, n):
    r = np.random.default_rng(seed); f = r.uniform([.25] * 2 + [.8] * 2 + [2.2] * 2 + [5], [.6] * 2 + [1.6] * 2 + [4] * 2 + [8], (n, 7)); p = r.uniform(0, 6.28, (n, 7)); a = np.array([1, .8, .35, .3, .1, .08, .03]); return lambda t: (a * np.sin(6.283 * f * t + p)).sum(1) / 1.3
if __name__ == '__main__':
    a = sys.argv[sys.argv.index('--') + 1:]; name, mode = a[:2]; spp = int(a[2]) if len(a) > 2 else 16; c = CL[name]; S = C.start(W, H, spp); info = R.build(c['room']); cam = C.camera(c['way'][0], c['look'][0], c['fov']); cam.rotation_mode = 'QUATERNION'
    w = wob(sum(map(ord, name)), 6); last = None
    for f in range(-1, NF + 1):
        t = f / FPS; u = min(1, max(0, (t + .3) / (NF / FPS + .6))); k = w(t); p = spline(c['way'], u) + k[:3] * c['shake'][0]; l = spline(c['look'], u); v = Vector(l - p); yaw = math.atan2(-v.x, v.y) + math.radians(k[3] * c['shake'][1]); pit = math.atan2(v.z, math.hypot(v.x, v.y)) + math.radians(k[4] * c['shake'][1])
        q = (Matrix.Rotation(yaw, 3, 'Z') @ Matrix.Rotation(math.pi / 2 + pit, 3, 'X') @ Matrix.Rotation(math.radians(k[5] * c['shake'][1] * 1.5), 3, 'Z')).to_quaternion()
        if last and last.dot(q) < 0: q.negate()
        last = q; cam.location = p; cam.rotation_quaternion = q; cam.keyframe_insert('location', frame=f + 1); cam.keyframe_insert('rotation_quaternion', frame=f + 1)
    D = f'{C.ROOT}/out/truth/{name}'; os.makedirs(D + '/b', exist_ok=True); os.makedirs(D + '/t', exist_ok=True)
    if mode == 'preview':
        C.beauty(12); S.render.resolution_percentage = 27; S.view_settings.view_transform = 'Standard'; S.view_settings.exposure = math.log2(info['exposure']); i = S.render.image_settings; i.file_format = 'PNG'; i.color_depth = '8'
        for k in range(6): S.frame_set(8 + 15 * k); S.render.filepath = f'/tmp/dh/pv/{name}_{k}.png'; bpy.ops.render.render(write_still=True)
    elif mode == 'beauty':
        C.beauty(spp, blur=c['shutter']); S.render.resolution_percentage = 50
        for f in range(NF):
            p = f'{D}/b/{f:04d}.exr'
            if not os.path.exists(p): S.frame_set(f + 1); C.render(p)
    else:
        S.frame_set(1); bpy.context.view_layer.update(); M0 = cam.matrix_world.copy()
        class K: location = M0.to_translation(); rotation_euler = M0.to_euler(); parent = None; matrix_world = M0
        F = C.Frame(K); dg = bpy.context.evaluated_depsgraph_get(); w_, d_ = info['desk']; pts = []
        for x in np.linspace(-.38, .38, 9):           # free places on the desk top itself
            for y in (-.28, -.18, -.05, .08, .2): hit, loc, n, *_ = S.ray_cast(dg, (x * w_ * .95, y * d_ / .8, .5), (0, 0, -1)); pts += [np.array(loc)] if hit and abs(loc.z) < .0015 and abs(x * w_) < w_ / 2 - .05 else []
        def shot(P):
            m = np.array(cam.matrix_world); q = (P - m[:3, 3]) @ m[:3, :3]; fy = H / 2 / math.tan(cam.data.angle_y / 2); px = [W / 2 - fy * q[0] / q[2], H / 2 + fy * q[1] / q[2]]; o = Vector(m[:3, 3]); d = Vector(P) - o; L = d.length; hit, loc, *_ = S.ray_cast(bpy.context.evaluated_depsgraph_get(), o, d.normalized()); return px, bool(q[2] < 0 and 0 <= px[0] < W and 0 <= px[1] < H and (not hit or (loc - o).length > L - .003))
        cams, tr = [], [[] for _ in pts]
        for f in range(NF):
            S.frame_set(f + 1); pos, q = F.cam(cam.matrix_world); cams.append(dict(pos=pos, quat=q))
            for i, P in enumerate(pts): tr[i].append(shot(P))
        seen = np.array([np.mean([v for _, v in T]) for T in tr]); order = np.argsort(-seen); pick = []      # six well-seen points, far from each other
        for need in (.999, .9, .7, .4):
            for gap in (.35, .25, .15):
                for i in order:
                    if len(pick) < 6 and seen[i] >= need and i not in pick and all(np.linalg.norm(pts[i] - pts[j]) > gap for j in pick): pick.append(i)
        I = C.intrinsics(cam, W, H); J = dict(name=name, set='move', fps=FPS, frames=NF, clip='clip.mp4', camera=dict(**I), path=cams, room=C.room_truth(info, F), exposure=info['exposure'], shutter=c['shutter'] / FPS, depth=dict(file='depth.bin', w=960, h=540, type='uint16', unit='mm', every=10), points=[dict(world=C.rnd(F.p(pts[i])), px=[[round(float(x), 3) for x in p] for p, _ in tr[i]], visible=[int(v) for _, v in tr[i]]) for i in pick])
        json.dump(J, open(D + '/truth.json', 'w')); print('contacts: points', len(pick), 'seen', seen[pick].round(2).tolist()); C.truth_pass(960, 540)
        for f in range(0, NF, 10): S.frame_set(f + 1); C.render(f'{D}/t/{f:04d}.exr')
