"""The no-camera stage: a dim room with a varnished table and a red lamp, seen exactly as ?room=fake sees it
(fov 45, pitch -12, table 0.35 m below the camera), plus its true depth. Assets: Poly Haven (CC0), fetched by tools/truth/fetch_assets.py.
  blender -b --factory-startup -P tools/ui/stage.py -- [samples] [width]"""
import bpy, os, sys, math, numpy as np
from mathutils import Vector
R = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..')); A = R + '/media/truth/_assets/poly'; OUT = R + '/assets/stage'
arg = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []; SPP = int(arg[0]) if arg else 64; W = int(arg[1]) if len(arg) > 1 else 960
bpy.ops.wm.read_factory_settings(use_empty=True); S = bpy.context.scene; D = -.35
def mat(name, col=(.5,.5,.5), rough=.5, tex=None, scale=1., rot=0, emit=0, coat=0, tint=None, metal=0, trans=0):
    m = bpy.data.materials.new(name); m.use_nodes = True; N, L = m.node_tree.nodes, m.node_tree.links; b = N['Principled BSDF']
    b.inputs['Base Color'].default_value = (*col, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    b.inputs['Coat Weight'].default_value = coat; b.inputs['Coat Roughness'].default_value = .16; b.inputs['Transmission Weight'].default_value = trans
    if emit: b.inputs['Emission Color'].default_value = (*col, 1); b.inputs['Emission Strength'].default_value = emit
    if tex:
        c = N.new('ShaderNodeTexCoord'); mp = N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (scale,)*3; mp.inputs['Rotation'].default_value = (0, 0, rot); L.new(c.outputs['Object'], mp.inputs['Vector'])
        def img(k, cs):
            p = f'{A}/tex/{tex}/{k}.jpg'
            if not os.path.exists(p): return None
            n = N.new('ShaderNodeTexImage'); n.image = bpy.data.images.load(p); n.image.colorspace_settings.name = cs; L.new(mp.outputs['Vector'], n.inputs['Vector']); return n
        d = img('diff', 'sRGB'); src = d.outputs['Color']
        if tint: x = N.new('ShaderNodeMix'); x.data_type = 'RGBA'; x.blend_type = 'MULTIPLY'; x.inputs['Factor'].default_value = 1; L.new(src, x.inputs[6]); x.inputs[7].default_value = (*tint, 1); src = x.outputs[2]
        L.new(src, b.inputs['Base Color']); n = img('nor', 'Non-Color')
        if n: q = N.new('ShaderNodeNormalMap'); q.inputs['Strength'].default_value = .35; L.new(n.outputs['Color'], q.inputs['Color']); L.new(q.outputs['Normal'], b.inputs['Normal'])
    return m
def box(name, lo, hi, m, bevel=0):
    bpy.ops.mesh.primitive_cube_add(size=1); o = bpy.context.object; o.name = name; o.location = [(a+b)/2 for a, b in zip(lo, hi)]; o.scale = [b-a for a, b in zip(lo, hi)]
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True); o.data.materials.append(m)
    if bevel: b = o.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = 5
    return o
def model(i, at, size=None, turn=0):
    before = set(bpy.data.objects); p = f'{A}/models/{i}/{i}.gltf'
    if not os.path.exists(p): print('missing', i); return
    bpy.ops.import_scene.gltf(filepath=p); new = [o for o in bpy.data.objects if o not in before]
    e = bpy.data.objects.new(i, None); S.collection.objects.link(e)
    for o in new:
        if o.parent is None: o.parent = e
    bpy.context.view_layer.update(); P = [o.matrix_world @ Vector(c) for o in new if o.type == 'MESH' for c in o.bound_box]
    lo = Vector([min(p[k] for p in P) for k in range(3)]); hi = Vector([max(p[k] for p in P) for k in range(3)]); s = size / (hi.z - lo.z) if size else 1
    e.scale = (s,)*3; e.rotation_euler = (0, 0, turn); c = Vector(((lo.x+hi.x)/2, (lo.y+hi.y)/2, lo.z)) * s; c.rotate(e.rotation_euler); e.location = Vector(at) - c; return e
def cyl(name, at, r1, r2, h, m, open_=False, thick=0):
    bpy.ops.mesh.primitive_cone_add(vertices=96, radius1=r1, radius2=r2, depth=h, end_fill_type='NOTHING' if open_ else 'NGON'); o = bpy.context.object; o.location = at; o.name = name; o.data.materials.append(m); bpy.ops.object.shade_auto_smooth()
    if thick: s = o.modifiers.new('s', 'SOLIDIFY'); s.thickness = thick
    return o
def rod(a, b, r, m): a, b = Vector(a), Vector(b); o = cyl('rod', (a+b)/2, r, r, (b-a).length, m); o.rotation_euler = (b-a).to_track_quat('Z', 'Y').to_euler(); return o
# room
wood = mat('wood', tex='dark_wood', scale=.75, rough=.3, coat=.55, tint=(.95, .62, .42), rot=math.pi/2)
box('table', (-1.25, .16, D-.045), (1.35, 1.52, D), wood, .006)
wall = mat('wall', tex='painted_plaster_wall', scale=.5, rough=.9, tint=(.62, .55, .55)); floor = mat('floor', tex='herringbone_parquet', scale=.6, rough=.45, tint=(.5, .4, .34))
box('wall', (-4, 3.3, -1.1), (4, 3.4, 2), wall); box('left', (-2.6, -1.5, -1.1), (-2.5, 3.4, 2), wall); box('floor', (-4, -2, -1.15), (4, 3.4, -1.1), floor); box('skirt', (-4, 3.27, -1.1), (4, 3.3, -.98), mat('skirt', (.4, .37, .36), .5), .004)
dark = mat('dark', (.035, .022, .016), .45)
# red lamp on a tripod
lx, ly = -1.12, 2.72; shade = mat('shade', (1, .115, .10), .8, emit=1.5); cyl('shade', (lx, ly, .20), .20, .145, .25, shade, True, .003); cyl('bulb', (lx, ly, .19), .03, .02, .07, mat('bulb', (1, .5, .33), .5, emit=24))
for k in range(3): a = k*2.094+.5; rod((lx, ly, .06), (lx+.30*math.cos(a), ly+.30*math.sin(a), -1.1), .011, dark)
# red strip far right, behind the shelf
box('strip', (1.98, 3.22, -1.0), (2.0, 3.25, 1.5), mat('strip', (1, .03, .07), .5, emit=26))
model('wooden_bookshelf_worn', (1.33, 3.02, -1.1), 1.55, 0); model('hanging_picture_frame_01', (.02, 3.27, .12), .62); model('hanging_picture_frame_02', (-.72, 3.27, .30), .34)
model('pachira_aquatica_01', (.60, 2.72, -1.1), 1.35, .6); model('modern_wooden_cabinet', (-.35, 3.0, -1.1), .62); model('book_encyclopedia_set_01', (-.62, 2.98, -.48), .22, .1); model('ceramic_vase_02', (.0, 2.95, -.48), .26); model('vintage_radio_transceiver', (-.28, 2.95, -.48), .17, .15)
# on the table: a mug (the hologram hides behind it), a notebook, glasses
glaze = mat('glaze', (.55, .50, .44), .28, coat=.4); mx, my = -.235, .69
cyl('mug', (mx, my, D+.048), .037, .040, .092, glaze, True, .0035); cyl('mugb', (mx, my, D+.004), .037, .037, .006, glaze); cyl('tea', (mx, my, D+.074), .037, .037, .001, mat('tea', (.05, .018, .006), .05))
bpy.ops.mesh.primitive_torus_add(major_radius=.024, minor_radius=.0055, major_segments=64, minor_segments=20); o = bpy.context.object; o.location = (mx-.047, my-.008, D+.048); o.rotation_euler = (math.pi/2, 0, .25); o.data.materials.append(glaze); bpy.ops.object.shade_smooth()
model('binder_notebook', (.47, .93, D), None, -.35); model('round_spectacles', (.40, .72, D), None, .5)
def area(at, to, size, power, col):
    l = bpy.data.lights.new('a', 'AREA'); l.size = size; l.energy = power; l.color = col; o = bpy.data.objects.new('a', l); o.location = at; o.rotation_euler = (Vector(to)-Vector(at)).to_track_quat('-Z', 'Y').to_euler(); S.collection.objects.link(o)
area((-2.2, .3, 1.5), (.1, 1.1, D), .9, 6.5, (1, .74, .52)); area((1.6, -1.2, 1.7), (0, 2.6, -.2), 1.6, 5.5, (.62, .72, 1)); area((lx, ly-.05, .3), (lx, 3.3, .7), .2, 2.2, (1, .22, .16))
w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.010, .009, .012, 1)
cd = bpy.data.cameras.new('c'); c = bpy.data.objects.new('c', cd); S.collection.objects.link(c); S.camera = c; cd.sensor_fit = 'VERTICAL'; cd.angle_y = math.radians(45); c.rotation_euler = (math.radians(90-12), 0, 0); cd.clip_start = .01
cd.dof.use_dof = True; cd.dof.focus_distance = .85; cd.dof.aperture_fstop = 5.6
S.render.engine = 'CYCLES'; pr = bpy.context.preferences.addons['cycles'].preferences; pr.compute_device_type = 'METAL'; pr.get_devices()
for d in pr.devices: d.use = d.type == 'METAL'
S.cycles.device = 'GPU'; S.cycles.samples = SPP; S.cycles.use_denoising = True; S.cycles.denoiser = 'OPENIMAGEDENOISE'; S.render.resolution_x = W; S.render.resolution_y = W*9//16; S.render.resolution_percentage = 100
S.view_settings.view_transform = 'Standard'; S.view_settings.exposure = 0; S.render.dither_intensity = 1.5
os.makedirs(OUT, exist_ok=True); S.render.image_settings.file_format = 'PNG'; S.render.filepath = OUT + '/stage.png'; bpy.ops.render.render(write_still=True)
# true depth: one sharp ray per pixel, no lens blur
dg = bpy.context.evaluated_depsgraph_get(); w2, h2 = 640, 360; z = np.zeros((h2, w2), np.float32); T = math.tan(math.radians(22.5)); M = c.matrix_world.to_3x3()
for y in range(h2):
    for x in range(w2):
        d = Vector((((x+.5)/w2*2-1)*T*16/9, (1-(y+.5)/h2*2)*T, -1)); L = d.length; hit, loc, *_ = S.ray_cast(dg, (0, 0, 0), M @ d); z[y, x] = (Vector(loc).length / L) if hit else 6
z.astype('<f2').tofile(OUT + '/depth.bin'); print('depth', z.min(), z.max(), 'centre bottom', z[-1, w2//2], 'should be', -D / (math.sin(math.radians(12)) + T*(1-1/h2)*math.cos(math.radians(12))))
