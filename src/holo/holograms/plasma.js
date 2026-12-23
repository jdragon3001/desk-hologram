// Plasma globe. Filaments run from a hot electrode to the glass, rise on their own heat, fork near the wall, and gather under
// a finger: the nearer the hand, the more of them join it and the thicker the arc, as the current finds the easier way out.
import * as THREE from 'three';
import { Spring, damp, clamp } from '../kit/common.js';
const R = .098, C = .013, ARCS = 15, P = 26, FORK = 3, FP = 9, SEG = ARCS * (P - 1) + ARCS * FORK * (FP - 1);
const V = () => new THREE.Vector3(), wob = (s, t) => Math.sin(t + s) * .5 + Math.sin(t * 2.3 + s * 2.7) * .27 + Math.sin(t * 5.1 + s * 4.9) * .15;
const VERT = `attribute vec3 b; attribute vec4 m; varying vec2 q; varying vec2 k; uniform float uMin;
void main(){ vec4 A=modelViewMatrix*vec4(position,1.), B=modelViewMatrix*vec4(b,1.); vec3 d=B.xyz-A.xyz; vec3 s=normalize(cross(d,A.xyz)+1e-9); vec3 c=mix(A.xyz,B.xyz,m.y); float w=max(m.z,uMin*-c.z); q=vec2(m.x,m.y); k=vec2(m.w,m.z/w); gl_Position=projectionMatrix*vec4(c+s*m.x*w,1.); }`;
const FRAG = `varying vec2 q; varying vec2 k; void main(){ float d=abs(q.x); float core=exp(-d*d*150.), mid=exp(-d*d*22.), halo=exp(-d*d*5.)-.0067; gl_FragColor=vec4((vec3(1.,.82,.92)*core*3.2+vec3(1.,.30,.62)*mid*.55+vec3(.26,.16,1.)*halo*.16)*k.x*k.y, 0.); }`;
const GV = `varying vec3 n,v,l; void main(){ vec4 p=modelViewMatrix*vec4(position,1.); n=normalize(normalMatrix*normal); v=normalize(-p.xyz); l=position; gl_Position=projectionMatrix*p; }`;
const GF = `varying vec3 n,v,l; uniform vec4 uS[8]; uniform float uK; void main(){ vec3 N=normalize(n)*(gl_FrontFacing?1.:-1.); float f=1.-abs(dot(N,normalize(v))); float rim=pow(f,3.2);
 vec3 c=vec3(.42,.34,.75)*rim*.20*(.6+uK); float a=.03+rim*.30; if(gl_FrontFacing){ vec3 h=normalize(normalize(v)+normalize(vec3(-.5,.8,.35))); float s=pow(max(dot(N,h),0.),420.)*1.6+pow(max(dot(N,h),0.),40.)*.045; h=normalize(normalize(v)+normalize(vec3(.8,.35,.2))); s+=pow(max(dot(N,h),0.),260.)*.5; c+=s; a+=s*.4; }
 for(int i=0;i<8;i++){ float d=distance(normalize(l),uS[i].xyz); c+=uS[i].w*(vec3(1.,.45,.75)*exp(-d*d*260.)*1.1+vec3(.35,.2,1.)*exp(-d*d*34.)*.22); }
 gl_FragColor=vec4(c,a*(gl_FrontFacing?1.:.5)); }`;
export default {
  id: 'plasma', name: 'Plasma globe', family: 'energy', blurb: 'Lightning reaches for your fingertip', color: 0xd070ff, radius: R, body: 'float', hover: .15,
  create(ctx) {
    const obj = new THREE.Group(), g = new THREE.BufferGeometry(), n = SEG * 4, a = new Float32Array(n * 3), b = new Float32Array(n * 3), m = new Float32Array(n * 4), idx = new Uint32Array(SEG * 6);
    for (let i = 0; i < SEG; i++) { for (let k = 0; k < 4; k++) { m[(i * 4 + k) * 4] = k & 1 ? 1 : -1; m[(i * 4 + k) * 4 + 1] = k >> 1; } idx.set([0, 1, 2, 2, 1, 3].map(x => x + i * 4), i * 6); }
    const at = (d, s) => { const x = new THREE.BufferAttribute(d, s); x.setUsage(THREE.DynamicDrawUsage); return x; }; g.setAttribute('position', at(a, 3)); g.setAttribute('b', at(b, 3)); g.setAttribute('m', at(m, 4)); g.setIndex(new THREE.BufferAttribute(idx, 1));
    const add = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, side: THREE.DoubleSide };
    const lines = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: { uMin: { value: .0022 } }, ...add })); lines.frustumCulled = false; lines.renderOrder = 2;
    const spots = Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, 0, 0)), glassU = { uS: { value: spots }, uK: { value: .5 } }, sg = new THREE.SphereGeometry(R, 96, 64);
    const back = new THREE.Mesh(sg, new THREE.ShaderMaterial({ vertexShader: GV, fragmentShader: GF, uniforms: glassU, ...add, side: THREE.BackSide })), front = new THREE.Mesh(sg, new THREE.ShaderMaterial({ vertexShader: GV, fragmentShader: GF, uniforms: glassU, ...add, side: THREE.FrontSide })); back.renderOrder = 1; front.renderOrder = 3;
    const eg = new THREE.SphereGeometry(C, 32, 24), ball = new THREE.Mesh(eg, new THREE.ShaderMaterial({ vertexShader: GV, fragmentShader: 'varying vec3 n,v,l; uniform float uK; void main(){ float f=dot(normalize(n),normalize(v)); gl_FragColor=vec4(vec3(.05,.035,.06)+vec3(1.,.5,.8)*(pow(1.-f,2.)*1.6+.25)*uK,1.); }', uniforms: glassU }));
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(.0028, .0040, R - C * .6, 20, 1, true).translate(0, -(R + C * .6) / 2 + .001, 0), new THREE.ShaderMaterial({ vertexShader: GV, fragmentShader: 'varying vec3 n,v,l; uniform float uK; void main(){ float f=dot(normalize(n),normalize(v)); float h=smoothstep(-.07,-.01,l.y); gl_FragColor=vec4(vec3(.012,.010,.014)+vec3(.55,.28,.6)*pow(1.-f,3.)*.35+vec3(1.,.4,.8)*h*h*.12*uK,1.); }', uniforms: glassU })); obj.add(back, stem, ball, lines, front);
    const arcs = Array.from({ length: ARCS }, (_, i) => { const d = V().randomDirection(); return { d, s: Math.random() * 100, u: V(), w: V(), pull: 0, t: V().copy(d), i: 1, life: Math.random() * 6 }; });
    const pt = Array.from({ length: P }, V), fk = Array.from({ length: FP }, V), t1 = V(), t2 = V(), col = new THREE.Color(.95, .42, .95), em = [{ pos: V(), color: col, power: .5, radius: .05 }, { pos: V(), color: new THREE.Color(1, .45, .8), power: 0, radius: .02 }], jolt = new Spring(5, .25), squash = new Spring(3, .3); let seg = 0, storm = 0, hum = null;
    const line = (A, B, w, l) => { for (let k = 0; k < 4; k++) { const j = seg * 4 + k; a[j * 3] = A.x; a[j * 3 + 1] = A.y; a[j * 3 + 2] = A.z; b[j * 3] = B.x; b[j * 3 + 1] = B.y; b[j * 3 + 2] = B.z; m[j * 4 + 2] = w; m[j * 4 + 3] = l; } seg++; };
    return { object: obj, emitters: em,
      update(ctx, B) {
        const dt = ctx.dt, T = ctx.t; storm = damp(storm, 0, 1.3, dt); const live = clamp(B.energy * 1.25 + storm, .12, 2) * (1 - .7 * B.mood.asleep); seg = 0; let ti = 0, near = 0;
        const ts = B.touches.filter(t => (t.near ?? 0) > .02 || t.depth > 0); for (const s of spots) s.w = damp(s.w, 0, 14, dt);
        const J = jolt.to(0, dt) ; let gather = 0; em[1].pos.set(0, 0, 0);
        for (let i = 0; i < ARCS; i++) { const A = arcs[i]; A.life -= dt * (.5 + live); let t = null; if (ts.length) { let best = -9; for (const q of ts) { t1.copy(q.p).normalize(); const near01 = clamp(q.depth > 0 ? 1 : q.near, 0, 1), sc = t1.dot(A.d) + near01 * 2.6 - 1.6 - (i / ARCS) * .9; if (sc > best) { best = sc; t = q; } } if (best < 0) t = null; }
          const want = t ? clamp(t.depth > 0 ? 1 : t.near, 0, 1) : 0; A.pull = damp(A.pull, want, t ? 14 : 4, dt); if (t) { A.t.copy(t.p).normalize(); near = Math.max(near, want); gather++; }
          if (A.life < 0 && A.pull < .2) { A.life = 1.5 + Math.random() * 5; A.i = 0; A.d.randomDirection(); if (A.d.y < -.75) A.d.y *= -1; } A.i = damp(A.i, 1, 10, dt);
          t2.set(wob(A.s, T * .9), .32 + wob(A.s + 9, T * .8), wob(A.s + 21, T * .85)).multiplyScalar(.9 * dt * (1 + live)); A.d.add(t2); for (const o of arcs) if (o !== A && A.pull < .3) { const c = o.d.dot(A.d); if (c > .82) A.d.addScaledVector(o.d, -.8 * dt * c); } A.d.normalize(); if (A.pull > .02) A.d.lerp(A.t, 1 - Math.exp(-A.pull * 16 * dt)).normalize();
          const L = R * .985, bend = .16 * (1 - .45 * A.pull) * (1 + J), str = A.i * live * (1 + A.pull * 1.5) * (.8 + .2 * Math.sin(T * 47 + i * 9)), w0 = .0042 * (1 + A.pull * .9); A.u.set(A.d.y, A.d.z, -A.d.x).cross(A.d).normalize(); A.w.crossVectors(A.d, A.u);
          for (let k = 0; k < P; k++) { const f = k / (P - 1), r = C * .8 + (L - C * .8) * f, e = Math.sin(f * Math.PI * .92) * bend * R, ph = f * 3.9 - T * 1.7; pt[k].copy(A.d).multiplyScalar(r).addScaledVector(A.u, e * wob(A.s, ph) * 1.6).addScaledVector(A.w, e * wob(A.s + 50, ph) * 1.6); pt[k].y += Math.sin(f * Math.PI) * R * .10 * (1 - A.pull); }
          pt[P - 1].setLength(L); for (let k = 1; k < P; k++) line(pt[k - 1], pt[k], w0 * (1.25 - .55 * k / P), str * (1.15 - .45 * k / P));
          for (let q = 0; q < FORK; q++) { const k0 = 11 + q * 4 + ((A.s * 7 | 0) % 3), an = A.s * 5 + q * 2.4 + Math.sin(T * .7 + q) * .8, sp = (.32 + .14 * Math.sin(T * 1.3 + A.s + q * 2)) * (1 - .55 * A.pull); t1.copy(A.d).addScaledVector(A.u, Math.cos(an) * sp).addScaledVector(A.w, Math.sin(an) * sp).normalize().multiplyScalar(L);
            for (let k = 0; k < FP; k++) { const f = k / (FP - 1), e = Math.sin(f * Math.PI) * .07 * R; fk[k].lerpVectors(pt[Math.min(P - 1, k0)], t1, f).addScaledVector(A.u, e * wob(A.s + q * 5, f * 6 - T * 4)).addScaledVector(A.w, e * wob(A.s + q * 5 + 30, f * 6 - T * 4)); if (k) line(fk[k - 1], fk[k], w0 * .55 * (1.1 - .6 * f), str * .42 * (1 - .5 * f)); } }
          if (ti < 8 && (A.pull > .3 || i % 3 === 0)) { const s = spots[ti++]; s.x = A.d.x; s.y = A.d.y; s.z = A.d.z; s.w = Math.max(s.w, str * (.22 + A.pull * .6)); } if (A.pull > .3) em[1].pos.addScaledVector(A.d, R); }
        if (gather) em[1].pos.setLength(R); em[1].power = damp(em[1].power, near * .5 * live, 12, dt); em[0].power = (.3 + .25 * live) * (.93 + .07 * Math.sin(T * 41)); glassU.uK.value = live; for (const k of ['position', 'b', 'm']) g.attributes[k].needsUpdate = true;
        const q = squash.to(B.stretch.amount, dt); obj.scale.set(1 + q * .35, 1 - q * .15, 1 - q * .15); if (B.stretch.amount > .02) obj.quaternion.setFromUnitVectors(t1.set(1, 0, 0), t2.copy(B.stretch.axis).normalize());
      },
      poke(t) { storm = Math.max(storm, .6); jolt.kick(9); }, clap() { storm = 1.5; jolt.kick(22); for (const A of arcs) A.life = 0; }, wave() { storm = 1; jolt.kick(14); }, throw() { storm = 1.2; }, snap() { squash.kick(-4); storm = 1; }, beat(k) { storm = Math.max(storm, k * .5); }, bounce(h) { storm = Math.max(storm, h * .5); jolt.kick(h * 10); },
      dispose() { obj.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); } };
  },
};
