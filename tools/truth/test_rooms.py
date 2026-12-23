import sys, os; sys.path.insert(0, os.path.dirname(__file__))
import bpy, math, common as C, rooms as R
a = sys.argv[sys.argv.index('--') + 1:]
for n in (a[0].split(',') if a else R.ROOMS):
    S = C.start(640, 360, 24); i = R.build(n); S.view_settings.view_transform = 'Standard'; S.view_settings.exposure = math.log2(i['exposure']); s = S.render.image_settings; s.file_format = 'PNG'; s.color_depth = '8'
    for k, (p, l) in enumerate((((.05, -.52, .42), (0, .12, .02)), ((0, .12, .24), (0, -1.2, .30)))):
        c = C.camera(p, l, 60); S.render.filepath = f'/tmp/dh/room_{n}_{k}.png'; bpy.ops.render.render(write_still=True)
