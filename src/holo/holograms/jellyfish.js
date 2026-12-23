// A mauve stinger (Pelagia) swimming in air. The bell contracts in a wave from crown to rim, each beat really pushes it, and
// tentacles are ropes in thick water that wind round a finger. Poke the bell: it clenches and jets away.
import * as THREE from 'three';
import { damp, clamp, Spring, touchUniforms, GLSL_TOUCH, GLSL_NOISE } from '../kit/common.js';
const R = .058, NT = 26, NA = 5, K = 26, N = NT + NA, HIST = 40;
const BELL = `uniform vec3 uC; uniform vec3 uDent[4]; uniform float uDentA[4];
float cAt(float s){ return s<.5?mix(uC.x,uC.y,s*2.):mix(uC.y,uC.z,s*2.-1.); }
vec3 bell(float s,float a,float inner){ float c=cAt(s), f=s*mix(1.72,1.42,c); float r=${R}*sin(f)*(1.05-.34*c*s*s)*(1.+.035*sin(a*8.)*pow(s,5.)+.02*sin(a*16.+uTime*.7)*pow(s,8.)); float y=${R}*(.86+.24*c)*cos(f)*mix(1.,.80,inner); r*=mix(1.,.90,inner*(1.-s*s)); y-=inner*.004*(1.-s);
 vec3 p=vec3(cos(a)*r,y,sin(a)*r); for(int i=0;i<4;i++){ vec3 d=p-uDent[i]; float q=exp(-dot(d,d)/.0006)*uDentA[i]; p-=normalize(p+vec3(0.,.0001,0.))*q*.020; } return p; }`;
const BV = `attribute vec2 sa; uniform float uInner; varying vec3 vN,vV; varying vec2 vS; varying vec3 vP; varying float vC;
${GLSL_TOUCH}
${BELL}
void main(){ float s=sa.x,a=sa.y,e=.012; vec3 p=bell(s,a,uInner), ds=bell(min(s+e,1.),a,uInner)-bell(max(s-e,0.),a,uInner), da=bell(max(s,.01),a+e,uInner)-bell(max(s,.01),a-e,uInner); vec3 n=normalize(cross(da,ds)); vN=normalize(normalMatrix*n); vec4 mv=modelViewMatrix*vec4(p,1.); vV=normalize(-mv.xyz); vS=vec2(s,a); vP=p; vC=cAt(s); gl_Position=projectionMatrix*mv; }`;
const BF = `uniform float uGlow,uInner,uStart; uniform vec3 uAmb,uKey; varying vec3 vN,vV; varying vec2 vS; varying vec3 vP; varying float vC;
${GLSL_TOUCH}
${GLSL_NOISE}
void main(){ float nv=abs(dot(normalize(vN),normalize(vV))); float s=vS.x,a=vS.y; float thick=min(1./max(nv,.12),5.)-.8; // light path through a thin jelly wall
 float canal=pow(abs(cos(a*8.)),40.*(1.2-s))*smoothstep(.12,.4,s); float sp=0.; { vec3 q=vP*520.; float n=gnoise(q); sp=smoothstep(.28,.52,n)*(1.-uInner); } float rim=smoothstep(.90,.985,s);
 vec3 jelly=mix(vec3(.50,.36,.95),vec3(1.,.34,.55),smoothstep(.1,1.,s)); vec3 c=jelly*(.045+.10*thick*(.45+.35*s)); c+=vec3(1.,.55,.62)*canal*.16*(1.-uInner*.5); c+=vec3(1.,.50,.42)*sp*(.35+.5*vC); c+=vec3(1.,.74,.60)*rim*(.55+.5*vC);
 vec3 L=normalize(vec3(.3,.85,.45)); float spec=pow(max(dot(reflect(-normalize(vV),normalize(vN)),L),0.),60.); c+=(uKey+.25)*spec*(1.-uInner)*.8;
 float wave=exp(-pow((s-uStart*1.6)/.13,2.))*step(0.,uStart)*exp(-uStart*1.6); c+=vec3(.55,.85,1.)*wave*.8; float t=touchAt(vP,.012), rp=max(rippleAt(vP,.12,.010),0.); c+=vec3(.5,.85,1.)*(min(t,1.)*.35+rp*.5);
 c*=uGlow; c+=jelly*uAmb*.12; float al=clamp(.07+.085*thick+sp*.38+rim*.30+canal*.08+t*.2,0.,.9)*(uInner>.5?.6:1.); gl_FragColor=vec4(c,al); }`;
const RV = `attribute vec3 tng; attribute vec3 inf; varying vec2 vU; varying float vK,vG; varying vec3 vP; uniform float uTime; void main(){ vec4 mv=modelViewMatrix*vec4(position,1.); vec3 t=normalize(normalMatrix*tng+1e-6); vec3 sd=normalize(cross(t,normalize(-mv.xyz))); float v=inf.y; float w=inf.z>.5?.0085*sin(3.1416*pow(clamp(v*1.02,0.,1.),.45))*(1.-.5*v):mix(.00115,.00035,v);
 if(inf.z>.5){ w*=1.+.35*sin(v*46.+inf.x*2.+uTime*1.3); mv.xyz+=normalize(-mv.xyz)*.003*sin(v*38.+uTime*1.1)*inf.x; } mv.xyz+=sd*inf.x*w; vU=vec2(inf.x,v); vK=inf.z; vP=position; gl_Position=projectionMatrix*mv; }`;
const RF = `varying vec2 vU; varying float vK; varying vec3 vP; uniform float uGlow,uStart;
${GLSL_TOUCH}
${GLSL_NOISE}
void main(){ float v=vU.y,x=abs(vU.x); float w=exp(-pow((v-(uStart-.35)*1.3)/.10,2.))*step(.2,uStart)*exp(-uStart); float t=touchAt(vP,.010); vec3 c; float al;
 if(vK>.5){ float n=gnoise(vec3(vU.x*3.,v*22.,vK*9.)); float fr=smoothstep(.45,.98,x+.25*n); al=(.10+.30*fr+.10*n)*(1.-smoothstep(.75,1.,v)); c=mix(vec3(1.,.52,.40),vec3(.95,.55,.85),v)*(.22+1.0*fr*fr)*(1.-.5*v); }
 else { float bead=.55+.45*sin(v*150.); al=(1.-x*x)*mix(.8,.25,v); c=mix(vec3(1.,.40,.52),vec3(.62,.50,1.),v)*(.55+.75*bead)*mix(1.,.45,v); }
 c+=vec3(.5,.85,1.)*(w*2.2+t*1.5); al*=smoothstep(1.,.9,v); gl_FragColor=vec4(c*uGlow*al,al*.75); }`;
const GV = `varying vec3 vN,vV; varying vec3 vP; void main(){ vec4 mv=modelViewMatrix*vec4(position,1.); vN=normalize(normalMatrix*normal); vV=normalize(-mv.xyz); vP=position; gl_Position=projectionMatrix*mv; }`;
const GF = `uniform float uGlow,uBeat; varying vec3 vN,vV; varying vec3 vP; void main(){ float n=abs(dot(normalize(vN),normalize(vV))); float r=sin(vP.x*900.)*sin(vP.z*900.)*.15; gl_FragColor=vec4(mix(vec3(1.,.36,.22),vec3(1.,.72,.42),n)*(.55+.5*n+r+.8*uBeat)*uGlow*.9*n,.55*n); }`;
export default {
  id: 'jellyfish', name: 'Jellyfish', family: 'creature', blurb: 'Poke the bell and it jets away', color: 0xe08bd0, radius: .085, body: 'float', hover: .19,
  create(ctx, body) {
    const tu = touchUniforms(), sh = Object.assign({ uC: { value: new THREE.Vector3() }, uDent: { value: Array.from({ length: 4 }, () => new THREE.Vector3(9, 9, 9)) }, uDentA: { value: [0, 0, 0, 0] }, uGlow: { value: 1 }, uStart: { value: -1 }, uAmb: { value: new THREE.Color(.2, .2, .25) }, uKey: { value: new THREE.Color(.6, .5, .4) }, uBeat: { value: 0 } }, tu.uniforms);
    const blend = { transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };
    const grid = new THREE.PlaneGeometry(1, 1, 128, 40), sa = new Float32Array(grid.attributes.position.count * 2); for (let i = 0; i < sa.length / 2; i++) { sa[i * 2] = 1 - grid.attributes.uv.getY(i); sa[i * 2 + 1] = grid.attributes.uv.getX(i) * Math.PI * 2; } grid.setAttribute('sa', new THREE.BufferAttribute(sa, 2));
    const root = new THREE.Group(), mats = [], mk = (geo, vs, fs, extra, order) => { const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ ...blend, vertexShader: vs, fragmentShader: fs, uniforms: { ...sh, ...extra } })); m.frustumCulled = false; m.renderOrder = order; root.add(m); mats.push(m.material); return m; };
    mk(grid, BV, BF, { uInner: { value: 1 } }, 1); const gon = []; const gg = new THREE.TorusGeometry(.0085, .0034, 10, 30); for (let i = 0; i < 4; i++) { const g = mk(gg, GV, GF, {}, 2); gon.push(g); g.rotation.x = Math.PI / 2; }
    // ropes: tentacles from the rim, frilled arms from the middle
    const V = N * K * 2, pos = new Float32Array(V * 3), tan = new Float32Array(V * 3), inf = new Float32Array(V * 3), idx = []; for (let r = 0; r < N; r++) for (let k = 0; k < K; k++) { const o = (r * K + k) * 2; for (let j = 0; j < 2; j++) { inf[(o + j) * 3] = j ? 1 : -1; inf[(o + j) * 3 + 1] = k / (K - 1); inf[(o + j) * 3 + 2] = r >= NT ? 1 : 0; } if (k < K - 1) idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage)); rg.setAttribute('tng', new THREE.BufferAttribute(tan, 3).setUsage(THREE.DynamicDrawUsage)); rg.setAttribute('inf', new THREE.BufferAttribute(inf, 3)); rg.setIndex(idx); mk(rg, RV, RF, {}, 3); mk(grid, BV, BF, { uInner: { value: 0 } }, 4);
    const P = new Float32Array(N * K * 3), Q = new Float32Array(N * K * 3), len = Array.from({ length: N }, (_, r) => (r >= NT ? .085 + .02 * Math.random() : .10 + .075 * Math.random()) / (K - 1)), ang = Array.from({ length: N }, (_, r) => r >= NT ? (r - NT) / NA * 6.283 + .3 : (r + .3 * Math.random()) / NT * 6.283), sd = Array.from({ length: N }, () => Math.random() * 30);
    const hist = new Float32Array(HIST); let hi = 0, ph = Math.random(), clench = 0, start = -1, glow = 1, inited = false; const off = new THREE.Vector3(), ov = new THREE.Vector3(), t1 = new THREE.Vector3(), t2 = new THREE.Vector3(), lean = new THREE.Vector3(), wind = new THREE.Vector3(), bob = new Spring(.7, .5), F = Array.from({ length: 10 }, () => ({ p: new THREE.Vector3(), r: 0 }));
    const at = k => hist[(hi - k + HIST * 4) % HIST], C = s => s < .5 ? sh.uC.value.x + (sh.uC.value.y - sh.uC.value.x) * s * 2 : sh.uC.value.y + (sh.uC.value.z - sh.uC.value.y) * (s * 2 - 1);
    const rim = (s, a, o) => { const c = C(s), f = s * (1.72 - .30 * c), r = R * Math.sin(f) * (1.05 - .34 * c * s * s); return o.set(Math.cos(a) * r, R * (.86 + .24 * c) * Math.cos(f), Math.sin(a) * r); };
    const startle = (dir, k) => { clench = Math.min(1.25, clench + k); if (start < 0 || start > .5) start = 0; ov.addScaledVector(dir, .30 * k); ph = .02; };
    return { object: root, emitters: [{ pos: new THREE.Vector3(), color: new THREE.Color(1, .48, .62), power: .4 }], solids: [],
      update(ctx, B) { const dt = Math.min(ctx.dt, 1 / 30); tu.tick(ctx, B); const T = ctx.t, sl = B.mood.asleep, l = ctx.room?.light;
        // heartbeat of the swim: short clench, long glide; calmer when sleepy
        ph += dt * (.42 + .42 * clamp(B.energy, 0, 1.3) + .7 * B.mood.startled) * (1 - .55 * sl); if (ph > 1) ph -= 1; const beat = ph < .22 ? Math.sin(ph / .22 * Math.PI / 2) : Math.pow(Math.cos((ph - .22) / .78 * Math.PI / 2), 1.6); clench = damp(clench, 0, 2.4, dt); const c = clamp(beat * (.62 - .25 * sl) + clench, 0, 1.25);
        hi = (hi + 1) % HIST; hist[hi] = c; const lag = Math.max(1, Math.round(.05 / Math.max(ctx.dt, .004))); sh.uC.value.set(at(0), at(lag), at(lag * 2)); const push = Math.max(0, (at(0) - at(1)) / dt); ov.y += push * .010; ov.y -= .028 * dt * 6 * (1 - c); ov.addScaledVector(off, -9 * dt); ov.multiplyScalar(Math.exp(-2.1 * dt)); off.addScaledVector(ov, dt).clampLength(0, .055);
        if (start >= 0 && (start += dt) > 2.4) start = -1; sh.uStart.value = start; glow = damp(glow, .62 + .5 * B.energy - .35 * sl + .5 * clench, 5, dt); sh.uGlow.value = glow; sh.uBeat.value = c; if (l) { sh.uAmb.value.copy(l.ambient); sh.uKey.value.copy(l.color); }
        B.dirToLocal(t1.copy(B.vel), wind); lean.lerp(t2.set(clamp(wind.x + ov.x, -.6, .6), 0, clamp(wind.z + ov.z, -.6, .6)), 1 - Math.exp(-3 * dt)); if (B.attention) { B.toLocal(t2.copy(B.attention), t2); lean.addScaledVector(t2.setY(0).clampLength(0, .2), .25 * dt * 3); }
        root.position.copy(off); root.position.y += .032; root.rotation.set(lean.z * .9 + .05 * Math.sin(T * .37), root.rotation.y + dt * .10, -lean.x * .9 + .05 * Math.sin(T * .31 + 2)); root.updateMatrix(); const inv = t => t.sub(root.position).applyQuaternion(t2q.copy(root.quaternion).invert());
        const st = B.stretch.amount; root.scale.set(1 - .12 * st, 1 + .25 * st, 1 - .12 * st);
        // touches in jelly space
        let nf = 0; for (const t of B.touches) if (nf < 10) { inv(F[nf].p.copy(t.p)); F[nf].r = t.r; nf++; } const dn = sh.uDent.value, da = sh.uDentA.value; for (let i = 0; i < 4; i++) { const on = i < nf && F[i].p.y > -.01 && F[i].p.length() < R * 1.35; if (on) dn[i].copy(F[i].p); da[i] = damp(da[i], on ? 1 : 0, on ? 25 : 7, dt); } for (let i = 0; i < sh.uTN.value; i++) { const w = sh.uT.value[i]; inv(t1.set(w.x, w.y, w.z)); w.x = t1.x; w.y = t1.y; w.z = t1.z; }
        gon.forEach((g, i) => { const a = i * Math.PI / 2 + .78; g.position.set(Math.cos(a) * .0165, R * .47 + .004 * c, Math.sin(a) * .0165); g.scale.setScalar(1 - .10 * c); });
        inv(t1.copy(wind).add(ov).multiplyScalar(1).add(root.position)); const wx = -t1.x, wy = -t1.y, wz = -t1.z, dr = Math.exp(-2.6 * dt);
        for (let r = 0; r < N; r++) { const arm = r >= NT, o = r * K * 3, L = len[r]; if (arm) t1.set(Math.cos(ang[r]) * .009, R * .30, Math.sin(ang[r]) * .009); else rim(.985, ang[r], t1); if (!inited) for (let k = 0; k < K; k++) { P[o + k * 3] = Q[o + k * 3] = t1.x * (1 + k * .012); P[o + k * 3 + 1] = Q[o + k * 3 + 1] = t1.y - k * L; P[o + k * 3 + 2] = Q[o + k * 3 + 2] = t1.z * (1 + k * .012); }
          P[o] = t1.x; P[o + 1] = t1.y; P[o + 2] = t1.z; for (let k = 1; k < K; k++) { const i = o + k * 3, v = k / K, x = P[i], y = P[i + 1], z = P[i + 2]; let vx = (x - Q[i]) * dr, vy = (y - Q[i + 1]) * dr, vz = (z - Q[i + 2]) * dr; Q[i] = x; Q[i + 1] = y; Q[i + 2] = z; const w = T * .8 + sd[r] * .15 - v * 5;
            let ax = .055 * Math.sin(w + y * 30) + wx * 1.7 * v, ay = -.115 + wy * 1.5 * v - push * .035 * (1 - v), az = .055 * Math.cos(w * .83 + x * 30 + 1) + wz * 1.7 * v; const rr = Math.hypot(x, z) + 1e-4, sp = (arm ? .012 : .05) * (1 - c * .8); ax += x / rr * sp; az += z / rr * sp;
            // a finger in the water: ropes are drawn to it, slide round it, never through it
            for (let f = 0; f < nf; f++) { const dx = x - F[f].p.x, dy = y - F[f].p.y, dz = z - F[f].p.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-5, g = d - F[f].r; if (g < .035) { const q = 1 - g / .035, u = 1 / d; ax += (-dx * u * .9 - dz * u * 1.5) * q; ay += -dy * u * .7 * q; az += (-dz * u * .9 + dx * u * 1.5) * q; } if (g < .001) { const h = (.001 - g) / d; vx += dx * h; vy += dy * h; vz += dz * h; } }
            P[i] = x + vx + ax * dt * dt * 2; P[i + 1] = y + vy + ay * dt * dt * 2; P[i + 2] = z + vz + az * dt * dt * 2; }
          for (let it = 0; it < 3; it++) for (let k = 1; k < K; k++) { const i = o + k * 3, j = i - 3, dx = P[i] - P[j], dy = P[i + 1] - P[j + 1], dz = P[i + 2] - P[j + 2], d = Math.hypot(dx, dy, dz) + 1e-6, e = (d - L) / d, a = k === 1 ? 0 : .35, b = 1 - a; P[j] += dx * e * a; P[j + 1] += dy * e * a; P[j + 2] += dz * e * a; P[i] -= dx * e * b; P[i + 1] -= dy * e * b; P[i + 2] -= dz * e * b; }
          { const top = t1.y + .002; for (let k = 1; k < K; k++) { const i = o + k * 3 + 1, m = top - k * .0004; if (P[i] > m) { P[i] = m; Q[i] = Math.max(Q[i], m); } } } // ropes never climb back over the bell
          for (let k = 0; k < K; k++) { const i = o + k * 3, a = o + Math.max(k - 1, 0) * 3, b = o + Math.min(k + 1, K - 1) * 3, q = (r * K + k) * 6; for (let j = 0; j < 3; j++) { pos[q + j] = pos[q + 3 + j] = P[i + j]; tan[q + j] = tan[q + 3 + j] = P[b + j] - P[a + j]; } } }
        inited = true; rg.attributes.position.needsUpdate = rg.attributes.tng.needsUpdate = true; this.emitters[0].pos.copy(root.position); this.emitters[0].power = .16 + .30 * glow; },
      poke(t) { if (t) { tu.ripple(t.p); t1.copy(root.position).sub(t.p).normalize(); startle(t1, .8); } else startle(t1.set(0, 1, 0), .8); }, clap() { startle(t1.set(0, 1, 0), 1.1); }, wave(d) { startle(d?.isVector3 ? t1.copy(d).normalize() : t1.set(0, 1, 0), .8); }, throw() { clench = .8; start = 0; }, snap() { startle(t1.set(0, 1, 0), 1); }, beat(k) { clench = Math.max(clench, k * .45); }, bounce(h) { clench = Math.max(clench, h * .7); },
      dispose() { grid.dispose(); rg.dispose(); gg.dispose(); for (const m of mats) m.dispose(); } };
  },
};
const t2q = new THREE.Quaternion();
