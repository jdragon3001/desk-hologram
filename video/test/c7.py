import sys, os, json, glob, subprocess
H = os.path.dirname(os.path.abspath(__file__)); R = os.path.abspath(H + '/../..'); sys.path.insert(0, H); import evaluate as ev
heavy = R + '/../../plans/tools/heavy'; out = R + '/out/c7'; fresh = '--fresh' in sys.argv
def run(clip, job):
    if fresh or not os.path.exists(job + '/solve.json') or os.path.getmtime(job + '/solve.json') < max(os.path.getmtime(f) for f in glob.glob(R + '/video/*.py')): os.makedirs(job, exist_ok=True); subprocess.run([heavy, '--kind', 'gpu', '--mem', '12', '--', R + '/video/.venv/bin/python', R + '/video/solve.py', clip, job], stdout=subprocess.DEVNULL, stderr=open(job + '/log.txt', 'w'))
    try: return json.load(open(job + '/solve.json'))['quality']
    except Exception: return dict(verdict='crash', reason='')
bad = 0; rooms = sorted(glob.glob(R + '/media/truth/D/*/truth.json')) + sorted(glob.glob(R + '/media/truth/solver/*/truth.json'))
print(len(rooms), 'rooms with truth'); bad += len(rooms) < 4
for t in rooms:
    d = os.path.dirname(t); job = out + '/' + '_'.join(d.split('/')[-2:]); q = run(next(iter(glob.glob(d + '/clip.mp4') + glob.glob(d + '/*.mp4'))), job); r = ev.evaluate(job, t) if q['verdict'] != 'crash' else q; ok = r['verdict'] != 'fail' and r.get('locked_p95', 99) < 1.5; bad += not ok; print('ok  ' if ok else 'BAD ', job.split('/')[-1], json.dumps(r))
clips = sorted(glob.glob(R + '/media/clips/phone/*.mp4'))[:8]; good = 0; print(len(clips), 'stock clips')
for c in clips:
    q = run(c, out + '/' + os.path.basename(c)[:-4]); good += q['verdict'] not in ('fail', 'crash'); clear = q['verdict'] not in ('fail', 'crash') or len(q.get('reason', '')) > 20; bad += not clear; print('    ', os.path.basename(c), json.dumps(q))
print(f'{good} of {len(clips)} stock clips solved'); bad += len(clips) < 8 or good < 6; sys.exit(bool(bad))
