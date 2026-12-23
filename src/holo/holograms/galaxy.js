// A spiral galaxy. Stars ride slightly tilted ellipses whose tilt grows with radius, so the arms are true density waves: stars
// pass through them, the arms stay. A finger stirs a wake into the disc, a pinch pulls it into the core until it flashes.
import * as THREE from 'three';
import { Spring, damp, clamp } from '../kit/common.js';
const R = .125, G = 48, N = 62000, DUST = 1500, HAZE = 1100;
const rnd = (s => () => ((s = Math.imul(s ^ s >>> 15, 2246822519) + 0x9e3779b9 | 0) >>> 0) / 4294967296)(77);
const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd() * .9999)) * Math.cos(6.2832 * rnd());
const VERT = `
attribute vec4 a; attribute vec4 c; // a: orbit radius (0..1), phase, height, size   c: colour, kind
uniform float uT, uSpin, uFall, uPx, uFlash, uGlow, uStr; uniform vec3 uAx; uniform sampler2D uF; varying vec4 vC; varying float vK;
vec3 orbit(float r,float ph,float h){
  float w=.95/(r+.12), th=ph+uSpin*w, e=.80+.16*smoothstep(.25,.0,r)+.10*smoothstep(.7,1.,r), tilt=-r*5.6+2.9*log(r+.18)+uSpin*.55;
  vec2 q=vec2(cos(th)*r,sin(th)*r*e); float s=sin(tilt),k=cos(tilt); return vec3(k*q.x-s*q.y,h,s*q.x+k*q.y); }
void main(){
  float r=a.x*mix(1.,.04+.1*fract(a.y*7.3),uFall); vec3 p=orbit(max(r,.004),a.y+uFall*uFall*9.*(1.2-a.x),a.z*(1.-.8*uFall))*${R.toFixed(3)};
  vec4 f=texture2D(uF,p.xz/${(R * 2.4).toFixed(4)}+.5); p+=f.xyz; p+=uAx*dot(p,uAx)*uStr; p-= (p-uAx*dot(p,uAx))*uStr*.35;
  float heat=clamp(f.w*3.,0.,2.); vec4 mv=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*mv;
  float tw=.82+.18*sin(uT*(2.+5.*fract(a.y*13.1))+a.y*40.); vK=c.a;
  float px=a.w*uPx/-mv.z; gl_PointSize=c.a<.5?max(px,1.35):px; float dim=c.a<.5?min(1.,px*px/1.82):1.;
  vC=vec4(c.rgb*dim*(c.a<.5?tw:1.)*(uGlow+heat*1.4+uFlash*exp(-a.x*3.)*7.),1.); }`;
const FRAG = `varying vec4 vC; varying float vK; void main(){ vec2 q=gl_PointCoord*2.-1.; float d=dot(q,q); if(d>1.) discard;
  if(vK<.5){ gl_FragColor=vec4(vC.rgb*(exp(-d*3.2)-.04),0.); } else if(vK<1.5){ float a=exp(-d*2.6)-.074; gl_FragColor=vec4(vC.rgb*a*.05,a*.035); }
  else { float a=(exp(-d*2.4)-.09)*.055; gl_FragColor=vec4(vec3(.03,.012,.006)*a,a); } }`;
export default {
  id: 'galaxy', name: 'Tiny galaxy', family: 'energy', blurb: 'Stir it, spin it, pinch it into a flash', color: 0xbcd0ff, radius: R, body: 'float', hover: .15,
  create(ctx, body) {
    const n = N + HAZE + DUST, a = new Float32Array(n * 4), c = new Float32Array(n * 4); let i = 0;
    const put = (r, ph, h, s, col, k) => { a.set([r, ph, h, s], i * 4); c.set([...col, k], i * 4); i++; };
    const arm = (r, spread) => { const m = rnd() < .5 ? 0 : Math.PI; return m + gauss() * spread; };
    for (let k = 0; k < HAZE; k++) { const r = .1 + .85 * Math.pow(rnd(), .8), pink = rnd() < .13; put(r, arm(r, .55), gauss() * .008, pink ? .010 : .026, pink ? [1.5, .22, .42] : r < .3 ? [1, .66, .38] : [.32, .5, 1.05], 1); }
    for (let k = 0; k < N; k++) {
      const bulge = rnd() < .26; let r, h, col, s = .00042 + .0005 * Math.pow(rnd(), 9); const m = Math.pow(rnd(), 5);
      if (bulge) { r = Math.min(.9, Math.abs(gauss()) * .11 + .004); h = gauss() * .055 * Math.exp(-r * 4); col = [1, .68 + rnd() * .1, .40 + rnd() * .12]; }
      else { r = clamp(-.33 * Math.log(1 - rnd() * .96), .03, 1.05); h = gauss() * (.012 + .012 * r); const y = rnd(); col = y < .55 ? [1, .8, .62] : y < .93 ? [.62, .76, 1] : [.5, .66, 1]; if (y > .93) s *= 1.7; }
      const b = (.22 + 3 * m) * (bulge ? .55 : 1); put(r, bulge ? rnd() * 6.2832 : rnd() < .5 ? rnd() * 6.2832 : arm(r, .75), h, s * (1 + m), col.map(v => v * b), 0);
    }
    for (let k = 0; k < DUST; k++) { const r = .16 + .6 * rnd(); put(r, arm(r, .22) + .42, gauss() * .003, .006 + .008 * rnd(), [0, 0, 0], 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('a', new THREE.BufferAttribute(a, 4)); g.setAttribute('c', new THREE.BufferAttribute(c, 4));
    const F = new Float32Array(G * G * 4), V = new Float32Array(G * G * 3), tex = new THREE.DataTexture(F, G, G, THREE.RGBAFormat, THREE.FloatType); tex.minFilter = tex.magFilter = THREE.LinearFilter;
    const u = { uT: { value: 0 }, uSpin: { value: 0 }, uFall: { value: 0 }, uPx: { value: 1000 }, uFlash: { value: 0 }, uGlow: { value: 1 }, uStr: { value: 0 }, uAx: { value: new THREE.Vector3(1, 0, 0) }, uF: { value: tex } };
    const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: u, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor });
    const pts = new THREE.Points(g, mat); pts.frustumCulled = false; const tilt = new THREE.Group(); tilt.rotation.set(.42, 0, .16); tilt.add(pts); const obj = new THREE.Group(); obj.add(tilt);
    const core = { pos: new THREE.Vector3(), color: new THREE.Color(1, .74, .5), power: .5 }, halo = { pos: new THREE.Vector3(0, -.01, 0), color: new THREE.Color(.45, .6, 1), power: .35, radius: .1 };
    const fall = new Spring(1.5, .55), str = new Spring(2.4, .28), S = G / (R * 2.4), p = new THREE.Vector3(), v = new THREE.Vector3(), inv = new THREE.Quaternion(); let speed = .16, flash = 0, charged = 0, calm = true;
    const stir = (x, y, z, vx, vy, vz, r, push) => { const cx = x * S + G / 2, cz = z * S + G / 2, w = Math.max(2, r * S), k = Math.ceil(w * 2.2); if (Math.abs(y) > .05) return; const hy = Math.exp(-y * y / .0006);
      for (let j = Math.max(0, cz - k | 0); j < Math.min(G, cz + k); j++) for (let q = Math.max(0, cx - k | 0); q < Math.min(G, cx + k); q++) { const dx = q + .5 - cx, dz = j + .5 - cz, d2 = (dx * dx + dz * dz) / (w * w), e = Math.exp(-d2) * hy, m = (j * G + q) * 3, l = Math.hypot(dx, dz) || 1; V[m] += (vx * .5 + dx / l * push) * e; V[m + 1] += vy * .4 * e; V[m + 2] += (vz * .5 + dz / l * push) * e; F[(j * G + q) * 4 + 3] = Math.min(1, F[(j * G + q) * 4 + 3] + e * .12); } calm = false; };
    return { object: obj, emitters: [core, halo],
      update(ctx, b) {
        const dt = ctx.dt; inv.copy(tilt.quaternion).invert(); u.uPx.value = ctx.camera.projectionMatrix.elements[5] * (ctx.settings.outH || 1080) * .5 * b.scale;
        for (const t of b.touches) if ((t.near ?? 0) > .3 || t.depth > 0) { p.copy(t.p).applyQuaternion(inv); v.copy(t.v).applyQuaternion(inv); stir(p.x, p.y, p.z, v.x, v.y, v.z, Math.max(t.r, .010), t.depth > 0 ? .10 : .02); }
        if (!calm) { let e = 0; const kf = Math.min(1, dt * 60); for (let m = 0; m < G * G; m++) { for (let k = 0; k < 3; k++) { const x = m * 3 + k, y = m * 4 + k; V[x] += (-F[y] * 26 - V[x] * 3.1) * dt; F[y] = clamp(F[y] + V[x] * dt, -.05, .05); e += Math.abs(V[x]); } F[m * 4 + 3] *= 1 - .025 * kf; } if (e < .01) { calm = true; } tex.needsUpdate = true; }
        const pinch = b.held && b.held.mode !== 'cup' && b.held.mode !== 'two'; charged = pinch ? Math.min(1, charged + dt * .9) : charged;
        if (!pinch && charged > .15) { flash = charged * 1.6; speed += charged * 1.8; charged = 0; fall.kick(-3); ctx.sound.play('flash', { gain: .8, pos: b.pos, id: 'galaxy' }); for (let m = 0; m < G * G; m++) { const x = (m % G + .5 - G / 2) / S, z = ((m / G | 0) + .5 - G / 2) / S, l = Math.hypot(x, z) + .01; V[m * 3] += x / l * .55 * Math.exp(-l * 14); V[m * 3 + 2] += z / l * .55 * Math.exp(-l * 14); } calm = false; }
        u.uFall.value = clamp(fall.to(charged * .92, dt), -.12, .97); flash = damp(flash, 0, 2.4, dt); u.uFlash.value = flash + u.uFall.value * .5;
        u.uStr.value = str.to(b.stretch.amount * .9, dt); if (b.stretch.amount > .01) u.uAx.value.copy(b.stretch.axis).applyQuaternion(inv).normalize();
        speed = damp(speed, (.10 + .16 * b.energy) * (1 - .6 * b.mood.asleep), .6, dt); u.uSpin.value += speed * dt; u.uT.value = ctx.t; u.uGlow.value = .75 + .5 * b.energy + ctx.audio.bass * .6 - .3 * b.mood.asleep;
        core.power = (.45 + flash * 3 + u.uFall.value * .7) * u.uGlow.value; halo.power = .35 * u.uGlow.value;
      },
      poke(t) { if (!t) return; p.copy(t.p).applyQuaternion(inv); for (let k = 0; k < 6; k++) stir(p.x, 0, p.z, 0, .05, 0, .02, .05); speed += .5; }, spin(w) { speed += (w?.length?.() ?? 1) * .25; }, wave() { speed += .8; }, clap() { flash = 1; speed += 1; }, throw() { speed += 1.4; }, snap() { str.kick(-3); }, beat(k) { flash = Math.max(flash, k * .35); },
      dispose() { g.dispose(); mat.dispose(); tex.dispose(); } };
  },
};
