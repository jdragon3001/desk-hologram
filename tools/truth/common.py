"""Shared render settings, camera, and the change from Blender's room frame to the app's frame (docs/CONTRACTS.md: y up, camera at the origin looking to -Z, turned only by pitch and roll)."""
import bpy, math, os, json
import numpy as np
from mathutils import Matrix, Vector
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..')); OUT = ROOT + '/media/truth'
Z2Y = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], float)        # Blender z-up -> y-up, looking along +y -> -z
def start(w=1280, h=720, spp=32):
    bpy.ops.wm.read_factory_settings(use_empty=True); S = bpy.context.scene; S.render.engine = 'CYCLES'; pr = bpy.context.preferences.addons['cycles'].preferences; pr.compute_device_type = 'METAL'; pr.get_devices()
    for d in pr.devices: d.use = d.type == 'METAL'
    if hasattr(pr, 'kernel_optimization_level'): pr.kernel_optimization_level = 'OFF'      # no minutes of background shader compiling
    c = S.cycles; c.device = 'GPU'; S.render.resolution_x, S.render.resolution_y, S.render.resolution_percentage = w, h, 100; S.render.use_persistent_data = True; S.render.fps = 30
    w_ = bpy.data.worlds.new('w'); S.world = w_; w_.use_nodes = True; w_.node_tree.nodes['Background'].inputs[0].default_value = (.01, .01, .012, 1)
    c.max_bounces = 8; c.diffuse_bounces = 4; c.glossy_bounces = 4; c.transmission_bounces = 4; c.transparent_max_bounces = 16; c.caustics_reflective = c.caustics_refractive = False; c.sample_clamp_indirect = 4; c.blur_glossy = .5; c.use_light_tree = True
    beauty(spp); return S
def beauty(spp, blur=0.):
    S = bpy.context.scene; c = S.cycles; c.samples = spp; c.max_bounces = 8; c.use_adaptive_sampling = True; c.adaptive_threshold = .02; c.use_denoising = True; c.denoiser = 'OPENIMAGEDENOISE'; c.denoising_use_gpu = True; c.denoising_prefilter, c.denoising_quality = ('NONE', 'BALANCED') if spp <= 32 else ('ACCURATE', 'HIGH'); c.pixel_filter_type = 'BLACKMAN_HARRIS'; c.filter_width = 1.5
    S.render.use_motion_blur = blur > 0; S.render.motion_blur_shutter = blur or .5; v = S.view_layers[0]; v.use_pass_z = False; v.use_pass_material_index = False; v.use_pass_position = v.use_pass_normal = v.use_pass_diffuse_color = False
    i = S.render.image_settings
    if hasattr(i, 'media_type'): i.media_type = 'IMAGE'
    i.file_format = 'OPEN_EXR'; i.color_mode = 'RGB'; i.color_depth = '16'; i.exr_codec = 'ZIP'
def truth_pass(w, h, extra=False):
    """One exact ray through each pixel centre, no blur: planar depth and material index."""
    S = bpy.context.scene; c = S.cycles; c.samples = 1; c.use_adaptive_sampling = False; c.use_denoising = False; c.pixel_filter_type = 'BOX'; c.filter_width = .01; S.render.use_motion_blur = False; S.render.resolution_x, S.render.resolution_y = w, h
    c.max_bounces = 0; v = S.view_layers[0]; v.use_pass_z = True; v.use_pass_material_index = True; v.use_pass_normal = v.use_pass_diffuse_color = extra; i = S.render.image_settings
    if hasattr(i, 'media_type'): i.media_type = 'MULTI_LAYER_IMAGE'
    i.file_format = 'OPEN_EXR_MULTILAYER'; i.color_depth = '32'; i.exr_codec = 'ZIP'
def camera(pos, look=None, fov=60, yaw=0., pitch=0., roll=0.):
    """Room frame. yaw 0 looks along +y; pitch down is negative. fov is vertical, degrees."""
    S = bpy.context.scene; d = bpy.data.cameras.new('cam'); o = bpy.data.objects.new('cam', d); S.collection.objects.link(o); S.camera = o; d.sensor_fit = 'VERTICAL'; d.angle_y = math.radians(fov); d.clip_start = .005; d.clip_end = 60
    if look is not None: v = Vector(look) - Vector(pos); yaw = math.atan2(-v.x, v.y); pitch = math.atan2(v.z, math.hypot(v.x, v.y))
    o.location = pos; o.rotation_euler = Matrix.Rotation(yaw, 3, 'Z').__matmul__(Matrix.Rotation(math.pi / 2 + pitch, 3, 'X')).__matmul__(Matrix.Rotation(roll, 3, 'Z')).to_euler(); return o
class Frame:
    """room -> app: move the first camera to the origin, take out its yaw."""
    def __init__(s, cam):
        m = cam.matrix_world if cam.parent is None else cam.matrix_world; s.o = np.array(cam.location); d = np.array(cam.rotation_euler.to_matrix()) @ np.array([0, 0, -1.]); a = math.atan2(-d[0], d[1]); c, k = math.cos(-a), math.sin(-a); s.R = Z2Y @ np.array([[c, -k, 0], [k, c, 0], [0, 0, 1]])
    def p(s, v): return ((np.asarray(v, float) - s.o) @ s.R.T)
    def d(s, v): return np.asarray(v, float) @ s.R.T
    def cam(s, M):
        """Blender camera matrix -> pos, quaternion xyzw (three.js camera: looks along its own -Z, y up)."""
        M = np.array(M); R = s.R @ M[:3, :3]; q = Matrix(R.tolist()).to_quaternion(); return s.p(M[:3, 3]).round(6).tolist(), [round(x, 7) for x in (q.x, q.y, q.z, q.w)]
import time
T0 = time.time()
def clock():
    """Stop cleanly (code 9: go on later) when the queue slot is nearly over."""
    if time.time() - T0 > float(os.environ.get('TRUTH_SECONDS', 1e9)) - 25: os._exit(9)
def rnd(a, n=5): return np.round(np.asarray(a, float), n).tolist()
def intrinsics(cam, w, h): f = h / 2 / math.tan(cam.data.angle_y / 2); return dict(w=w, h=h, fx=round(f, 4), fy=round(f, 4), cx=w / 2, cy=h / 2, fovY=round(math.degrees(cam.data.angle_y), 4))
def seat(human, sh, yaw=180.):
    """Sit a person down with the middle of the shoulders at sh. Returns the turn from body to room axes."""
    from human import rot
    Y = rot((0, 0, 1), math.radians(yaw)); mid = (human.rest['upperarm01.L']['head'] + human.rest['upperarm01.R']['head']) / 2; human.place(np.array(sh) - Y @ mid, math.radians(yaw)); return Y
def border(paths, w=640, h=360, pad=26):
    """Render only the box around the person, found in the finished mask frames (pad: mask pixels). False when nobody is there."""
    import OpenEXR
    S = bpy.context.scene; m = np.zeros((h, w), bool)
    for p in paths:
        if os.path.exists(p):
            with OpenEXR.File(p) as f: m |= np.isin(next(v.pixels for q in f.parts for k, v in q.channels.items() if 'Material Index' in k), (8, 9, 10, 11))
    y, x = np.where(m.any(1))[0], np.where(m.any(0))[0]
    if not len(y): return False
    S.render.use_border = True; S.render.use_crop_to_border = False; S.render.border_min_x, S.render.border_max_x = max(0, x[0] - pad) / w, min(w, x[-1] + pad) / w; S.render.border_min_y, S.render.border_max_y = 1 - min(h, y[-1] + pad) / h, 1 - max(0, y[0] - pad) / h; return True
def render(path):
    if os.path.exists(path): return
    clock(); S = bpy.context.scene; S.render.filepath = path[:-4] + '.part.exr'; bpy.ops.render.render(write_still=True); os.replace(path[:-4] + '.part.exr', path)
def room_truth(info, F):
    w, d = info['desk']; y = float(F.p([0, 0, 0])[1])
    return dict(name=info['name'], desk=dict(y=round(y, 5), center=rnd(F.p([0, 0, 0])), polygon=[rnd(F.p(q)) for q in ((-w / 2, -d / 2, 0), (w / 2, -d / 2, 0), (w / 2, d / 2, 0), (-w / 2, d / 2, 0))]), floorY=round(y - .74, 5),
        walls=[dict(point=rnd(F.p(q['point'])), normal=rnd(F.d(q['normal']))) for q in info['walls']],
        lights=[{**l, **{k: rnd(F.p(l[k])) for k in ('pos', 'to') if k in l}, **({'dir': rnd(-F.d(l['dir']) / np.linalg.norm(l['dir']))} if 'dir' in l else {})} for l in info['lights']])
