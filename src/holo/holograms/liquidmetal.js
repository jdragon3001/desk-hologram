// A drop of mercury that hangs in the air. Metaballs held together by surface tension, traced in the fragment shader, mirroring
// the real room picture. A finger that touches it pulls out a bridge, which thins, necks and snaps back with a ripple.
import * as THREE from 'three';
import { damp, clamp } from '../kit/common.js';
const R = .10, N = 12, E = 0.150;
const VERT = `varying vec3 p; void main(){ p=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`;
const FRAG = `
uniform vec4 uB[${N}]; uniform vec4 uF[4]; uniform vec3 uEye; uniform mat4 uMV, uPr; uniform sampler2D uRoom; uniform vec2 uRes; uniform float uHas,uT,uLv; uniform vec3 uKey,uAmb,uKeyDir; uniform vec4 uW[3]; varying vec3 p;
float smin(float a,float b,float k){ float h=max(k-abs(a-b),0.)/k; return min(a,b)-h*h*h*k/6.; }
float cap(vec3 q,vec3 a,vec3 b,float ra,float rb,float neck){ vec3 d=b-a; float h=clamp(dot(q-a,d)/max(dot(d,d),1e-8),0.,1.); return length(q-a-d*h)-(mix(ra,rb,h)*mix(1.,mix(1.,neck,4.*h*(1.-h)),1.)); }
float map(vec3 q){ float d=length(q-uB[0].xyz)-uB[0].w; for(int i=1;i<${N};i++) d=smin(d,length(q-uB[i].xyz)-uB[i].w,.040);
 for(int i=0;i<4;i++) if(uF[i].w>.001){ float L=length(uF[i].xyz-uB[0].xyz); d=smin(d,cap(q,uB[0].xyz,uF[i].xyz,.020,.0075,uF[i].w),.026); }
 for(int i=0;i<3;i++) if(uW[i].w>=0.){ float r=distance(q,uW[i].xyz)-uW[i].w*.38; d+=.0034*cos(r*190.)*exp(-r*r*900.)*exp(-uW[i].w*3.2); }
 return d+.0011*sin(q.x*46.+uT*2.1)*sin(q.y*41.-uT*1.7)*sin(q.z*43.+uT*1.9)*uLv; }
vec3 nor(vec3 q){ vec2 e=vec2(.0007,-.0007); return normalize(e.xyy*map(q+e.xyy)+e.yyx*map(q+e.yyx)+e.yxy*map(q+e.yxy)+e.xxx*map(q+e.xxx)); }
// The camera only saw what lies in front of it; that picture stands in for the whole room, folded round and blurred to the sides.
vec3 env(vec3 r){ vec2 a=vec2(atan(r.x,-r.z)/6.2832,asin(clamp(r.y,-1.,1.))/3.1416); vec2 u=vec2(.5+a.x*1.9,.5+a.y*1.25); u=1.-abs(1.-mod(u,2.)); float bl=1.5+4.*smoothstep(.1,.5,abs(a.x)); vec3 c=uHas>.5?textureLod(uRoom,u,bl).rgb:vec3(.03,.025,.04)*(1.+r.y);
 float h=r.y+.10*sin(r.x*3.+1.); float st=smoothstep(.02,.75,h)*.55+smoothstep(-.12,-.6,h)*.10; c=c*1.9*(.45+st)+(vec3(.93,.96,1.)*.75+uAmb)*st; float k=max(dot(r,uKeyDir),0.); c+=uKey*(pow(k,240.)*9.+pow(k,18.)*.35); float s=smoothstep(.86,.95,dot(r,normalize(vec3(-.5,.75,.42)))); float s2=smoothstep(.90,.97,dot(r,normalize(vec3(.75,.35,.55)))); return c+vec3(.95,.98,1.)*(s*1.5+s2*.55); }
void main(){ vec3 ro=uEye, rd=normalize(p-uEye); vec3 m=1./rd, n=m*ro, k=abs(m)*${E.toFixed(3)}; float tN=max(max(-n.x-k.x,-n.y-k.y),-n.z-k.z), tF=min(min(-n.x+k.x,-n.y+k.y),-n.z+k.z); float t=max(tN,0.), d=1., mn=1.; vec3 q, qb=ro;
 for(int i=0;i<72;i++){ q=ro+rd*t; d=map(q); if(d/t<mn){ mn=d/t; qb=q; } if(d<.0002||t>tF) break; t+=d*.86; } float px=1.6/(uPr[1][1]*uRes.y); bool hit=d<.0002; if(!hit&&mn>px) discard; if(!hit) q=qb;
 float cov=hit?1.:1.-smoothstep(0.,px,mn); vec3 N=nor(q), rf=reflect(rd,N); mat3 W=mat3(uMV); float f=pow(1.-max(dot(N,-rd),0.),5.); float ao=clamp(map(q+N*.02)/.02,0.,1.); float self=clamp(map(q+rf*.03)/.03,0.,1.);
 vec3 c=env(normalize(W*rf))*mix(vec3(.80,.81,.84),vec3(1.),f)*mix(.55,1.,ao*self); gl_FragColor=vec4(c*cov,cov); vec4 cp=uPr*uMV*vec4(q,1.); gl_FragDepth=clamp(cp.z/cp.w*.5+.5,0.,1.); }`;
export default {
  id: 'liquidmetal', name: 'Liquid metal', family: 'matter', blurb: 'Draw out a thread until it snaps', color: 0xd8dce6, radius: R, body: 'float', hover: .15,
  create(ctx, body) {
    const v4 = n => Array.from({ length: n }, () => new THREE.Vector4()), u = { uB: { value: v4(N) }, uF: { value: v4(4) }, uW: { value: v4(3).map(v => (v.w = -1, v)) }, uEye: { value: new THREE.Vector3() }, uMV: { value: new THREE.Matrix4() }, uPr: { value: new THREE.Matrix4() }, uRoom: { value: null }, uRes: { value: new THREE.Vector2(1920, 1080) }, uHas: { value: 0 }, uT: { value: 0 }, uLv: { value: 1 }, uKey: { value: new THREE.Color(1, .9, .8) }, uAmb: { value: new THREE.Color(.3, .3, .35) }, uKeyDir: { value: new THREE.Vector3(.3, .8, .5).normalize() } };
    const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: u, transparent: true, side: THREE.BackSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(2 * E, 2 * E, 2 * E), mat); mesh.frustumCulled = false;
    // small mip-mapped copy of the picture: what the metal mirrors
    const rt = new THREE.WebGLRenderTarget(512, 288, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), cs = new THREE.Scene(), cc = new THREE.Camera(), cm = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { t: { value: null } }, vertexShader: 'varying vec2 k; void main(){ k=uv; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: 'uniform sampler2D t; varying vec2 k; void main(){ gl_FragColor=vec4(texture2D(t,k).rgb,1.); }' }), cq = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), cm); cq.frustumCulled = false; cs.add(cq); let copied = -1;
    const b = Array.from({ length: N }, (_, i) => ({ p: new THREE.Vector3().randomDirection().multiplyScalar(i ? .035 : 0), v: new THREE.Vector3(), r: i ? .017 + .013 * Math.random() : .044, s: Math.random() * 60 })), t1 = new THREE.Vector3(), t2 = new THREE.Vector3(), lastV = new THREE.Vector3(), threads = new Map(); let wi = 0;
    const wave = p => u.uW.value[wi++ % 3].set(p.x, p.y, p.z, 0), kick = (k, d) => { for (const o of b) { t1.copy(o.p).normalize(); if (d) t1.lerp(d, .6); o.v.addScaledVector(t1, k * (.6 + Math.random() * .8)); } };
    return { object: mesh, emitters: [{ pos: new THREE.Vector3(), color: new THREE.Color(.8, .85, 1), power: .05 }], solids: [],
      update(ctx, B) {
        const dt = Math.min(ctx.dt, 1 / 30), T = ctx.t, lv = clamp(B.energy, .15, 1.4), drag = Math.exp(-3.0 * dt); t2.copy(B.vel).sub(lastV).clampLength(0, .6); B.dirToLocal(t2, t2); lastV.copy(B.vel);
        for (let i = 0; i < N; i++) { const o = b[i]; if (i) { t1.set(Math.sin(T * .5 + o.s), Math.sin(T * .43 + o.s * 1.7), Math.sin(T * .47 + o.s * 2.9)).multiplyScalar(.027 + .012 * lv); if (B.mood.asleep > .3) { t1.y = -.012; t1.multiplyScalar(1.1); } o.v.addScaledVector(t1.sub(o.p), 34 * dt); } else o.v.addScaledVector(o.p, -120 * dt);
          o.v.addScaledVector(t2, -(i ? .8 : .3)); for (const t of B.touches) { if (!(t.near > .25 || t.depth > 0)) continue; t1.copy(o.p).sub(t.p); const d = t1.length() - o.r - t.r; if (d < .012) o.v.addScaledVector(t1.normalize(), (.012 - d) * 60 * dt * 6).addScaledVector(t.v, .12); }
          if (B.stretch.amount > .01) { const s = i % 2 ? 1 : -1; t1.copy(B.stretch.axis).multiplyScalar(s * Math.min(.085, B.stretch.amount * .09)); o.v.addScaledVector(t1.sub(o.p), 70 * dt * (i ? 1 : .15)); }
          o.v.multiplyScalar(drag); o.p.addScaledVector(o.v, dt).clampLength(0, .098); u.uB.value[i].set(o.p.x, o.p.y, o.p.z, o.r); }
        for (const q of threads.values()) q.on = false; for (const t of B.touches) { let q = threads.get(t.key); if (t.depth > -.004 && t.finger < 5 && !q) threads.set(t.key, q = { p: new THREE.Vector3(), a: 1, broke: false }); if (q) { q.on = true; q.p.copy(t.p); q.d = t.p.length(); } } let k = 0; for (const f of u.uF.value) f.w = 0;
        for (const [key, q] of threads) { const out = clamp((q.d - .055) / .075, 0, 1); if (!q.broke && (!q.on || out >= .97)) { q.broke = true; wave(q.p.clampLength(0, .06)); if (out > .4) { kick(.05); ctx.sound.play('snap', { gain: .3 + out * .5, pitch: 1.3, pos: B.pos, id: 'liquidmetal' }); } } if (q.broke) { q.a = damp(q.a, 0, 16, dt); q.p.multiplyScalar(Math.exp(-9 * dt)); if (q.a < .03) { if (!q.on || q.d < .055) threads.delete(key); continue; } } if (k < 4 && q.d < .145) u.uF.value[k++].set(q.p.x, q.p.y, q.p.z, clamp((1.02 - out) * q.a, .05, 1)); }
        for (const w of u.uW.value) if (w.w >= 0 && (w.w += dt) > 1.6) w.w = -1; u.uT.value = T; u.uLv.value = lv;
        const c = ctx.camera; c.updateMatrixWorld(); mesh.updateWorldMatrix(true, false); u.uEye.value.copy(c.position); mesh.worldToLocal(u.uEye.value); u.uMV.value.multiplyMatrices(c.matrixWorldInverse, mesh.matrixWorld); u.uPr.value.copy(c.projectionMatrix); u.uRes.value.y = ctx.settings.outH || 1080;
        const l = ctx.room?.light; if (l) { u.uKey.value.copy(l.color).multiplyScalar(l.level ?? .4); u.uAmb.value.copy(l.ambient); u.uKeyDir.value.copy(l.dir).transformDirection(c.matrixWorldInverse); }
        if (ctx.frame.tex && copied !== ctx.frame.id) { copied = ctx.frame.id; cm.uniforms.t.value = ctx.frame.tex; const p = ctx.renderer.getRenderTarget(); ctx.renderer.setRenderTarget(rt); ctx.renderer.render(cs, cc); ctx.renderer.setRenderTarget(p); u.uRoom.value = rt.texture; u.uHas.value = 1; }
      },
      poke(t) { if (t) { wave(t.p); t1.copy(t.p).normalize().negate(); kick(.10, t1); } }, clap() { kick(.35); }, wave(d) { kick(.25); }, throw() { kick(.2); }, snap() { kick(-.3); wave(new THREE.Vector3()); }, beat(k) { kick(k * .10); }, bounce(h) { kick(h * .25); },
      dispose() { mesh.geometry.dispose(); mat.dispose(); rt.dispose(); cq.geometry.dispose(); cm.dispose(); } };
  },
};
