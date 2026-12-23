// Music you can hold: 64 rings of frequency grow from the front and travel back through the shape, so you see the last four seconds at once.
// Without music it hums its own quiet tune. A finger presses a dent that the sound has to flow round.
import * as THREE from 'three';
import { damp, clamp, touchUniforms, GLSL_TOUCH } from '../kit/common.js';
import { add } from '../kit/build.js';
const F = 96, H = 64, V = (...a) => new THREE.Vector3(...a);
export default {
  id: 'visualiser', name: 'Sound bloom', family: 'useful', blurb: 'Play music near it and watch it grow', color: 0xff7ad9, radius: .11, body: 'float', hover: .165,
  create(ctx) {
    const data = new Float32Array(F * H), tex = new THREE.DataTexture(data, F, H, THREE.RedFormat, THREE.FloatType); const T = touchUniforms(), u = { ...T.uniforms, tS: { value: tex }, uHead: { value: 0 }, uFrac: { value: 0 }, uLv: { value: 0 }, uBeat: { value: 0 }, uPx: { value: .001 }, uKeyA: { value: new THREE.Color(.3, .3, .3) }, uSt: { value: 0 }, uAx: { value: V(1, 0, 0) } };
    const SEG = 256, g = new THREE.InstancedBufferGeometry(), pos = [], ix = []; for (let i = 0; i <= SEG; i++) pos.push(i / SEG, -1, 0, i / SEG, 1, 0); for (let i = 0; i < SEG; i++) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(ix); g.setAttribute('ring', new THREE.InstancedBufferAttribute(Float32Array.from({ length: H }, (_, i) => i), 1)); g.instanceCount = H;
    const SH = `precision highp sampler2D; uniform sampler2D tS; uniform float uHead,uFrac,uLv,uBeat,uPx,uSt; uniform vec3 uAx; ${''}
${GLSL_TOUCH}
float smp(float a,float r){ float x=abs(a)*${(F - 1).toFixed(1)}; int i=int(x); int row=int(mod(uHead-r+${H * 4}.,${H}.)); float f=fract(x); f=f*f*(3.-2.*f); return mix(texelFetch(tS,ivec2(i,row),0).r,texelFetch(tS,ivec2(min(i+1,${F - 1}),row),0).r,f); }
vec3 at(float s,float r,out float e){ float age=(r+uFrac)/${H}.; float a=s*6.28318; float m=1.-abs(s*2.-1.); e=smp(m,r)*(1.-smoothstep(.75,1.,age)); float th=age*2.75+.16; float R=.030+.052*sin(th*.96)+e*.040*(.35+sin(th)); float z=.078*cos(th)-.004; vec3 p=vec3(sin(a)*R,-cos(a)*R,z); p*=1.+.05*uBeat*exp(-age*7.); p+=uAx*dot(p,uAx)*uSt*.8; for(int i=0;i<uTN;i++){ vec3 d=p-uT[i].xyz; float l=length(d),q=uTV[i].w+.016; p+=d/max(l,1e-4)*max(0.,q-l)*abs(uT[i].w); } float w=rippleAt(p,.24,.016); return p+normalize(p)*w*.008; }`;
    const m = new THREE.ShaderMaterial({ ...add, uniforms: u, side: THREE.DoubleSide, vertexShader: `attribute float ring; ${SH} varying float vE,vY,vA,vS,vT,vF; void main(){ float e,e2; vec3 p=at(position.x,ring,e),q=at(position.x+1./${SEG}.,ring,e2); vec4 a=modelViewMatrix*vec4(p,1.),b=modelViewMatrix*vec4(q,1.); vec2 d=normalize(b.xy/b.z-a.xy/a.z+1e-7); float w=.00045+.0011*e, mn=uPx*-a.z*.65, W=max(w,mn); a.xy+=vec2(-d.y,d.x)*position.y*W; vF=min(1.,w/mn); vE=e; vY=position.y; vA=(ring+uFrac)/${H}.; vS=1.-abs(position.x*2.-1.); vT=touchAt(p,.022); gl_Position=projectionMatrix*a; }`, fragmentShader: `varying float vE,vY,vA,vS,vT,vF; uniform float uLv,uBeat; void main(){ float x=1.-vY*vY; vec3 lo=vec3(1.,.10,.34),mi=vec3(.42,.20,1.),hi=vec3(.10,.80,1.); vec3 c=vS<.45?mix(lo,mi,vS/.45):mix(mi,hi,(vS-.45)/.55); c=mix(c,vec3(1.,.86,.74),clamp(vE*vE*1.1+vT*.7,0.,.9)); float a=x*vF*(1.-smoothstep(.55,1.,vA))*smoothstep(0.,.02,vA); float k=.30+2.3*vE+uBeat*exp(-vA*9.)*1.4+vT*1.6; gl_FragColor=vec4(c*k*a,a*.55); }` });
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.onBeforeRender = (r, s, c) => { u.uPx.value = 2 / ((r.getRenderTarget()?.height ?? 720) * c.projectionMatrix.elements[5]); };
    const smooth = new Float32Array(F), em = [{ pos: V(0, -.03, .05), color: new THREE.Color(1, .2, .45), power: .3, radius: .05 }, { pos: V(0, .04, .05), color: new THREE.Color(.3, .55, 1), power: .2, radius: .05 }]; let head = 0, acc = 0, kick = 0, muffle = 0;
    const tune = [0, 3, 7, 10, 12, 10, 7, 3];
    return { object: mesh, emitters: em,
      update(ctx, B) {
        T.tick(ctx, B); const dt = ctx.dt, a = ctx.audio, t = ctx.t; kick = damp(kick, 0, 5, dt); const press = B.touches.reduce((s, x) => Math.max(s, x.depth > 0 ? 1 : 0), 0); muffle = damp(muffle, press, 6, dt); const step = t * 2.4, n0 = tune[(step | 0) % 8] / 13, env = Math.exp(-(step % 1) * 2.6), bass = Math.exp(-((step / 2) % 1) * 3.2);
        for (let i = 0; i < F; i++) { const f = i / (F - 1); let x; if (a.on && a.bands) { const q = f * 30.99, j = q | 0; x = Math.pow(a.bands[j] + (a.bands[j + 1] - a.bands[j]) * (q - j), 1.5) * 1.15; } else { x = 0; for (let h = 1; h < 5; h++) x += Math.exp(-((f - .22 - n0 * .28 - h * .115) ** 2) / .0007) * env * .62 / h; x += Math.exp(-((f - .05) ** 2) / .003) * bass * .55 + .05 * (1 + Math.sin(f * 30 + t * 2)) * (1 - f); x *= (.55 + .6 * B.energy) * (1 - .8 * B.mood.asleep); } x *= 1 - muffle * smoothstep(.15, .5, f) * .85; x += kick * Math.exp(-((f - .3) ** 2) / .08) * .7; smooth[i] = x > smooth[i] ? damp(smooth[i], x, 34, dt) : damp(smooth[i], x, 9, dt); }
        acc += dt * H / 4; while (acc >= 1) { acc -= 1; head = (head + 1) % H; } for (let i = 0; i < F; i++) data[head * F + i] = smooth[i]; tex.needsUpdate = true; u.uHead.value = head; u.uFrac.value = acc; const lv = smooth.reduce((s, x) => s + x, 0) / F; u.uBeat.value = damp(u.uBeat.value, a.on ? a.beat : bass * .4, 20, dt) + kick * .3; u.uSt.value = B.stretch.amount; u.uAx.value.copy(B.stretch.axis); em[0].power = .15 + smooth[6] * .9; em[1].power = .10 + lv * 1.1;
      },
      poke(t) { kick = 1; if (t) T.ripple(t.p); }, clap() { kick = 2; T.ripple(V()); }, wave() { kick = 1.4; }, snap() { kick = 1.5; T.ripple(V()); }, bounce(k) { kick = k; }, beat(k) { kick = Math.max(kick, k * .4); }, throw() { kick = 1; },
      dispose() { g.dispose(); m.dispose(); tex.dispose(); } };
  },
};
const smoothstep = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
