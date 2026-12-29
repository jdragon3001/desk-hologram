#!/usr/bin/env python3
# Joins out/film/<name>.mp4 in the order of tools/film.json with short dissolves and a quiet CC0 track → out/film.mp4. "zoom" crops a shot to its middle.
import json, os, subprocess, sys
os.chdir(os.path.dirname(os.path.dirname(os.path.realpath(__file__)))); S = json.load(open('tools/film.json')); D = .35; f = []; ins = []; end = 0
for k, s in enumerate(S):
    v = f"out/film/{s['name']}.mp4"; z = s.get('zoom', 1)
    d = float(subprocess.check_output(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', v])); ins += ['-i', v]
    f.append(f"[{k}:v]crop=trunc(iw/{z}/2)*2:trunc(ih/{z}/2)*2,scale=1920:1080:flags=lanczos,setsar=1,fps=30,settb=1/30[s{k}]")
    if k: f.append(f"[{'s0' if k == 1 else 'x%d' % (k-1)}][s{k}]xfade=transition=fade:duration={D}:offset={end-D:.3f}[x{k}]"); end += d - D
    else: end = d
n = len(S); f.append(f"[x{n-1}]fade=t=in:d=0.5,fade=t=out:st={end-.8:.3f}:d=0.8[v]"); f.append(f"[{n}:a]volume=0.6,afade=t=in:d=1,afade=t=out:st={end-2:.3f}:d=2[a]")
sys.exit(subprocess.call(['ffmpeg', '-v', 'error', '-y', *ins, '-i', 'media/audio/music-calm.flac', '-filter_complex', ';'.join(f), '-map', '[v]', '-map', '[a]', '-t', f'{end:.3f}', '-c:v', 'libx264', '-threads', '3', '-crf', '20', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-movflags', '+faststart', 'out/film.mp4']) or print('out/film.mp4', round(end, 1), 's'))
