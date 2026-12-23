"""C7, see checks/c7.sh.   c7.py [--fresh] [--report]
Solves whatever is missing or older than the solver inside ONE heavy ticket, then judges from the files alone. --report: judge only."""
import sys, os, json, glob, subprocess, time
H = os.path.dirname(os.path.abspath(__file__)); R = os.path.abspath(H + '/../..'); sys.path.insert(0, H); import evaluate as ev
out = R + '/out/c7'; code = max(os.path.getmtime(f'{R}/video/{f}.py') for f in ('solve', 'ba', 'tracks', 'learned'))
rooms = [(('blender-' if '/move/' in t else 'raycast-') + t.split('/')[-2], os.path.dirname(t) + '/clip.mp4', t) for t in sorted(glob.glob(R + '/media/truth/move/*/truth.json') + glob.glob(R + '/media/truth/solver/*/truth.json'))]
clips = [(n, f'{R}/media/clips/phone/{n}.mp4') for n in open(H + '/stock.txt').read().split()]
def stale(n): p = f'{out}/{n}/solve.json'; return not os.path.exists(p) or os.path.getmtime(p) < code
T0 = time.time()
if '--work' in sys.argv:
    for n, c, *_ in rooms + clips:
        if time.time() - T0 > 1500: break                # others get their turn; the caller asks again
        if stale(n) and os.path.exists(c): os.makedirs(f'{out}/{n}', exist_ok=True); subprocess.run([sys.executable, R + '/video/solve.py', c, f'{out}/{n}'], stdout=subprocess.DEVNULL, stderr=open(f'{out}/{n}/log.txt', 'w'))
    sys.exit()
left = lambda: sum(stale(x[0]) for x in rooms + clips); before = 1e9
if '--fresh' in sys.argv: [os.remove(f'{out}/{x[0]}/solve.json') for x in rooms + clips if os.path.exists(f'{out}/{x[0]}/solve.json')]; sys.argv.remove('--fresh')
while '--report' not in sys.argv and 0 < left() < before: before = left(); subprocess.run([R + '/../../plans/tools/heavy', '--kind', 'gpu', '--mem', '12', '--project', 'desk-hologram', '--', sys.executable, os.path.abspath(__file__), '--work'])
def quality(n):
    try: return json.load(open(f'{out}/{n}/solve.json'))['quality']
    except Exception: return dict(verdict='missing', reason='')
bad = []
def need(ok, why):
    if not ok: bad.append(why)
need(len(rooms) >= 4, f'only {len(rooms)} rooms with truth, 4 needed')
for n, c, t in rooms:
    q = quality(n); r = ev.evaluate(f'{out}/{n}', t) if q['verdict'] not in ('missing', 'fail') else q; ok = r.get('locked_p95', 99) < 1.5; need(ok, f'room {n}: ' + (f"drift {r['locked_p95']} px" if 'locked_p95' in r else r['verdict'] + ' ' + r.get('reason', ''))); print('ok  ' if ok else 'BAD ', n, json.dumps(r))
good = 0
for n, c in clips:
    q = quality(n); ok = q['verdict'] == 'ok'; good += ok; need(ok or (q['verdict'] == 'fail' and len(q['reason']) > 20), f'clip {n}: {q["verdict"]} without a clear reason'); print('ok  ' if ok else q['verdict'], n, json.dumps({k: v for k, v in q.items() if k != 'steps'}))
need(good >= 6 and len(clips) >= 8, f'{good} of {len(clips)} stock clips solved, 6 of 8 needed'); print(f'{good} of {len(clips)} stock clips solved'); print('C7 PASS' if not bad else 'C7 FAIL:\n  ' + '\n  '.join(bad)); sys.exit(bool(bad))
