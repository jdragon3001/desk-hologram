// Newton's cradle. Equal steel balls (g = 9.81, strings 95 mm, so one swing takes 0.62 s) trade speeds at each hit, momentum and energy
// both kept, restitution about 0.99: pull n balls aside and exactly n leave the other side. Tap the third and three fly.
import * as THREE from 'three';
import { Spring, damp, clamp } from '../kit/common.js';
import { V, metal, plastic, add, mesh, cyl, rod, freeAll } from '../kit/build.js';
const N = 5, R = .0135, L = .095, TOP = .066, FW = .086, FZ = .036, G = 9.81, UP = V(0, 1, 0);
export default {
  id: 'cradle', name: "Newton's cradle", family: 'machine', blurb: 'Tap the third ball and three fly', color: 0xffc27a, radius: .105, body: 'float', hover: .13,
  create() {
    const root = new THREE.Group(), rig = new THREE.Group(); root.add(rig); rig.rotation.set(.10, -.34, 0);
    const chrome = metal(0xe6e9ee, .07), steel = metal(0xc9ced6, .20), brass = metal(0xe0a850, .24), black = plastic(0x1a1210, .22, { clearcoat: 1, clearcoatRoughness: .06 }), cord = plastic(0xe8ecf2, .5);
    const base = new THREE.Group(); base.position.y = -.072; base.add(mesh(new THREE.BoxGeometry(FW * 2 + .026, .011, FZ * 2 + .022), black), mesh(new THREE.BoxGeometry(FW * 2 + .030, .0025, FZ * 2 + .026), brass, 0, -.0066)); rig.add(base);
    const rails = [1, -1].map(s => { const g = new THREE.Group(), c = .012, y0 = -.067, pts = [V(-FW, y0, 0), V(-FW, 0, 0)], arc = (cx, a0) => { for (let i = 0; i < 9; i++) { const a = a0 - i / 8 * Math.PI / 2; pts.push(V(cx + c * Math.cos(a), TOP - c + c * Math.sin(a), 0)); } }; g.userData.s = s; arc(-FW + c, Math.PI); arc(FW - c, Math.PI / 2); pts.push(V(FW, 0, 0), V(FW, y0, 0));
      g.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'centripetal'), 260, .0027, 14), steel)); for (const x of [-FW, FW]) g.add(mesh(cyl(.0055, .005, 24, .0042), brass, x, -.0645, 0)); for (let i = 0; i < N; i++) g.add(mesh(rod(.0036, .003, 'x', 18), brass, (i - (N - 1) / 2) * 2 * R, TOP, 0)); g.position.z = s * FZ; rig.add(g); return g; });
    // light that runs through the row at each hit: a bloom on the balls and a spark at the contact
    const glowV = 'varying vec3 n,v; void main(){ vec4 p=modelViewMatrix*vec4(position,1.); n=normalize(normalMatrix*normal); v=normalize(-p.xyz); gl_Position=projectionMatrix*p; }', glowF = 'varying vec3 n,v; uniform float k; uniform vec3 c; void main(){ float f=1.-abs(dot(normalize(n),normalize(v))); float e=(pow(f,2.4)*1.6+.10)*k; gl_FragColor=vec4(c*e*2.2,min(.75,e*.6)); }';
    const sg = new THREE.SphereGeometry(R, 64, 40), hg = new THREE.SphereGeometry(R * 1.018, 48, 32), cg = cyl(.00055, 1, 8), kg = cyl(.0026, .004, 16, .0018);
    const balls = Array.from({ length: N }, (_, i) => { const hm = new THREE.ShaderMaterial({ ...add, uniforms: { k: { value: 0 }, c: { value: new THREE.Color(1, .56, .20) } }, vertexShader: glowV, fragmentShader: glowF }), h = mesh(hg, hm), g = new THREE.Group(); h.renderOrder = 2; g.add(mesh(sg, chrome), h, mesh(kg, brass, 0, R, 0)); rig.add(g); const w = [0, 1].map(() => { const c = mesh(cg, cord); rig.add(c); return c; }); return { g, hm, w, x0: (i - (N - 1) / 2) * 2 * R, a: 0, v: 0, lit: 0, held: null, off: 0 }; });
    const flash = mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ ...add, depthTest: false, uniforms: { k: { value: 0 } }, vertexShader: 'varying vec2 u; void main(){ u=uv*2.-1.; vec4 p=modelViewMatrix*vec4(0.,0.,0.,1.); p.xy+=position.xy*.085; gl_Position=projectionMatrix*p; }', fragmentShader: 'varying vec2 u; uniform float k; void main(){ float r=length(u), s=exp(-abs(u.y)*26.)*exp(-u.x*u.x*7.)+.6*exp(-abs(u.x)*34.)*exp(-u.y*u.y*14.); float e=(exp(-r*r*60.)*2.6+s*.8+exp(-r*r*9.)*.22)*k*smoothstep(1.,.6,r); gl_FragColor=vec4(vec3(1.,.72,.40)*e,min(.8,e*.5)); }' })); flash.renderOrder = 4; flash.frustumCulled = false; rig.add(flash);
    const em = [{ pos: V(), color: new THREE.Color(1, .66, .32), power: .15, radius: .05 }], p = V(), q = V(), d = V(), lastV = V(), acc = V(), iq = new THREE.Quaternion(), ap = new Spring(2.4, .5), rock = new Spring(5, .18), grips = new Map(); let k = 0, rang = 0, rest = 0, target = .62;
    balls[0].a = -.62;
    const local = v => p.copy(v).divideScalar(root.scale.x).applyQuaternion(iq.copy(rig.quaternion).invert());
    const pick = x => { let b = 0, bd = 9; balls.forEach((o, i) => { const D = Math.abs(x - (o.x0 + L * Math.sin(o.a))); if (D < bd) { bd = D; b = i; } }); return b; };
    // everyone from the tapped ball out to the nearer end goes with it
    const crew = i => i < (N - 1) / 2 ? [0, i, -1] : [i, N - 1, 1], launch = (i, v) => { const [a, b, s] = crew(i); for (let j = a; j <= b; j++) balls[j].v = s * v; };
    return { object: root, emitters: em, solids: [],
      // the finger meets the row of balls and its frame, not an empty sphere
      distance(P) { q.copy(P).applyQuaternion(iq.copy(rig.quaternion).invert()); return Math.hypot(Math.max(0, Math.abs(q.x) - .070), Math.max(0, Math.abs(q.y) - .066), Math.max(0, Math.abs(q.z) - .020)) - .010; },
      update(ctx, B) {
        const dt = Math.min(ctx.dt, 1 / 20); acc.copy(B.vel).sub(lastV); lastV.copy(B.vel); if (acc.length() < .9) { B.dirToLocal(acc, acc); acc.applyQuaternion(iq.copy(rig.quaternion).invert()); for (const o of balls) o.v -= acc.x * .55 / L * Math.cos(o.a); }
        const E = Math.max(0, ap.to(B.stretch.amount, dt)); rig.rotation.z = rock.to(0, dt) * .03;
        // a finger that moves sideways carries balls with it; letting go releases them
        for (const o of balls) o.held = null; for (const [key] of grips) if (!B.touches.some(t => t.key === key && t.depth > 0)) grips.delete(key);
        for (const t of B.touches) { if (!(t.depth > 0) || t.finger > 4) continue; const P = local(t.p), x = P.x; if (P.y > .03 || P.y < -.062) continue; let g = grips.get(t.key); if (!g) grips.set(t.key, g = { i: pick(x), x, go: false }); if (Math.abs(x - g.x) > .008) g.go = true; if (g.go) { const [a, b, s] = crew(g.i), an = Math.asin(clamp((x - balls[g.i].x0) / L, -.85, .85)); if (an * s > 0) for (let j = a; j <= b; j++) balls[j].held = an; } }
        const H = 10, h = dt / H, g = G / L; let hit = 0, hx = 0, en = 0;
        for (let n = 0; n < H; n++) { for (const o of balls) { if (o.held !== null) { const a = damp(o.a, o.held, 40, h); o.v = (a - o.a) / h * .5; o.a = a; } else { o.v -= g * Math.sin(o.a) * h; o.a = clamp(o.a + o.v * h, -1.15, 1.15); } }
          for (let r = 0; r < N; r++) for (let j = 0; j < N - 1; j++) { const i = r & 1 ? N - 2 - j : j, A = balls[i], C = balls[i + 1]; if (A.a < C.a - 1e-5) continue; const dv = A.v - C.v, fa = A.held === null, fc = C.held === null; if (dv > 0) { if (fa && fc) { const a = A.v, c = C.v; A.v = c + dv * .004; C.v = a - dv * .004; if (dv > .8) { if (dv > hit) { hit = dv; hx = (A.x0 + C.x0) / 2 + L * Math.sin(A.a); } A.lit = Math.max(A.lit, clamp(dv / 6, 0, 1.2)); C.lit = Math.max(C.lit, A.lit); } } else { const m = fa ? C.v : A.v; A.v = C.v = m; } } if (!fa) C.a = A.a; else if (!fc) A.a = C.a; else A.a = C.a = (A.a + C.a) / 2; } }
        for (const o of balls) en += .5 * o.v * o.v + g * (1 - Math.cos(o.a));
        // a real one dies away; the hologram breathes energy back in, less when it sleeps
        target = damp(target, .28 + .40 * clamp(B.energy, 0, 1.2) - .22 * B.mood.asleep, .8, dt); const want = g * (1 - Math.cos(target)), f = 1 + clamp((want - en) / want, -.25, 1) * dt * .5, held = balls.some(o => o.held !== null); if (!held) for (const o of balls) o.v *= f; rest = en < want * .06 && !held ? rest + dt : 0; if (rest > 1.2) { launch(0, 3.2); rest = 0; }
        if (hit) { k = Math.max(k, clamp(hit / 6, .15, 1.3)); flash.position.set(hx, TOP - L, R); if (ctx.t - rang > .07) { rang = ctx.t; ctx.sound.play('tick', { gain: clamp(hit * .06, .05, .5), pitch: 1.9, pos: B.pos, id: 'cradle' }); } }
        k = damp(k, 0, 9, dt); flash.material.uniforms.k.value = k; let near = 0; for (const t of B.touches) near = Math.max(near, t.near ?? 0);
        balls.forEach((o, i) => { let nr = 0; for (const t of B.touches) if (t.near > .05) nr = Math.max(nr, t.near * Math.exp(-(((local(t.p).x - o.x0) / .016) ** 2))); o.lit = damp(o.lit, 0, 5, dt); o.off = damp(o.off, nr, 14, dt); o.hm.uniforms.k.value = .10 + o.lit * 1.4 + o.off * .8 + Math.abs(o.v) * .02;
          const x = o.x0 + E * (i - 2) * .013 + L * Math.sin(o.a), y = TOP - L * Math.cos(o.a) + E * (i % 2 ? .012 : -.008), sx = o.x0 + E * (i - 2) * .008; o.g.position.set(x, y, 0); o.g.rotation.z = o.a;
          o.w.forEach((w, s) => { p.set(x - Math.sin(o.a) * R, y + Math.cos(o.a) * R, 0); q.set(sx, TOP + E * .012, rails[s].position.z); d.copy(q).sub(p); w.scale.y = d.length(); w.position.copy(p).addScaledVector(d, .5); w.quaternion.setFromUnitVectors(UP, d.normalize()); }); });
        for (const r of rails) { r.position.z = r.userData.s * (FZ + E * .022); r.position.y = E * .012; } base.position.y = -.072 - E * .020; root.scale.setScalar(1 - .12 * clamp(E, 0, 1));
        em[0].power = .12 + k * .8 + near * .1; em[0].pos.copy(flash.position).applyQuaternion(rig.quaternion);
      },
      poke(t) { const i = t ? pick(local(t.p).x) : 0; launch(i, 7.2); rock.kick(6); k = 1; flash.position.set(balls[i].x0, TOP - L, R); }, clap() { balls[0].v = balls[1].v = -7; balls[3].v = balls[4].v = 7; k = 1; rock.kick(8); },
      wave(w) { launch((w?.x ?? 1) > 0 ? 3 : 1, 6); }, throw() { launch(1, 6); }, release() { grips.clear(); }, snap() { ap.kick(-6); balls[0].v = -7; balls[4].v = 7; }, beat(x) { if (x > .5) launch(0, 3 + 3 * x); }, bounce(h) { rock.kick(h * 8); launch(1, 4 + h * 2); },
      dispose() { freeAll(root); } };
  },
};
