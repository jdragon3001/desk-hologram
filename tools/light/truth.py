"""True light of a glowing ball in the stage room, for check C6. Uses the scene of tools/ui/stage.py (same camera as ?room=fake).
  heavy --kind gpu --mem 10 -- blender -b --factory-startup -P tools/light/truth.py
Writes media/truth/light/<scene>-{off,on}.exr (linear), -off.png (what a camera would save), depth.bin (640x360 f4, metres), <scene>.json. The ball lights the room but the camera never sees it."""
import bpy, os, json, math, numpy as np
R = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..')); src = open(R + '/tools/ui/stage.py').read().split("os.makedirs(OUT")[0].replace("os.path.dirname(__file__)", "'%s/tools/ui'" % R); DST = R + '/media/truth/light'; os.makedirs(DST, exist_ok=True)
D = -.35
SC = { # ball x, y(away), height over desk, colour, radiance; change to the stage
 'varnish': dict(at=(0, .75, .16), col=(1, .35, .56), k=3.0), 'mug': dict(at=(-.10, .66, .15), col=(1, .72, .4), k=3.0),
 'matte': dict(at=(.05, .72, .16), col=(.35, .6, 1), k=5.0, day=5, sub=("rough=.3, coat=.55, tint=(.95, .62, .42)", "rough=.6, coat=0., tint=(2.2, 1.9, 1.6)")) }
for n, s in SC.items():
    if os.path.exists(f'{DST}/{n}.json'): continue
    code = src.replace(*s['sub']) if 'sub' in s else src; g = {'__name__': 'x', '__file__': R + '/tools/ui/stage.py'}; exec(compile(code, 'stage', 'exec'), g); S = bpy.context.scene
    for o in S.objects:
        if o.type == 'LIGHT' and 'day' in s: o.data.energy *= s['day']; o.data.color = (1, .95, .9)
    x, y, h = s['at']; bpy.ops.mesh.primitive_uv_sphere_add(radius=.1, segments=64, ring_count=32, location=(x, y, D + h)); b = bpy.context.object; b.visible_camera = False; b.data.materials.append(g['mat']('ball', s['col'], emit=s['k'])); b.data.materials[0].node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0, 0, 0, 1)
    S.render.resolution_x = 1280; S.render.resolution_y = 720; S.cycles.samples = 256; S.cycles.use_denoising = True; S.render.image_settings.file_format = 'OPEN_EXR'; S.render.image_settings.color_depth = '16'; S.camera.data.dof.use_dof = False
    for k in ('off', 'on'):
        b.hide_render = k == 'off'; S.render.filepath = f'{DST}/{n}-{k}.exr'; bpy.ops.render.render(write_still=True)
    # power 1 of the app = LOOK.power W/sr of luminous intensity; the ball's intensity is radiance * pi * r^2
    json.dump({'pos': [x, D + h, -y], 'radius': .1, 'color': s['col'], 'intensity': s['k'] * math.pi * .01, 'fov': 45, 'pitch': -12, 'desk': D}, open(f'{DST}/{n}.json', 'w'))
print('done')
