"""Six desk rooms. Room frame (Blender, metres): desk top is z=0 and centred on the origin, the wall behind the desk is at +y, the person sits at -y.
build(name) -> info dict with desk size, wall planes, lights. Assets: Poly Haven CC0 (fetch_assets.py)."""
import bpy, os, math, random
import numpy as np
from mathutils import Vector, Euler
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..')); A = ROOT + '/media/truth/_assets/poly'
FLOOR = -.74
def link(o): bpy.context.scene.collection.objects.link(o); return o
def mat(name, col=(.5, .5, .5), rough=.5, tex=None, size=1., rot=0, tint=None, coat=0, coatrough=.15, metal=0, trans=0, emit=0, bump=.5, roughmul=None, sat=1, val=1):
    """tex is laid on in world metres (box projection): size = metres per repeat."""
    m = bpy.data.materials.new(name); m.use_nodes = True; N, L = m.node_tree.nodes, m.node_tree.links; b = N['Principled BSDF']
    for k, v in {'Base Color': (*col, 1), 'Roughness': rough, 'Metallic': metal, 'Coat Weight': coat, 'Coat Roughness': coatrough, 'Transmission Weight': trans}.items(): b.inputs[k].default_value = v
    if emit: b.inputs['Emission Color'].default_value = (*col, 1); b.inputs['Emission Strength'].default_value = emit
    if tex:
        g = N.new('ShaderNodeNewGeometry'); mp = N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1 / size,) * 3; mp.inputs['Rotation'].default_value = (0, 0, rot); L.new(g.outputs['Position'], mp.inputs[0])
        def im(k, colour):
            p = f'{A}/tex/{tex}/{k}.jpg'
            if not os.path.exists(p): return None
            t = N.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(p, check_existing=True); t.image.colorspace_settings.name = 'sRGB' if colour else 'Non-Color'; t.projection = 'BOX'; t.projection_blend = .1; L.new(mp.outputs[0], t.inputs[0]); return t.outputs[0]
        c = im('diff', True); h = N.new('ShaderNodeHueSaturation'); h.inputs[1].default_value = sat; h.inputs[2].default_value = val; L.new(c, h.inputs['Color']); c = h.outputs[0]
        if tint: x = N.new('ShaderNodeMix'); x.data_type = 'RGBA'; x.blend_type = 'MULTIPLY'; x.inputs[0].default_value = 1; L.new(c, x.inputs[6]); x.inputs[7].default_value = (*tint, 1); c = x.outputs[2]
        L.new(c, b.inputs['Base Color']); r = im('rough', False)
        if r is not None and roughmul: q = N.new('ShaderNodeMath'); q.operation = 'MULTIPLY'; q.inputs[1].default_value = roughmul; L.new(r, q.inputs[0]); L.new(q.outputs[0], b.inputs['Roughness'])
        g2 = N.new('ShaderNodeRGBToBW'); L.new(h.outputs[0], g2.inputs[0]); u = N.new('ShaderNodeBump'); u.inputs['Strength'].default_value = bump; u.inputs['Distance'].default_value = .002; L.new(g2.outputs[0], u.inputs['Height']); L.new(u.outputs[0], b.inputs['Normal'])
    return m
def box(name, lo, hi, m, bevel=0):
    bpy.ops.mesh.primitive_cube_add(size=1); o = bpy.context.object; o.name = name; o.location = [(a + b) / 2 for a, b in zip(lo, hi)]; o.scale = [b - a for a, b in zip(lo, hi)]
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True); o.data.materials.append(m)
    if bevel: b = o.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = 3; bpy.ops.object.shade_auto_smooth()
    return o
def cone(name, at, r1, r2, h, m, open_=False, thick=0, v=64):
    bpy.ops.mesh.primitive_cone_add(vertices=v, radius1=r1, radius2=r2, depth=h, end_fill_type='NOTHING' if open_ else 'NGON'); o = bpy.context.object; o.location = at; o.name = name; o.data.materials.append(m); bpy.ops.object.shade_auto_smooth()
    if thick: s = o.modifiers.new('s', 'SOLIDIFY'); s.thickness = thick
    return o
def rod(a, b, r, m): a, b = Vector(a), Vector(b); o = cone('rod', (a + b) / 2, r, r, (b - a).length, m, v=20); o.rotation_euler = (b - a).to_track_quat('Z', 'Y').to_euler(); return o
def model(i, at, turn=0., size=None, tilt=(0, 0), keep=None):
    """Stand a model with the middle of its underside at `at`. size = wanted height."""
    p = f'{A}/models/{i}/{i}.gltf'
    if not os.path.exists(p): print('missing', i); return
    before = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=p); new = [o for o in bpy.data.objects if o not in before]
    if keep is not None:
        ms = sorted([o for o in new if o.type == 'MESH'], key=lambda o: o.name)
        for k, o in enumerate(ms):
            if k not in keep: bpy.data.objects.remove(o); new.remove(o)
    e = link(bpy.data.objects.new(i, None))
    for o in new:
        if o.parent is None: o.parent = e
    bpy.context.view_layer.update(); P = [o.matrix_world @ Vector(c) for o in new if o.type == 'MESH' for c in o.bound_box]
    lo = Vector([min(q[k] for q in P) for k in range(3)]); hi = Vector([max(q[k] for q in P) for k in range(3)]); s = size / (hi.z - lo.z) if size else 1
    e.scale = (s,) * 3; e.rotation_euler = (*tilt, turn); c = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z)) * s; c.rotate(e.rotation_euler); e.location = Vector(at) - c; return e
LIGHTS = []
def area(at, to, size, power, col, sizey=None, name='area', camera=False):
    l = bpy.data.lights.new(name, 'AREA'); l.energy = power; l.color = col; l.size = size
    if sizey: l.shape = 'RECTANGLE'; l.size_y = sizey
    o = link(bpy.data.objects.new(name, l)); o.location = at; o.rotation_euler = (Vector(to) - Vector(at)).to_track_quat('-Z', 'Y').to_euler(); o.visible_camera = camera; LIGHTS.append(dict(kind='area', pos=list(at), to=list(to), size=[size, sizey or size], watts=power, color=list(col), name=name)); return o
def point(at, power, col, r=.03, name='point'):
    l = bpy.data.lights.new(name, 'POINT'); l.energy = power; l.color = col; l.shadow_soft_size = r; o = link(bpy.data.objects.new(name, l)); o.location = at; o.visible_camera = False; LIGHTS.append(dict(kind='point', pos=list(at), radius=r, watts=power, color=list(col), name=name)); return o
def sun(direction, power, col, angle=.009):
    l = bpy.data.lights.new('sun', 'SUN'); l.energy = power; l.color = col; l.angle = angle; o = link(bpy.data.objects.new('sun', l)); o.rotation_euler = Vector(direction).to_track_quat('-Z', 'Y').to_euler(); LIGHTS.append(dict(kind='sun', dir=list(direction), strength=power, color=list(col), name='sun')); return o
def mug(at, col=(.6, .55, .48), turn=.3, tea=True, coat=.4):
    g = mat('glaze', col, .3, coat=coat); x, y, z = at; cone('mug', (x, y, z + .048), .037, .040, .092, g, True, .0035); cone('mugbase', (x, y, z + .004), .037, .037, .006, g)
    if tea: cone('tea', (x, y, z + .074), .0365, .037, .001, mat('tea', (.06, .022, .008), .04))
    bpy.ops.mesh.primitive_torus_add(major_radius=.024, minor_radius=.0055, major_segments=48, minor_segments=16); o = bpy.context.object; o.location = (x + .047 * math.cos(turn), y + .047 * math.sin(turn), z + .048); o.rotation_euler = (math.pi / 2, 0, turn); o.data.materials.append(g); bpy.ops.object.shade_smooth()
def paper(at, turn=0, w=.21, h=.297, col=(.82, .81, .78)): o = box('paper', (at[0] - w / 2, at[1] - h / 2, .0002), (at[0] + w / 2, at[1] + h / 2, .0009), mat('paper', col, .75)); o.rotation_euler = (0, 0, turn); return o
def book(at, turn=0, s=(.15, .22, .024), col=(.2, .3, .4), z=0): o = box('book', (at[0] - s[0] / 2, at[1] - s[1] / 2, z), (at[0] + s[0] / 2, at[1] + s[1] / 2, z + s[2]), mat('book', col, .5), .0015); o.rotation_euler = (0, 0, turn); p = box('pages', (at[0] - s[0] / 2 + .003, at[1] - s[1] / 2 - .0006, z + .003), (at[0] + s[0] / 2 + .0006, at[1] + s[1] / 2 + .0006, z + s[2] - .003), mat('pages', (.75, .7, .6), .8)); p.rotation_euler = (0, 0, turn)
def monitor(at, turn=0, w=.6, h=.34, glow=(.25, .45, 1), power=2.2):
    x, y = at; bl = mat('plastic', (.02, .02, .022), .4); e = link(bpy.data.objects.new('mon', None)); before = set(bpy.data.objects)
    box('mbody', (-w / 2, -.012, .1), (w / 2, .02, .1 + h), bl, .004); box('mfoot', (-.12, -.06, 0), (.12, .1, .008), bl, .003); box('mneck', (-.03, .02, .004), (.03, .035, .28), bl, .003)
    box('mscreen', (-w / 2 + .008, -.0135, .108), (w / 2 - .008, -.0125, .092 + h), mat('screen', glow, .25, emit=power))
    for o in bpy.data.objects:
        if o not in before: o.parent = e
    e.location = (x, y, 0); e.rotation_euler = (0, 0, turn); n = Euler((0, 0, turn)).to_matrix() @ Vector((0, -1, 0)); area(Vector((x, y, .28)) + n * .03, Vector((x, y, .28)) + n, w, power * 1.6, glow, h, 'monitor')
def keyboard(at, turn=0, col=(.03, .03, .033)):
    e = link(bpy.data.objects.new('kb', None)); before = set(bpy.data.objects); m = mat('kbase', col, .45); k = mat('keys', [c * 1.8 + .01 for c in col], .55); box('kbase', (-.21, -.065, 0), (.21, .065, .012), m, .004)
    me = []; r = random.Random(1)
    for j in range(5):
        x = -.2
        while x < .195:
            w = .0155 if j or r.random() < .9 else .03
            if j == 0 and -.09 < x < 0: w = .095
            box('key', (x, -.055 + j * .0225, .012), (min(x + w, .2), -.055 + j * .0225 + .018, .0165), k, .0015); x += w + .0035
    for o in bpy.data.objects:
        if o not in before: o.parent = e
    e.location = (*at, 0); e.rotation_euler = (0, 0, turn); return e
def shell(x0, x1, y0, y1, z1, wall, floor, ceil, window=None, back=None):
    """Closed room; window = (side 'x0'|'x1'|'y1'|'y0', centre along the wall, sill z, width, height). Returns the wall planes."""
    f = FLOOR; T = .12; box('floor', (x0, y0, f - .05), (x1, y1, f), floor); box('ceiling', (x0, y0, z1), (x1, y1, z1 + .05), ceil)
    sides = dict(x0=((x0 - T, y0, f), (x0, y1, z1), 1), x1=((x1, y0, f), (x1 + T, y1, z1), 1), y0=((x0, y0 - T, f), (x1, y0, z1), 0), y1=((x0, y1, f), (x1, y1 + T, z1), 0))
    white = mat('trim', (.7, .69, .66), .45); planes = [dict(point=[x0, 0, 0], normal=[1, 0, 0]), dict(point=[x1, 0, 0], normal=[-1, 0, 0]), dict(point=[0, y0, 0], normal=[0, 1, 0]), dict(point=[0, y1, 0], normal=[0, -1, 0])]
    for k, (lo, hi, ax) in sides.items():
        m = back if back and k == 'y1' else wall
        if window and window[0] == k:
            c, sill, w, h = window[1:]; a, b = c - w / 2, c + w / 2
            def part(u0, u1, v0, v1, mm, nm='wall', grow=0): l, g = list(lo), list(hi); l[ax], g[ax], l[2], g[2] = u0, u1, v0, v1; l[1 - ax] -= grow; g[1 - ax] += grow; box(nm, l, g, mm)
            part(lo[ax], a, f, z1, m); part(b, hi[ax], f, z1, m); part(a, b, f, sill, m); part(a, b, sill + h, z1, m)
            for u in (a, c - .02, b - .04): part(u, u + .04, sill, sill + h, white, 'frame', -.03)
            part(a, b, sill, sill + .04, white, 'frame', -.03); part(a, b, sill + h - .04, sill + h, white, 'frame', -.03); part(a - .05, b + .05, sill - .03, sill, white, 'sill', .03)
        else: box('wall', lo, hi, m)
        if k != 'y1': l, g = list(lo), list(hi); g[2] = f + .09; l[1 - ax] -= .012; g[1 - ax] += .012; box('skirt', l, g, white)
    return planes
def outside(side, x, c, sill, w, h, col, strength, power, target, green=.3):
    """Bright card beyond the window plus the light it sends in."""
    m = bpy.data.materials.new('sky'); m.use_nodes = True; N, L = m.node_tree.nodes, m.node_tree.links; N.clear(); o = N.new('ShaderNodeOutputMaterial'); e = N.new('ShaderNodeEmission'); L.new(e.outputs[0], o.inputs[0]); g = N.new('ShaderNodeNewGeometry'); s = N.new('ShaderNodeSeparateXYZ'); L.new(g.outputs['Position'], s.inputs[0]); n = N.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 3; L.new(g.outputs['Position'], n.inputs[0]); a = N.new('ShaderNodeMath'); a.operation = 'ADD'; L.new(s.outputs[2], a.inputs[0]); L.new(n.outputs[0], a.inputs[1])
    r = N.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].position = .0; r.color_ramp.elements[0].color = (.12 * green * 2, .2 * green * 2, .07 * green * 2, 1); r.color_ramp.elements[1].position = .62; r.color_ramp.elements[1].color = (*col, 1)
    q = N.new('ShaderNodeMapRange'); q.inputs['From Min'].default_value = .2; q.inputs['From Max'].default_value = 2.4; L.new(a.outputs[0], q.inputs[0]); L.new(q.outputs[0], r.inputs[0]); L.new(r.outputs[0], e.inputs[0]); e.inputs[1].default_value = strength
    d = .9 if x > 0 else -.9
    lo, hi = ((x + d, c - 3, -2), (x + d * 1.01, c + 3, 4)) if side[0] == 'x' else ((c - 3, x + d, -2), (c + 3, x + d * 1.01, 4)); lo, hi = [min(a, b) for a, b in zip(lo, hi)], [max(a, b) for a, b in zip(lo, hi)]; card = box('sky', lo, hi, m); card.visible_shadow = False; card.visible_diffuse = False
    p = (x + d * .06, c, sill + h / 2) if side[0] == 'x' else (c, x + d * .06, sill + h / 2); q = [p[0] - d, p[1], p[2] - .25] if side[0] == 'x' else [p[0], p[1] - d, p[2] - .25]; area(p, q, w * .95, power, col, h * .95, 'window')
def desk(w, d, m, t=.03, legs=None, bevel=.004):
    box('desk', (-w / 2, -d / 2, -t), (w / 2, d / 2, 0), m, bevel); l = legs or mat('leg', (.03, .03, .03), .4)
    for sx in (-1, 1):
        for sy in (-1, 1): x, y = sx * (w / 2 - .06), sy * (d / 2 - .06); box('leg', (x - .02, y - .02, FLOOR), (x + .02, y + .02, -t), l, .003)

def daylight(v):
    oak = mat('oak', tex='oak_veneer_01', size=1.1, rough=.42, rot=0, roughmul=.9, val=1.05); w, d = 1.5, .75; desk(w, d, oak)
    P = shell(-1.9, 2.3, -2.7, .47, 1.75, mat('wall', tex='white_plaster_02', size=2, rough=.9, tint=(.98, .95, .9), val=1.9, bump=.25), mat('floor', tex='wood_floor', size=2, rough=.45), mat('ceil', (.8, .8, .78), .9), ('x0', -.6, .1, 1.5, 1.35))
    outside('x0', -1.9, -.6, .1, 1.5, 1.35, (.72, .86, 1), 3.4, 120, None); sun((.75, .42, -.55), 3.2, (1, .87, .7))
    model('Shelf_01', (1.55, -2.52, FLOOR), math.pi, 1.95); model('sofa_02', (-.15, -2.2, FLOOR), math.pi, .72); model('potted_plant_01', (-1.45, -2.25, FLOOR), .4, 1.3); model('hanging_picture_frame_01', (-.1, -2.69, .35), math.pi, .75); model('hanging_picture_frame_02', (.72, -2.69, .5), math.pi, .4)
    model('book_encyclopedia_set_01', (1.52, -2.5, -.05), math.pi, .2)
    model('fancy_picture_frame_01', (.95, .45, .5), 0, .42); model('potted_plant_04', (.55, .24, 0), .3, .24); model('desk_lamp_arm_01', (-.6, .16, 0), 2.2, .55); model('stationery_supplies', (.36, .27, 0), .2, .16); model('binder_notebook', (-.44, -.08, 0), .25); mug((.33, .04, 0), (.75, .74, .7), -.6); book((.62, -.04), .2, col=(.62, .2, .12)); book((.625, -.045), .33, (.13, .2, .018), (.1, .22, .3), .024); model('round_spectacles', (-.2, .18, 0), .6)
    return dict(desk=(w, d), walls=P, exposure=1.05, look=(0, 0))
def evening(v):
    wd = mat('varnish', tex='dark_wood', size=1.2, rough=.32, coat=.7, coatrough=.1, tint=(1.05, .9, .74), val=1.5, sat=.72); w, d = 1.6, .85; desk(w, d, wd, .04, wd)
    P = shell(-2.1, 2.0, -2.6, .75, 1.75, mat('wall', tex='painted_plaster_wall', size=2, rough=.9, tint=(.75, .6, .48)), mat('floor', tex='herringbone_parquet', size=1.6, rough=.4, tint=(.7, .55, .45)), mat('ceil', (.6, .57, .52), .9), back=mat('brick', tex='brick_wall_001', size=1.6, rough=.9, tint=(.9, .8, .72), val=1.6))
    # shaded lamp on the desk
    lx, ly = -.56, .2; brass = mat('brass', (.6, .42, .18), .3, metal=1); cone('foot', (lx, ly, .01), .075, .07, .02, brass); rod((lx, ly, 0), (lx, ly, .3), .006, brass); cone('shade', (lx, ly, .37), .13, .085, .17, mat('shade', (1, .74, .46), .8, emit=1.3), True, .002); point((lx, ly, .36), 8, (1, .76, .5), .03, 'lamp')
    model('wooden_bookshelf_worn', (-1.2, -2.35, FLOOR), math.pi, 1.9); model('mid_century_lounge_chair', (.9, -1.9, FLOOR), 2.6, 1.1); model('Television_01', (.35, -2.35, FLOOR + .55), math.pi, .42); model('side_table_01', (.35, -2.33, FLOOR), 0, .55); model('fancy_picture_frame_02', (.35, -2.59, .55), math.pi, .6)
    point((1.45, -2.2, .55), 14, (1, .72, .46), .08, 'floor lamp'); cone('fshade', (1.45, -2.2, .55), .17, .12, .24, mat('fshade', (1, .72, .44), .8, emit=2), True, .003); rod((1.45, -2.2, FLOOR), (1.45, -2.2, .5), .012, brass)
    model('vintage_radio_transceiver', (.55, .24, 0), -.25, .2); model('wooden_candlestick', (.25, .3, 0), 0, .2); model('book_encyclopedia_set_01', (-.05, .36, 0), .02, .2); mug((-.3, -.06, 0), (.12, .2, .22), 2.4); model('binder_notebook', (.42, -.12, 0), -.3); model('hanging_picture_frame_02', (.35, .73, .5), 0, .4); area((1.9, -.6, 1.4), (0, 0, 0), .8, 6, (.62, .74, 1), name='night window')
    return dict(desk=(w, d), walls=P, exposure=1.5, look=(0, 0))
def office(v):
    top = mat('laminate', (.68, .67, .64), .38); w, d = 1.6, .8; desk(w, d, top, .025, mat('steel', (.5, .5, .52), .35, metal=1))
    P = shell(-2.6, 2.4, -3.2, .6, 1.85, mat('wall', tex='beige_wall_001', size=2.2, rough=.9, sat=.5, val=1.2), mat('floor', tex='concrete_wall_003', size=2.4, rough=.6, val=.7), mat('ceil', (.82, .82, .8), .9))
    for x, y in ((-1.1, -.7), (1.0, -.7), (-1.1, -2.2), (1.0, -2.2)): box('panel', (x - .3, y - .3, 1.835), (x + .3, y + .3, 1.849), mat('panel', (.95, 1, .97), .5, emit=9)); area((x, y, 1.82), (x, y, 0), .6, 17, (.94, 1, .96), name='panel')
    model('drawer_cabinet', (-1.5, -2.93, FLOOR), math.pi, 1.6); model('steel_frame_shelves_01', (.5, -2.85, FLOOR), math.pi / 2 * 0, 1.9); model('potted_plant_02', (1.75, -2.6, FLOOR), .3, 1.1); model('wall_clock', (-.35, -3.18, .85), math.pi, .32); model('dining_chair_02', (-.6, -1.9, FLOOR), .7)
    monitor((.42, .24), -.35, glow=(.7, .8, 1), power=.55); keyboard((.12, -.02), -.05); model('office_notepads', (-.5, .1, 0), .1, keep=(0,)); mug((-.3, .2, 0), (.08, .1, .16), 1.2); model('stationery_supplies', (-.62, .3, 0), .5, .16); paper((-.42, -.15), .12); paper((-.38, -.12), -.06, col=(.8, .8, .72)); model('vintage_stapler', (-.2, .02, 0), .8); model('plastic_thermos', (-.75, .22, 0), .4, .24)
    return dict(desk=(w, d), walls=P, exposure=.62, look=(0, 0))
def red(v):
    wd = mat('varnish', tex='dark_wood', size=1.1, rough=.28, coat=.8, coatrough=.12, tint=(1.05, .86, .7), val=1.3, sat=.7); w, d = 1.7, .9; desk(w, d, wd, .04, wd)
    P = shell(-2.4, 2.2, -2.6, 2.2, 1.7, mat('wall', tex='plastered_wall', size=2, rough=.92, tint=(.72, .66, .66)), mat('floor', tex='dark_wood', size=1.6, rough=.4), mat('ceil', (.5, .48, .48), .9))
    lx, ly = -.95, 1.45; cone('shade', (lx, ly, .30), .2, .145, .26, mat('shade', (1, .10, .08), .8, emit=2.2), True, .003); point((lx, ly, .30), 8, (1, .3, .2), .05, 'red lamp'); dk = mat('dark', (.03, .02, .015), .45)
    for k in range(3): a = k * 2.094 + .5; rod((lx, ly, .16), (lx + .3 * math.cos(a), ly + .3 * math.sin(a), FLOOR), .011, dk)
    box('strip', (2.17, 1.6, FLOOR), (2.19, 1.63, 1.6), mat('strip', (1, .03, .07), .5, emit=26)); area((2.1, 1.6, .5), (0, .6, 0), .03, 3, (1, .08, .12), 2, 'red strip')
    area((-.7, -1.2, 1.6), (0, 0, 0), .7, 13, (1, .82, .66), name='dim ceiling'); area((1.2, -2.2, 1.2), (.3, 0, 0), 1, 6, (.8, .86, 1), name='far room')
    model('wooden_bookshelf_worn', (.95, 1.95, FLOOR), 0, 1.8); model('modern_wooden_cabinet', (-.4, 1.95, FLOOR), 0, .6); model('book_encyclopedia_set_01', (-.35, 1.92, FLOOR + .6), .1, .22); model('ceramic_vase_02', (.1, 1.92, FLOOR + .6), 0, .28); model('hanging_picture_frame_01', (-.1, 2.19, .25), 0, .62)
    model('Sofa_01', (.2, -2.2, FLOOR), math.pi, .8); model('scandinavian_masonry_heater', (-1.6, -2.0, FLOOR), 2.6, 2.1); model('potted_plant_01', (1.6, -2.1, FLOOR), .4, 1.25); model('fancy_picture_frame_01', (.4, -2.58, .5), math.pi, .5)
    mug((-.36, .02, 0), (.55, .5, .44), 2.7); model('binder_notebook', (.55, .05, 0), -.35); model('round_spectacles', (.36, -.1, 0), .5); model('ceramic_vase_01', (.48, .32, 0), 0, .24); model('wooden_bowl_01', (-.62, .22, 0), 0)
    return dict(desk=(w, d), walls=P, exposure=1.35, look=(0, 0))
def kitchen(v):
    wd = mat('table', tex='wood_table_worn', size=1.3, rough=.5, val=1.1); w, d = 1.5, .85; desk(w, d, wd, .035, mat('white leg', (.75, .74, .7), .5))
    P = shell(-2.2, 1.9, -2.5, 1.5, 1.8, mat('wall', tex='painted_plaster_wall', size=2, rough=.9, tint=(.85, .93, .84), val=1.6, bump=.3), mat('floor', tex='laminate_floor_02', size=2, rough=.4), mat('ceil', (.8, .79, .76), .9), ('y1', .5, .12, 1.3, 1.1))
    outside('y1', 1.5, .5, .12, 1.3, 1.1, (1, .93, .82), 2.6, 42, None); model('modern_ceiling_lamp_01', (0, .1, .75), 0, 1.0); point((0, .1, .85), 20, (1, .78, .52), .06, 'pendant'); area((-1.2, -1.3, 1.7), (-.5, -.8, 0), .5, 12, (1, .85, .66), name='ceiling')
    model('modern_wooden_cabinet', (-1.0, 1.22, FLOOR), 0, .8); model('jug_01', (-1.1, 1.2, FLOOR + .8), .5, .2); model('brass_vase_01', (-.6, 1.25, FLOOR + .8), 0, .4); model('wall_clock', (-1.1, 1.48, .75), 0, .32)
    model('wooden_display_shelves_01', (.95, -2.25, FLOOR), math.pi / 2, 1.55); model('WoodenChair_01', (-1.5, -2.0, FLOOR), 2.5, 1.0); model('SchoolChair_01', (.1, -2.0, FLOOR), 2.8); model('hanging_picture_frame_02', (-.4, -2.48, .5), math.pi, .42); model('pachira_aquatica_01', (-.9, -2.2, FLOOR), 1.2, 1.2, keep=(0, 1))
    model('wooden_bowl_01', (.42, .16, 0), 0); model('food_apple_01', (.40, .18, .02), .4); model('food_apple_01', (.47, .12, .025), 2.); model('food_lime_01', (.43, .10, .03), 1.); model('tea_set_01', (-.42, .18, 0), .3, .14); model('ceramic_vase_03', (.1, .33, 0), 0, .3); mug((.2, -.05, 0), (.7, .3, .2), -.4); paper((-.45, -.18), .3, .15, .21)
    return dict(desk=(w, d), walls=P, exposure=.85, look=(0, 0))
def night(v):
    wd = mat('ply', tex='plywood', size=1.2, rough=.4, val=.85, coat=.25); w, d = 1.5, .75; desk(w, d, wd, .03)
    P = shell(-1.7, 1.9, -2.6, .48, 1.7, mat('wall', tex='plastered_wall', size=2, rough=.9, tint=(.42, .5, .58)), mat('floor', tex='wood_floor_deck', size=1.6, rough=.5, val=.7), mat('ceil', (.55, .55, .56), .9))
    monitor((-.36, .22), .38, glow=(.3, .5, 1), power=.9); lx, ly = .55, .2; dk = mat('metal', (.05, .05, .055), .35, metal=.6); cone('foot', (lx, ly, .01), .08, .075, .02, dk); rod((lx, ly, 0), (lx + .06, ly + .03, .28), .006, dk); rod((lx + .06, ly + .03, .28), (lx - .12, ly - .08, .42), .006, dk); o = cone('head', (lx - .14, ly - .092, .405), .06, .028, .09, dk, True, .002); o.rotation_euler = (0, .35, .5); l = bpy.data.lights.new('spot', 'SPOT'); l.energy = 8; l.color = (1, .8, .56); l.spot_size = 1.9; l.spot_blend = .6; l.shadow_soft_size = .03; s = link(bpy.data.objects.new('spot', l)); s.location = (lx - .145, ly - .096, .385); s.rotation_euler = (Vector((lx - .24, ly - .2, 0)) - s.location).to_track_quat('-Z', 'Y').to_euler(); LIGHTS.append(dict(kind='spot', pos=list(s.location), to=[lx - .24, ly - .2, 0], watts=8, color=[1, .8, .56], angle=1.9, radius=.03, name='desk lamp'))
    keyboard((-.1, -.08), .08, (.05, .05, .055)); model('gamepad', (.36, .02, 0), .6, .03); mug((.12, .14, 0), (.65, .62, .2), .9); model('rubber_duck_toy', (.18, .28, 0), 3.6, .1); model('portable_cassette_player', (.62, -.08, 0), .4, .1, tilt=(1.45, 0)); paper((.3, -.2), -.2)
    model('steel_frame_shelves_01', (-.7, -2.3, FLOOR), 0, 1.9); model('ArmChair_01', (.7, -2.0, FLOOR), 2.7, 1.05); model('boombox', (1.5, -2.35, FLOOR + .5), 2.8, .35); model('side_table_01', (1.5, -2.33, FLOOR), 0, .5); model('fancy_picture_frame_01', (.5, -2.58, .45), math.pi, .45); point((1.35, -1.9, .9), 8, (1, .55, .75), .1, 'pink lamp'); area((-1.5, -1.4, 1.5), (0, -1.0, 0), .6, 3.5, (.6, .7, 1), name='hall')
    return dict(desk=(w, d), walls=P, exposure=1.5, look=(0, 0))
ROOMS = dict(daylight=daylight, evening=evening, office=office, red=red, kitchen=kitchen, night=night)
def build(name, v=0):
    """Builds the room, or brings it back from out/truth/cache when this file has not changed since."""
    import json
    d = ROOT + '/out/truth/cache'; b, j = f'{d}/{name}.blend', f'{d}/{name}.json'; S = bpy.context.scene
    if os.path.exists(j) and os.path.getmtime(j) > os.path.getmtime(os.path.abspath(__file__)):
        with bpy.data.libraries.load(b, link=False) as (a, t): t.objects = list(a.objects)
        for o in t.objects: S.collection.objects.link(o)
        return json.load(open(j))
    LIGHTS.clear(); i = ROOMS[name](v); i['lights'] = list(LIGHTS); i['name'] = name; os.makedirs(d, exist_ok=True); bpy.context.view_layer.update()
    bpy.data.libraries.write(b, set(S.objects), path_remap='ABSOLUTE', fake_user=False); json.dump(i, open(j + '.p', 'w')); os.replace(j + '.p', j); return i
