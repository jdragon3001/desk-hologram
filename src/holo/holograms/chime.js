// Wind chime. A free tube rings at f = 22.4/(2 pi L^2) sqrt(EI/m), so length goes as 1/sqrt(f), and it hangs from the still point 22.4% down.
// Six aluminium tubes tuned C D E G A C round a wooden striker with a sail. Each is a real pendulum; the light on it is its own bending wave.
import * as THREE from 'three';
import { Spring, damp, clamp } from '../kit/common.js';
import { V, metal, plastic, add, mesh, cyl, lathe, extrude, freeAll } from '../kit/build.js';
const N = 6, SEMI = [0, 2, 4, 7, 9, 12], HUE = [0xff7a3c, 0xffb03a, 0xe8e05a, 0x5fe0a0, 0x55b8ff, 0xb48cff], RT = .0066, RING = .034, Y0 = .084, LMAX = .130, HANG = .034, CLAP = .0185, UP = V(0, 1, 0);
export default {
  id: 'chime', name: 'Wind chime', family: 'matter', blurb: 'Run a finger through it', color: 0xffc070, radius: .105, body: 'float', hover: .15,
  create(ctx, body) {
    const root = new THREE.Group(), rig = new THREE.Group(), d = V(); root.add(rig); rig.rotation.y = .28;
    const wood = plastic(0x7a3f1c, .42, { clearcoat: .8 }), dark = plastic(0x3a1c0e, .45), cord = plastic(0xf0e6d2, .8, { clearcoat: 0 }), brass = metal(0xe0a850, .25);
    const top = new THREE.Group(); top.add(mesh(lathe([[0, .0095], [.020, .0090], [.040, .0058], [.0445, .0028], [.0445, -.0010], [.041, -.0036], [0, -.0036]].reverse(), 72), wood), mesh(new THREE.TorusGeometry(.0425, .0011, 10, 72).rotateX(Math.PI / 2), brass, 0, .0052), mesh(new THREE.TorusGeometry(.0055, .0010, 10, 32), brass, 0, .0148)); rig.add(top);
    const cg = cyl(.00055, 1, 6), wire = () => { const c = mesh(cg, cord); rig.add(c); return c; }, link = (w, a, b) => { d.copy(b).sub(a); w.scale.y = Math.max(1e-4, d.length()); w.position.copy(a).addScaledVector(d, .5); w.quaternion.setFromUnitVectors(UP, d.normalize()); };
    // light shell: the first bending shape of a free bar, still at 22.4 % and 77.6 %
    const MODE = 'float mode(float x){ float b=4.73004*x; return .5*(cosh(b)+cos(b)-.982502*(sinh(b)+sin(b))); }';
    const SV = `varying float y; varying vec3 n,v; uniform float k,L,t; ${MODE} void main(){ y=.5-position.y; float m=mode(y); vec3 p=position; p.xz*=1.02+k*.55*abs(m); p.x+=.0011*k*m*sin(t*70.); p.y*=L; vec4 e=modelViewMatrix*vec4(p,1.); n=normalize(normalMatrix*vec3(normal.x,0.,normal.z)); v=normalize(-e.xyz); gl_Position=projectionMatrix*e; }`;
    const SF = `varying float y; varying vec3 n,v; uniform float k; uniform vec3 c; ${MODE} void main(){ float f=abs(dot(normalize(n),normalize(v))), m=abs(mode(y)); float e=k*(.12+1.25*m)*(.35+.65*f); gl_FragColor=vec4((c*1.7+.25*m*k)*e,min(.72,e*.7)); }`;
    const tubes = SEMI.map((s, i) => { const L = LMAX / Math.sqrt(2 ** (s / 12)), a = i / N * 2 * Math.PI + .3, g = new THREE.Group(), ro = RT, ri = RT - .0011, h = L / 2, col = new THREE.Color(HUE[i]);
      g.add(mesh(lathe([[ri, -h], [ro - .0003, -h], [ro, -h + .0004], [ro, h - .0004], [ro - .0003, h], [ri, h], [ri, -h]], 40), metal(0xdfe4ea, .17)), mesh(cyl(ro * 1.06, .0016, 32), brass, 0, h - .224 * L, 0)); const sm = new THREE.ShaderMaterial({ ...add, uniforms: { k: { value: 0 }, L: { value: L }, t: { value: 0 }, c: { value: col } }, vertexShader: SV, fragmentShader: SF }), sh = mesh(new THREE.CylinderGeometry(ro, ro, 1, 40, 40, true), sm); sh.renderOrder = 2; g.add(sh); rig.add(g);
      return { g, L, sm, col, w: wire(), hx: RING * Math.cos(a), hz: RING * Math.sin(a), x: 0, z: 0, vx: 0, vz: 0, lit: 0, last: -9, out: a, w2: 9.81 / (HANG + L * .4), D: HANG + L * .776 }; });
    const clap = { g: new THREE.Group(), x: 0, z: 0, vx: 0, vz: 0, y: Y0 - .070 }; clap.g.add(mesh(lathe([[0, -.0036], [.0165, -.0036], [CLAP, -.0018], [CLAP, .0018], [.0165, .0036], [0, .0036]], 56), wood)); rig.add(clap.g); const cw = wire(), sw = wire();
    const ss = new THREE.Shape(); ss.moveTo(0, .017); ss.bezierCurveTo(.020, .006, .016, -.014, 0, -.020); ss.bezierCurveTo(-.016, -.014, -.020, .006, 0, .017); const sail = new THREE.Group(); sail.add(mesh(extrude(ss, .0024, .0005, 28), wood), mesh(new THREE.TorusGeometry(.0072, .0008, 8, 40), brass, 0, -.003, .0012), mesh(cyl(.0066, .0004, 32).rotateX(Math.PI / 2), dark, 0, -.003, .0012)); rig.add(sail); const sl = { x: 0, z: 0, vx: 0, vz: 0, tw: 0 }, all = [clap, sl, ...tubes];
    const em = [{ pos: V(), color: new THREE.Color(1, .75, .45), power: .15, radius: .05 }], p = V(), q = V(), iq = new THREE.Quaternion(), lastV = V(), acc = V(), sp = new Spring(2.3, .5), pt = V(), tl = V(); let gust = 0, dir = 0;
    const ring = (o, i, a) => { if (ctx.t - o.last < .09) { o.lit = Math.min(1.3, Math.max(o.lit, a)); return; } o.last = ctx.t; o.lit = Math.min(1.3, o.lit * .5 + a); ctx.sound.play('chime', { gain: .10 + .45 * a, pitch: 2 ** (SEMI[i] / 12), pos: body.pos, id: 'chime' }); };
    const strum = a => tubes.forEach(o => { const s = a * (.6 + .4 * Math.random()); o.vx += Math.cos(o.out) * s; o.vz += Math.sin(o.out) * s; });
    // two things at the clapper's height share the blow equally
    const strike = (o, c, fy, nx, nz, u, vn, share) => { if (vn > 0) { c.vx -= nx * vn * .8; c.vz -= nz * vn * .8; o.vx += nx * vn * .8 * share; o.vz += nz * vn * .8 * share; } c.x -= nx * u * .5; c.z -= nz * u * .5; o.x += nx * u * .5; o.z += nz * u * .5; };
    return { object: root, emitters: em, solids: [],
      distance(P) { return Math.max(Math.hypot(P.x, P.z) - .042, Math.abs(P.y) - .095); },
      update(ctx, B) {
        const dt = Math.min(ctx.dt, 1 / 20), T = ctx.t; iq.copy(rig.quaternion).invert(); acc.copy(B.vel).sub(lastV).clampLength(0, .5); lastV.copy(B.vel); B.dirToLocal(acc, acc); acc.applyQuaternion(iq); const E = Math.max(0, sp.to(B.stretch.amount, dt)); gust = damp(gust, 0, .9, dt); dir += dt * .35;
        // a breeze that comes and goes, stronger with its energy
        const br = (.05 + .16 * B.energy) * (1 - .8 * B.mood.asleep) * (.5 + .5 * Math.sin(T * .7 + 1) * Math.sin(T * .31)) + gust, wx = Math.cos(dir) * br, wz = Math.sin(dir) * br, H = 5, h = dt / H;
        for (let n = 0; n < H; n++) {
          for (const [o, r, w2, wk, dr] of [[clap, sl, 131, 15, .9], [sl, clap, 89, 20, 1.1]]) { o.vx += (-o.x * w2 + wx * wk + (r.x - o.x) * 28 - o.vx * dr) * h; o.vz += (-o.z * w2 + wz * wk + (r.z - o.z) * 28 - o.vz * dr) * h; }
          for (const o of tubes) { o.vx += (-o.x * o.w2 + wx * Math.sin(T * 2 + o.out) - o.vx * .55) * h; o.vz += (-o.z * o.w2 + wz * Math.cos(T * 1.7 + o.out) - o.vz * .55) * h; }
          // fingers push whatever they pass through; the tube rings as it is struck
          for (const t of B.touches) { if (!(t.depth > -.012 || t.near > .75)) continue; pt.copy(t.p).applyQuaternion(iq); tl.copy(t.v).applyQuaternion(iq);
            tubes.forEach((o, i) => { if (pt.y < Y0 - o.D - .010 || pt.y > Y0 - .008) return; const fy = clamp((Y0 - pt.y) / o.D, .3, 1.1), dx = o.hx + o.x * fy - pt.x, dz = o.hz + o.z * fy - pt.z, D = Math.hypot(dx, dz) || 1e-5, u = RT + t.r + .002 - D; if (u <= 0) return; const nx = dx / D, nz = dz / D, vn = tl.x * nx + tl.z * nz - (o.vx * nx + o.vz * nz) * fy; o.x += nx * u * .5 / fy; o.z += nz * u * .5 / fy; if (vn > 0) { o.vx += nx * vn / fy; o.vz += nz * vn / fy; if (vn > .03) ring(o, i, clamp(.35 + vn * 1.4, 0, 1.2)); } });
            const dx = clap.x - pt.x, dz = clap.z - pt.z, D = Math.hypot(dx, dz) || 1e-5; if (Math.abs(pt.y - clap.y) < .014 && D < CLAP + t.r) { clap.vx += dx / D * .10; clap.vz += dz / D * .10; } if (pt.y < -.05 && Math.hypot(sl.x - pt.x, sl.z - pt.z) < .024) { sl.vx += tl.x * .12; sl.vz += tl.z * .12; } }
          // striker against tubes, tube against tube
          tubes.forEach((o, i) => { const fy = (Y0 - clap.y) / o.D, dx = o.hx * (1 + E * .6) + o.x * fy - clap.x, dz = o.hz * (1 + E * .6) + o.z * fy - clap.z, D = Math.hypot(dx, dz) || 1e-5, u = CLAP + RT - D; if (u > 0) { const nx = dx / D, nz = dz / D, vn = (clap.vx - o.vx * fy) * nx + (clap.vz - o.vz * fy) * nz; strike(o, clap, fy, nx, nz, u, vn, .5); if (vn > .012) ring(o, i, clamp(.18 + vn * 3, 0, 1.1)); }
            const j = (i + 1) % N, c = tubes[j], ex = (c.hx - o.hx) * (1 + E * .6) + c.x - o.x, ez = (c.hz - o.hz) * (1 + E * .6) + c.z - o.z, e = Math.hypot(ex, ez) || 1e-5, w = 2 * RT - e; if (w > 0) { const nx = ex / e, nz = ez / e, vn = (o.vx - c.vx) * nx + (o.vz - c.vz) * nz; strike(c, o, 1, nx, nz, w, vn, 1); if (vn > .03) { const a = clamp(.2 + vn * 1.5, 0, 1); ring(o, i, a); ring(c, j, a); } } });
          for (const o of all) { o.x += o.vx * h; o.z += o.vz * h; const r = Math.hypot(o.x, o.z), m = o === sl ? .040 : o === clap ? .030 : .055; if (r > m) { o.x *= m / r; o.z *= m / r; o.vx *= .8; o.vz *= .8; } } }
        for (const o of all) { o.vx -= acc.x * .8; o.vz -= acc.z * .8; }
        let s = 0; em[0].color.setRGB(.8, .6, .4); tubes.forEach(o => { o.lit = damp(o.lit, 0, o.lit > .5 ? 1.6 : .9, dt); s += o.lit; em[0].color.lerp(o.col, clamp(o.lit * .5, 0, 1)); let near = 0; for (const t of B.touches) { pt.copy(t.p).applyQuaternion(iq); near = Math.max(near, (t.near ?? 0) * Math.exp(-((Math.hypot(pt.x - o.hx, pt.z - o.hz) / .03) ** 2))); }
          o.sm.uniforms.k.value = o.lit + near * .25 + .05; o.sm.uniforms.t.value = T; const e = 1 + E * .75, hang = HANG * (1 + E * .3); p.set(o.hx * e, Y0 - .003 + E * .012, o.hz * e); tl.set(o.x / o.D, -1, o.z / o.D).normalize(); q.copy(p).addScaledVector(tl, hang); link(o.w, p, q); o.g.position.copy(p).addScaledVector(tl, hang + o.L * .276); o.g.quaternion.setFromUnitVectors(UP, tl.negate()); });
        top.position.y = Y0 + E * .012; p.set(0, Y0 - .003, 0); q.set(clap.x, clap.y - E * .008, clap.z); clap.g.position.copy(q); clap.g.rotation.set(-clap.z * 9, 0, clap.x * 9); link(cw, p, q); p.copy(q); q.set(sl.x * 1.3 + clap.x * .3, -.062 - E * .010, sl.z * 1.3 + clap.z * .3); link(sw, p, q); sail.position.copy(q); sail.position.y -= .017; sl.tw = damp(sl.tw, clamp(sl.vx * 5, -1, 1) + .25 * Math.sin(T * .8), 3, dt); sail.rotation.set(-sl.z * 6, sl.tw, sl.x * 6);
        em[0].power = .12 + clamp(s * .35, 0, 1); root.scale.setScalar(1 - .08 * clamp(E, 0, 1));
      },
      poke(t) { if (!t) return strum(.3); iq.copy(rig.quaternion).invert(); pt.copy(t.p).applyQuaternion(iq); let b = 0, bd = 9; tubes.forEach((o, i) => { const D = Math.hypot(o.hx - pt.x, o.hz - pt.z); if (D < bd) { bd = D; b = i; } }); const o = tubes[b]; q.copy(t.v).applyQuaternion(iq).clampLength(.10, .5); o.vx += q.x * .9; o.vz += q.z * .9; ring(o, b, 1); clap.vx += q.x * .9; clap.vz += q.z * .9; }, clap() { strum(-.45); gust = 1.6; }, wave(w) { gust = 2.2; if (w) dir = Math.atan2(w.z || 0, w.x || 1); }, throw() { strum(.4); }, snap() { sp.kick(-5); strum(-.5); }, beat(x) { const i = Math.random() * N | 0; ring(tubes[i], i, x * .7); }, bounce(h) { strum(-.25 * Math.min(2, h)); gust = 1; },
      dispose() { freeAll(root); } };
  },
};
