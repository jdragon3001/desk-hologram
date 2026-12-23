"""Hand moves around a ball. Written in the person's frame: x to their right, y up, z forward (metres, from the ball's centre); s = +1 right hand, -1 left.
A move returns keys {t, anchor, at, f (fingers point), n (palm faces), shape}. Between keys: smooth reach, then a light low-pass and hand tremor."""
import math
import numpy as np
V = lambda *a: np.array(a, float); nrm = lambda v: v / np.linalg.norm(v)
mj = lambda u: (lambda u: u ** 3 * (10 - 15 * u + 6 * u * u))(min(1, max(0, u)))
TIPR = .0085      # flesh radius of the index tip
def K(t, anchor, at, f, n, shape, linear=False): return dict(t=t, anchor=anchor, at=V(*at), f=nrm(V(*f)), n=nrm(V(*n)), shape=shape, linear=linear)
def poke(r, s, t0, side=(.35, .3, -.9), deep=.03, dwell=.15, away=.13, shape='point'):
    a = nrm(V(side[0] * s, *side[1:])); f = -a + V(0, .12, .35); n = V(-.15 * s, -1, .15); P = lambda t, d: K(t, 'tip', a * (r + TIPR + d), f, n, shape)
    return [P(t0, away), P(t0 + .45, .06), P(t0 + .7, .035), P(t0 + .9, -deep), P(t0 + .9 + dwell, -deep), P(t0 + 1.3 + dwell, .07), P(t0 + 1.7 + dwell, away)]
def sweep(r, s, t0, z, y=0., T=1.1, x=.2, shape='relaxed', f=(-.2, .25, .95), n=(-.1, -1, .2), back=False, anchor='middle'):
    q = -1 if back else 1; f = (f[0] * s, f[1], f[2]); n = (n[0] * s, n[1], n[2])
    return [K(t0, anchor, (s * x * q, y, z), f, n, shape), K(t0 + T, anchor, (-s * x * q, y, z), f, n, shape)]
def pinchhold(r, s, t0, lift=(.05, .07, -.04), hold=1.1, z=-.7):
    f = (-.55 * s, .1, .8); n = (-.45 * s, -.55, .3); g = V(.1 * s, .0, z) * r; P = lambda t, at, sh: K(t, 'pinch', at, f, n, sh); L = g + V(lift[0] * s, *lift[1:]); back = V(.10 * s, .04, -.17)
    return [P(t0, g + back, 'rest'), P(t0 + .6, g + back * .12, 'prep'), P(t0 + .8, g, 'prep'), P(t0 + 1.02, g, 'pinch'), P(t0 + 1.15, g, 'pinch'), P(t0 + 1.8, L, 'pinch'), P(t0 + 1.15 + hold, L, 'pinch'), P(t0 + 1.35 + hold, L, 'prep'), P(t0 + 2.0 + hold, L + back, 'rest')], dict(begin=t0 + 1.02, end=t0 + 1.2 + hold, mode='pinch')
def cup(r, s, t0, lift=.06, hold=1.4):
    f = (-.45 * s, .08, .85); n = (0, 1, -.05); P = lambda t, d, x=0: K(t, 'palm', (x * s, -r - .012 - d, -.01), f, n, 'cup')
    return [P(t0, .14, .05), P(t0 + .9, .004), P(t0 + 1.15, 0), P(t0 + 1.8, -lift), P(t0 + 1.15 + hold, -lift, -.05), P(t0 + 1.6 + hold, -lift * .3), P(t0 + 2.2 + hold, .14, .05)], dict(begin=t0 + 1.1, end=t0 + 1.45 + hold, mode='cup')
def grab(r, s, t0, go=(.06, .06, -.03), hold=1., throw=None):
    n = nrm(V(-.8 * s, -.25, .3)); f = V(-.35 * s, .25, .9); g = -n * (r * .72 + .02); P = lambda t, at, sh, lin=False: K(t, 'palm', at, f, n, sh, lin); back = V(.14 * s, -.02, -.13); G = g + V(go[0] * s, *go[1:]); k = [P(t0, g + back, 'relaxed'), P(t0 + .65, g + back * .1, 'pre'), P(t0 + .8, g, 'pre'), P(t0 + 1.02, g, 'grab'), P(t0 + 1.15, g, 'grab'), P(t0 + 1.8, G, 'grab')]
    if throw is None: return k + [P(t0 + 1.2 + hold, G, 'grab'), P(t0 + 1.42 + hold, G, 'pre'), P(t0 + 2.1 + hold, G + back, 'relaxed')], dict(begin=t0 + 1.02, end=t0 + 1.28 + hold, mode='grab')
    d = nrm(V(throw[0] * s, *throw[1:])); e = t0 + 1.2 + hold; w = G - d * .06
    return k + [P(e, G, 'grab'), P(e + .28, w, 'grab'), P(e + .42, w + d * .12, 'grab'), P(e + .5, w + d * .24, 'pre', True), P(e + .72, w + d * .30, 'relaxed'), P(e + 1.5, g + back, 'relaxed')], dict(begin=t0 + 1.02, end=e + .45, mode='grab', throw=(V(throw[0] * s, *throw[1:]) / np.linalg.norm(throw)).tolist())
def stretch(r, t0, far=.12, tilt=.1, hold=.5):
    ax = nrm(V(1, tilt, .05)); out = {}
    for q in (1, -1):
        d = ax * q; f = (-q * .6, .12, .75); n = (-q * .5, -.6, .2); P = lambda t, x, sh, d=d, f=f, n=n: K(t, 'pinch', d * x + V(0, 0, -.01), f, n, sh)
        out[q] = [P(t0, r + .15, 'rest'), P(t0 + .75, r * .82, 'prep'), P(t0 + 1.0, r * .75, 'pinch'), P(t0 + 1.2, r * .75, 'pinch'), P(t0 + 2.2, r * .75 + far, 'pinch'), P(t0 + 2.2 + hold, r * .75 + far, 'pinch'), P(t0 + 2.4 + hold, r * .75 + far + .01, 'prep'), P(t0 + 3.2 + hold, r + .17, 'rest')]
    return out, dict(begin=t0 + 1.0, end=t0 + 2.3 + hold, mode='two')
def flick(r, s, t0, side=(.55, .1, -.75)):
    a = nrm(V(side[0] * s, *side[1:])); f = V(-.35 * s, .2, .9); n = V(-.75 * s, -.45, .1); P = lambda t, d, sh: K(t, 'palm', a * (r + d) , f, n, sh)
    return [P(t0, .19, 'rest'), P(t0 + .5, .095, 'flick0'), P(t0 + .85, .088, 'flick0'), P(t0 + .93, .088, 'flick1'), P(t0 + 1.1, .092, 'flick1'), P(t0 + 1.7, .19, 'rest')]
def openpalm(r, s, t0, at=(.14, -.06, -.06), hold=1.2, up=False):
    f = (-.05 * s, .2, 1) if up else (-.1 * s, 1, .12); n = (0, 1, -.1) if up else (0, -.05, 1); A = V(at[0] * s, *at[1:]); P = lambda t, d, sh: K(t, 'palm', A + V(*d), f, n, sh)
    return [P(t0, (.03 * s, -.16, -.08), 'relaxed'), P(t0 + .6, (0, 0, 0), 'flat'), P(t0 + .6 + hold, (0, .01, 0), 'flat'), P(t0 + 1.2 + hold, (.03 * s, -.16, -.08), 'relaxed')]
def wave(r, s, t0, z=-.03):
    f = (-.1 * s, .95, .2); n = (-1 * s, 0, .3); P = lambda t, x: K(t, 'palm', (x * s, -.03, z), f, n, 'flat'); return [P(t0, .22), P(t0 + .3, .23), P(t0 + .62, -.17), P(t0 + 1.0, -.18), P(t0 + 1.6, .2)]
def ndc(f): f.is_key = True; return f
class Track:
    """Keys -> smooth arrays at fps. to(v), dirn(v): person's frame -> room frame."""
    def __init__(s, keys, human, side, frames, fps, to, dirn, seed=0, tremor=.0008):
        rng = np.random.default_rng(seed); up = 4; n = frames * up + 1; keys = sorted(keys, key=lambda k: k['t']); sh = [human.shape(side, k['shape']) for k in keys]
        A = np.zeros((n, 3)); Fv = np.zeros((n, 3)); N = np.zeros((n, 3)); S = np.zeros((n, 5, 4)); s.anchor = []
        for j in range(n):
            t = j / up / fps; i = 0
            while i < len(keys) - 1 and t >= keys[i + 1]['t']: i += 1
            a, b = keys[i], keys[min(i + 1, len(keys) - 1)]; u = 0 if b is a else (t - a['t']) / (b['t'] - a['t']); k = min(1, max(0, u)) if b['linear'] else mj(u)
            A[j] = a['at'] + (b['at'] - a['at']) * k; Fv[j] = a['f'] + (b['f'] - a['f']) * k; N[j] = a['n'] + (b['n'] - a['n']) * k; S[j] = sh[i] + (sh[min(i + 1, len(keys) - 1)] - sh[i]) * k; s.anchor.append((a['anchor'], b['anchor'], k))
        g = np.exp(-.5 * (np.arange(-12, 13) / 3.) ** 2); g /= g.sum()
        def lp(x): p = np.concatenate([np.repeat(x[:1], 12, 0), x, np.repeat(x[-1:], 12, 0)]); return np.stack([np.convolve(c, g, 'valid') for c in p.reshape(len(p), -1).T], 1).reshape(x.shape)
        def drift(c, amp, f): t = np.arange(n) / up / fps; return sum(amp / (k + 1) * np.sin(2 * np.pi * f * (k + 1) * t[:, None] * rng.uniform(.8, 1.2, c) + rng.uniform(0, 6.28, c)) for k in range(3))
        A = lp(A) + drift(3, .0022, .45) + drift(3, tremor, 4); Fv = lp(Fv) + drift(3, .03, .5); N = lp(N) + drift(3, .04, .4); S = lp(S) + drift(20, .9, .6).reshape(n, 5, 4)
        s.up = up; s.A = np.array([to(v) for v in A]); s.F = np.array([dirn(v) for v in Fv]); s.N = np.array([dirn(v) for v in N]); s.S = S
    def at(s, frame):
        j = frame * s.up; a, b, k = s.anchor[j]; return dict(anchor=a, anchor2=b, mix=k, at=s.A[j], f=s.F[j], n=s.N[j], sh=s.S[j])
def join(*parts):
    """Chain moves; the hand travels between the end of one and the start of the next."""
    out = []
    for p in parts: out += p
    return sorted(out, key=lambda k: k['t'])
