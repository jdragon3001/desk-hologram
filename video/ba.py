"""Bundle adjustment with a soft depth prior (numpy, Schur complement, Levenberg-Marquardt).

Every observation has three residuals: u, v in pixels, and w*log(z / learned depth) where a learned depth exists.
The third one is what lets a tripod shot and a long walk go through the same code: with parallax the pixels decide
the depth, without parallax the learned depth does.
World to camera: Xc = R X + t, OpenCV axes (x right, y down, z forward).
"""
import numpy as np


def hat(v):
    o = np.zeros(v.shape[:-1] + (3, 3)); x, y, z = v[..., 0], v[..., 1], v[..., 2]
    o[..., 0, 1], o[..., 0, 2], o[..., 1, 0], o[..., 1, 2], o[..., 2, 0], o[..., 2, 1] = -z, y, z, -x, -y, x
    return o


def expm(v):
    a = np.linalg.norm(v, axis=-1)[..., None, None]; K = hat(v); a2 = np.maximum(a * a, 1e-16)
    s = np.where(a < 1e-5, 1 - a2 / 6, np.sin(a) / np.maximum(a, 1e-8)); c = np.where(a < 1e-5, .5 - a2 / 24, (1 - np.cos(a)) / a2)
    return np.eye(3) + s * K + c * (K @ K)


def project(R, t, f, k1, c, X, ci, pi):
    Xc = np.einsum('nij,nj->ni', R[ci], X[pi]) + t[ci]
    z = np.maximum(Xc[:, 2], 1e-6); xy = Xc[:, :2] / z[:, None]; r2 = (xy ** 2).sum(1)
    return xy * (f * (1 + k1 * r2))[:, None] + c, Xc, xy, r2


def solve(R, t, f, k1, c, X, ci, pi, uv, dep=None, w_dep=0., iters=12, sigma=1., free_f=True, free_k=False, f0=None, w_f=0., smooth=0., verbose=False):
    """Refines everything. dep: learned depth per observation (0 = none). sigma: Cauchy scale in pixels.
    smooth: weight (1/metres) on the second difference of the camera path, for consecutive cameras."""
    R, t, X = R.copy(), t.copy(), X.copy(); F, P = len(R), len(X); G = 2; n = 6 * F + G
    has = (dep > 0) if dep is not None else np.zeros(len(ci), bool); ld = np.log(np.where(has, dep, 1.)) if dep is not None else np.zeros(len(ci))
    f0 = f0 or f; lam = 1e-4

    def residual(R, t, f, k1, X):
        p, Xc, xy, r2 = project(R, t, f, k1, c, X, ci, pi); e = p - uv; q = (e ** 2).sum(1) / sigma ** 2
        bad = Xc[:, 2] < 1e-3; rho = np.where(bad, 50., np.log1p(q)); w = np.where(bad, 0., 1 / (1 + q)) / sigma ** 2
        ez = np.where(has & ~bad, np.log(np.maximum(Xc[:, 2], 1e-3)) - ld, 0.); qz = (ez * w_dep) ** 2; wz = w_dep ** 2 / (1 + qz) * (has & ~bad)
        cost = rho.sum() + np.log1p(qz).sum() + (w_f * np.log(f / f0)) ** 2 + (w_f * k1 * 5) ** 2
        if smooth:
            C = -np.einsum('nji,nj->ni', R, t); a = C[2:] - 2 * C[1:-1] + C[:-2]; cost += smooth ** 2 * (a ** 2).sum()
        return cost, e, Xc, xy, r2, w, ez, wz

    cur = residual(R, t, f, k1, X)
    for it in range(iters):
        cost, e, Xc, xy, r2, w, ez, wz = cur; N = len(ci); z = np.maximum(Xc[:, 2], 1e-3)
        # d(pixel)/d(Xc)
        g = 1 + k1 * r2; J = np.empty((N, 2, 3)); x, y = xy[:, 0], xy[:, 1]
        a11 = f * (g + 2 * k1 * x * x); a22 = f * (g + 2 * k1 * y * y); a12 = f * 2 * k1 * x * y
        J[:, 0, 0], J[:, 0, 1], J[:, 1, 0], J[:, 1, 1] = a11 / z, a12 / z, a12 / z, a22 / z
        J[:, 0, 2] = -(a11 * x + a12 * y) / z; J[:, 1, 2] = -(a12 * x + a22 * y) / z
        RX = Xc - t[ci]; Jc = np.zeros((N, 3, 6)); D = -hat(RX)                    # left perturbation: Xc = exp(w) R X + t + v
        Jc[:, :2, :3] = J @ D; Jc[:, :2, 3:] = J; Jc[:, 2, :3] = D[:, 2] / z[:, None]; Jc[:, 2, 5] = 1 / z
        Jp = np.empty((N, 3, 3)); Rc = R[ci]; Jp[:, :2] = J @ Rc; Jp[:, 2] = Rc[:, 2] / z[:, None]
        Jg = np.zeros((N, 3, 2)); Jg[:, :2, 0] = xy * (g * f)[:, None]; Jg[:, :2, 1] = xy * (f * r2)[:, None]
        r = np.concatenate([e, ez[:, None]], 1); ww = np.stack([w, w, wz], 1)
        WJc, WJp, WJg = Jc * ww[..., None], Jp * ww[..., None], Jg * ww[..., None]

        def acc(idx, m, M):
            M = M.reshape(len(M), -1); return np.stack([np.bincount(idx, M[:, i], m) for i in range(M.shape[1])], 1)
        U = acc(ci, F, np.einsum('nki,nkj->nij', Jc, WJc)).reshape(F, 6, 6); V = acc(pi, P, np.einsum('nki,nkj->nij', Jp, WJp)).reshape(P, 3, 3)
        Ucg = acc(ci, F, np.einsum('nki,nkj->nij', Jc, WJg)).reshape(F, 6, 2); Ug = np.einsum('nki,nkj->ij', Jg, WJg)
        gc = acc(ci, F, np.einsum('nki,nk->ni', WJc, r)); gp = acc(pi, P, np.einsum('nki,nk->ni', WJp, r)); gg = np.einsum('nki,nk->i', WJg, r)
        Wcp = np.einsum('nki,nkj->nij', WJc, Jp); Wgp = acc(pi, P, np.einsum('nki,nkj->nij', WJg, Jp)).reshape(P, 2, 3)
        H = np.zeros((n, n)); b = np.zeros(n)
        for i in range(6):
            for j in range(6): H[np.arange(F) * 6 + i, np.arange(F) * 6 + j] = U[:, i, j]
        H[:6 * F, 6 * F:] = Ucg.reshape(-1, 2); H[6 * F:, :6 * F] = H[:6 * F, 6 * F:].T; H[6 * F:, 6 * F:] = Ug
        b[:6 * F] = gc.ravel(); b[6 * F:] = gg
        H[-2, -2] += w_f ** 2; b[-2] += w_f ** 2 * np.log(f / f0); H[-1, -1] += (5 * w_f) ** 2; b[-1] += (5 * w_f) ** 2 * k1
        if smooth and F > 2:   # camera centre moves by -R^T v (rotation part is left out: t changes little with it here)
            C = -np.einsum('nji,nj->ni', R, t); acc2 = C[2:] - 2 * C[1:-1] + C[:-2]; co = (1., -2., 1.); s2 = smooth ** 2
            B = np.zeros((F, 3, 6)); RT = R.transpose(0, 2, 1); B[:, :, 3:] = -RT; B[:, :, :3] = -RT @ hat(t)
            idx = np.arange(F - 2)
            for a in range(3):
                ga = np.einsum('nki,nk->ni', B[idx + a], acc2) * co[a] * s2; np.add.at(b, ((idx + a)[:, None] * 6 + np.arange(6)), ga)
                for d in range(3):
                    h = np.einsum('nki,nkj->nij', B[idx + a], B[idx + d]) * co[a] * co[d] * s2
                    for i in range(6):
                        for j in range(6): np.add.at(H, ((idx + a) * 6 + i, (idx + d) * 6 + j), h[:, i, j])
        W = np.zeros((n, 3 * P), np.float32)
        for i in range(6):
            for j in range(3): W[ci * 6 + i, pi * 3 + j] = Wcp[:, i, j]
        for i in range(2):
            for j in range(3): W[6 * F + i, np.arange(P) * 3 + j] = Wgp[:, i, j]
        ok = False
        for _ in range(6):
            Vd = V + np.einsum('n,ij->nij', lam * np.trace(V, axis1=1, axis2=2) / 3 + 1e-9, np.eye(3)); L = np.linalg.cholesky(np.linalg.inv(Vd))
            Y = np.empty_like(W); A = W.reshape(n, P, 3)
            for j in range(3): Y.reshape(n, P, 3)[:, :, j] = (A * L[None, :, :, j].astype(np.float32)).sum(2)
            S = H - (Y @ Y.T).astype(np.float64); vg = np.einsum('nji,nj->ni', L, gp); rhs = b - Y @ vg.ravel()
            S[np.arange(n), np.arange(n)] += lam * np.diag(H) + 1e-9
            fix = list(range(6)) + ([] if free_f else [n - 2]) + ([] if free_k else [n - 1])   # first camera is the frame of reference
            keep = np.setdiff1d(np.arange(n), fix); dx = np.zeros(n)
            try: dx[keep] = -np.linalg.solve(S[np.ix_(keep, keep)], rhs[keep])
            except np.linalg.LinAlgError: lam *= 10; continue
            dp = -np.einsum('nij,nj->ni', L, vg + (Y.T @ dx.astype(np.float32)).reshape(P, 3))
            dc = dx[:6 * F].reshape(F, 6); E = expm(dc[:, :3]); R2 = E @ R; t2 = t + dc[:, 3:]
            # Xc = E(RX) + t + v, so t itself is not rotated
            f2, k2, X2 = f * np.exp(np.clip(dx[-2], -.2, .2)), k1 + dx[-1], X + dp; new = residual(R2, t2, f2, k2, X2)
            if new[0] < cost: ok = True; break
            lam *= 8
        if not ok: break
        R, t, f, k1, X, cur = R2, t2, f2, k2, X2, new; lam = max(lam / 6, 1e-9)
        if verbose: print(f'   ba {it}: {cost:.1f} -> {new[0]:.1f} f {f:.1f} k {k1:.4f}', flush=True)
        if (cost - new[0]) < 1e-5 * cost: break
    u, _, v = np.linalg.svd(R); R = u @ v
    e = np.linalg.norm(cur[1], axis=1); e[cur[2][:, 2] < 1e-3] = 1e3
    return R, t, f, k1, X, e


def resect(R, t, f, k1, c, X, ci, pi, uv, sigma=1., iters=15):
    """Refines every camera alone against fixed points (all cameras at once)."""
    F = len(R); R, t = R.copy(), t.copy(); lam = np.full(F, 1e-3)

    def res(R, t):
        p, Xc, xy, _ = project(R, t, f, k1, c, X, ci, pi); e = p - uv; q = (e ** 2).sum(1) / sigma ** 2; bad = Xc[:, 2] < 1e-3
        return np.bincount(ci, np.where(bad, 50., np.log1p(q)), F), e, Xc, xy, np.where(bad, 0, 1 / (1 + q))
    cur = res(R, t)
    for _ in range(iters):
        cost, e, Xc, xy, w = cur; z = np.maximum(Xc[:, 2], 1e-3); N = len(ci); J = np.zeros((N, 2, 3)); J[:, 0, 0] = J[:, 1, 1] = f / z; J[:, :, 2] = -f * xy / z[:, None]
        Jc = np.concatenate([J @ -hat(Xc - t[ci]), J], 2); H = np.einsum('nki,n,nkj->nij', Jc, w, Jc).reshape(N, 36); g = np.einsum('nki,n,nk->ni', Jc, w, e)
        H = np.stack([np.bincount(ci, H[:, i], F) for i in range(36)], 1).reshape(F, 6, 6); g = np.stack([np.bincount(ci, g[:, i], F) for i in range(6)], 1)
        d = np.einsum('nii->ni', H); H2 = H + np.einsum('ni,ij->nij', d * lam[:, None] + 1e-9, np.eye(6)); dx = -np.linalg.solve(H2, g[..., None])[..., 0]
        R2, t2 = expm(dx[:, :3]) @ R, t + dx[:, 3:]; new = res(R2, t2); good = new[0] < cost
        R[good], t[good] = R2[good], t2[good]; lam = np.where(good, lam / 5, lam * 8).clip(1e-9, 1e6); cur = res(R, t)
        if not good.any(): break
    return R, t, np.linalg.norm(cur[1], axis=1)


if __name__ == '__main__':   # self test: known world, noisy start
    rng = np.random.default_rng(0); F, P = 30, 400; X = rng.uniform([-1, -.6, 1.5], [1, .6, 4], (P, 3)); f, c = 1500., np.array([960., 540.])
    a = np.linspace(0, .5, F); R = expm(np.stack([a * .1, a * .6, a * 0], 1)); C = np.stack([a, a * .1, a * .2], 1); t = -np.einsum('nij,nj->ni', R, C)
    ci, pi = map(np.ravel, np.meshgrid(np.arange(F), np.arange(P), indexing='ij')); uv = project(R, t, f, 0, c, X, ci, pi)[0]
    on = (uv > 0).all(1) & (uv < 2 * c).all(1); ci, pi, uv = ci[on], pi[on], uv[on] + rng.normal(0, .3, (on.sum(), 2)); out = rng.random(len(ci)) < .1; uv[out] += rng.normal(0, 60, (out.sum(), 2))
    dep = np.einsum('nij,nj->ni', R[ci], X[pi])[:, 2] + t[ci, 2]; dep = dep * np.exp(rng.normal(0, .05, len(dep)))
    R0 = expm(np.r_[np.zeros((1, 3)), rng.normal(0, .01, (F - 1, 3))]) @ R; t0 = t + np.r_[np.zeros((1, 3)), rng.normal(0, .02, (F - 1, 3))]; X0 = X * np.exp(rng.normal(0, .05, (P, 1)))
    R1, t1, f1, k, X1, e = solve(R0, t0, f * 1.06, 0, c, X0, ci, pi, uv, dep, 5., iters=25, verbose=True)
    p = project(R1, t1, f1, k, c, X1, ci, pi)[0]; q = project(R, t, f, 0, c, X, ci, pi)[0]; d = np.linalg.norm(p - q, axis=1)
    print('focal', f1, 'inlier px', np.median(e[~out]), 'drift from truth px: median', np.median(d), 'p99', np.quantile(d, .99)); assert np.quantile(d, .99) < .6 and abs(f1 / f - 1) < .01; print('ok')
