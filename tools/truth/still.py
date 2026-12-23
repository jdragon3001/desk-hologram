"""Sets B (rooms) and C (light). blender -b --factory-startup -P tools/truth/still.py -- room <room> [spp] | light <room> [spp]   finish.py publishes."""
import sys, os, json, math; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, numpy as np, common as C, rooms as R, motion as M
W, H = 1280, 720; DISP = dict(note='display = sRGB(shoulder(linear * exposure)); shoulder(x) = x below .7, else .7 + .3 (1 - exp(-(x - .7) / .3))')
VIEWS = {   # three webcam places per room: name -> camera position, target, vertical fov, roll
    'daylight': dict(desk=((.08, -.52, .44), (0, .1, .0), 58, .8), laptop=((-.02, .16, .25), (0, -1.2, .16), 55, 0), side=((-.95, -.35, .60), (.15, .12, .02), 62, -1)),
    'evening': dict(desk=((-.05, -.58, .40), (0, .1, .03), 62, 0), laptop=((0, .2, .27), (.05, -1.2, .18), 60, 1.2), side=((.9, -.5, .55), (-.15, .15, .03), 57, 0)),
    'office': dict(desk=((0, -.55, .52), (0, .08, -.02), 66, 0), laptop=((.05, .12, .22), (-.1, -1.3, .22), 65, 0), side=((-1.0, -.55, .7), (.1, .1, 0), 60, 1)),
    'red': dict(desk=((0, -.62, .42), (0, .3, .04), 60, -.6), laptop=((0, .22, .30), (0, -1.2, .05), 70, 0), side=((1.0, -.35, .5), (-.2, .3, .05), 64, 0)),
    'kitchen': dict(desk=((.05, -.6, .5), (0, .12, .0), 57, 0), laptop=((-.05, .2, .28), (0, -1.2, .1), 72, -1.5), side=((-.9, -.6, .62), (.1, .15, 0), 68, 0)),
    'night': dict(desk=((.04, -.55, .46), (.02, .1, 0), 64, 0), laptop=((.05, .1, .24), (0, -1.2, .2), 58, 0), side=((.85, -.55, .52), (-.1, .1, .03), 75, .5))}
LIGHT = {   # person whose hand comes in, hand place around the ball in the person's frame (right, up, forward), light power
    'evening': (dict(sex='male', skin='young_caucasian_male', clothes='male_casualsuit01', hair='short02'), 'R', (.17, -.01, -.04), 1.),
    'red': (dict(sex='female', skin='young_african_female', clothes='female_elegantsuit01', hair='braid01', hand=-.3), 'R', (.165, .0, -.05), 1.),
    'office': (dict(sex='male', skin='young_asian_male', clothes='male_casualsuit06', hair='short01'), 'L', (.17, -.02, -.02), 2.2),
    'kitchen': (dict(sex='female', skin='young_caucasian_female', clothes='female_casualsuit01', hair='ponytail01', hand=-.2, hsv=(.95, .6, 1.1)), 'R', (.17, -.02, -.05), 1.6),
    'night': (dict(sex='male', skin='middleage_african_male', clothes='male_casualsuit03', hair='short04', hand=.3), 'L', (.165, .01, -.05), 1.)}
def lights_off():
    for o in bpy.data.objects:
        if o.type == 'LIGHT': o.hide_render = True
    for m in bpy.data.materials:
        if m.name.startswith('truthball') or not m.use_nodes: continue
        for n in m.node_tree.nodes:
            if n.type == 'BSDF_PRINCIPLED': [m.node_tree.links.remove(l) for l in list(n.inputs['Emission Strength'].links)]; n.inputs['Emission Strength'].default_value = 0
            if n.type == 'EMISSION': n.inputs['Strength'].default_value = 0
    bpy.context.scene.world.node_tree.nodes['Background'].inputs[1].default_value = 0
def meta(info, cam, **k): F = C.Frame(cam); pos, q = F.cam(cam.matrix_world); return F, dict(room=C.room_truth(info, F), camera=dict(**C.intrinsics(cam, W, H), pos=pos, quat=q, pitch=round(math.degrees(math.asin((np.array(cam.matrix_world)[:3, :3] @ [0, 0, -1])[2])), 4)), exposure=info['exposure'], display=DISP, **k)
if __name__ == '__main__':
    a = sys.argv[sys.argv.index('--') + 1:]; mode, name = a[:2]; spp = int(a[2]) if len(a) > 2 else 128; S = C.start(W, H, spp); info = R.build(name)
    if mode == 'room':
        for v, (p, l, fov, roll) in VIEWS[name].items():
            D = f'{C.ROOT}/out/truth/rooms/{name}-{v}'; os.makedirs(D, exist_ok=True); cam = C.camera(p, l, fov, roll=math.radians(roll)); bpy.context.view_layer.update(); F, J = meta(info, cam, set='rooms', view=v)
            C.beauty(spp); C.render(D + '/b.exr'); mb = S.cycles.max_bounces; C.truth_pass(W, H, True); C.render(D + '/t.exr'); S.cycles.max_bounces = 8; json.dump(J, open(D + '/truth.json', 'w'))
    else:
        from human import Human
        who, q, at = LIGHT[name][:3]; ctr = np.array([0, -.02, .16]); cam = C.camera((.0, -.46, .47), (0, .03, .055), 60); bpy.context.view_layer.update()
        bpy.ops.mesh.primitive_uv_sphere_add(radius=.1, segments=96, ring_count=48, location=ctr.tolist()); ball = bpy.context.object; ball.name = 'truthball'; bpy.ops.object.shade_smooth(); m = bpy.data.materials.new('truthball'); m.use_nodes = True; N = m.node_tree.nodes; N.clear(); o = N.new('ShaderNodeOutputMaterial'); e = N.new('ShaderNodeEmission'); e.inputs[1].default_value = 1; m.node_tree.links.new(e.outputs[0], o.inputs[0]); ball.data.materials.append(m); m.cycles.emission_sampling = 'FRONT'
        ball.visible_camera = False; ball.visible_shadow = False; ball.hide_render = True
        h = Human('p', **who); Y = C.seat(h, (0, -.60, .37)); s = 1 if q == 'R' else -1; d = lambda x: Y @ np.array([-x[0], -x[2], x[1]]); f, n = d((-.25 * s, .1, .9)), d((-.8 * s, -.35, .1))
        T = h.frame({q: dict(anchor='palm', at=ctr + d((at[0] * s, at[1], at[2])), f=f, n=n, sh=h.shape(q, 'relaxed'))}, look=ctr); h.key(1); S.frame_set(1)
        F, J = meta(info, cam, set='light', ball=dict(radius=.1, home=[])); J['ball']['home'] = C.rnd(F.p(ctr)); J['hand'] = dict(side=dict(R='right', L='left')[q], joints=C.rnd(F.p(T[q]['joints']))); D = f'{C.ROOT}/out/truth/light/{name}'; os.makedirs(D, exist_ok=True)
        def person(on): [setattr(o, 'hide_render', not on) for o in h.meshes]
        for w in ('empty', 'hand'): person(w == 'hand'); C.beauty(spp); C.render(f'{D}/{w}-room.exr'); C.truth_pass(W, H, True); C.render(f'{D}/{w}-t.exr'); S.cycles.max_bounces = 8
        lights_off(); ball.hide_render = False
        for w in ('empty', 'hand'): person(w == 'hand'); C.beauty(spp * 2); S.cycles.max_bounces = 8; C.render(f'{D}/{w}-ball.exr')
        json.dump(J, open(D + '/truth.json', 'w'))
