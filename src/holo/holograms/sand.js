// Sixty-five thousand grains running through an hourglass that isn't there. A finger knocks them loose: loose grains really fall, bounce
// on the desk and lie there a moment before the current lifts them home.
import * as THREE from 'three';
import { damp, clamp, touchUniforms, GLSL_TOUCH, GLSL_NOISE } from '../kit/common.js';
import { simMat, run, swap } from '../kit/gpu.js';
const W = 256, V = (...a) => new THREE.Vector3(...a);
const PATH = `vec4 hh(float i){ uvec4 v=uvec4(uint(i)+1u)*uvec4(1597334673u,3812015801u,2798796415u,1979697957u); v^=v>>15u; v*=2246822519u; v^=v>>13u; v*=3266489917u; v^=v>>16u; return vec4(v)/4294967296.; }
vec3 home(vec4 h,float t,float wide,out float hot){ float p=fract(h.x+t*(.045+.012*h.y)); float y,r,a=h.z*6.2832; if(p<.74){ float q=p/.74; y=mix(.094,-.094,q); float z=abs(y)/.094; r=(.0045+.066*pow(z,1.55))*(1.-.42*pow(h.w,3.))*wide; a+=t*.35+(1.-exp(-(1.-z)*3.2))*sign(-y)*2.6+floor(h.y*5.)*1.2566*.85; hot=exp(-z*z*9.); } else { float q=(p-.74)/.26; y=mix(-.094,.094,q); r=(.074+.010*sin(q*3.1416)*(1.+h.w))*wide; a+=t*.35+q*3.2; hot=0.; } return vec3(cos(a)*r,y,sin(a)*r); }`;
const SIM = `layout(location=0) out vec4 oP; layout(location=1) out vec4 oV; uniform sampler2D tP,tV; uniform float uDt,uT0,uWide,uFloor,uFirst,uLoose; uniform vec3 uAcc,uUp,uSpin,uWind;
${GLSL_TOUCH}
${GLSL_NOISE}
${PATH}
void main(){ ivec2 c=ivec2(gl_FragCoord.xy); float i=float(c.x+c.y*${W}); vec4 h=hh(i); vec4 P=texelFetch(tP,c,0),S=texelFetch(tV,c,0); float hot; vec3 g=home(h,uT0,uWide,hot); if(uFirst>.5){ oP=vec4(g,0.); oV=vec4(0.); return; }
 vec3 p=P.xyz,v=S.xyz; float loose=S.w; // seconds left on its own
 bool jump=distance(P.xyz,g)>.12&&loose<=0.; if(loose<=0.){ float k=mix(46.,7.,smoothstep(0.,.5,P.w)); v+=(g-p)*k*k*.16*uDt; v*=exp(-9.*uDt); P.w=max(0.,P.w-uDt*.6); } else { v-=uUp*2.6*uDt; v*=exp(-.35*uDt); loose-=uDt; if(loose<=0.) P.w=1.; }
 v-=uAcc*uDt*(loose>0.?0.:.22);
 for(int j=0;j<uTN;j++){ if(uT[j].w<=0.) continue; vec3 d=p-uT[j].xyz; float l=length(d),R=uTV[j].w+.0025; if(l<R+.010){ float q=1.-smoothstep(R,R+.010,l); v+=(uTV[j].xyz-v)*q*.35; if(l<R){ p=uT[j].xyz+d/max(l,1e-5)*R; v+=d/max(l,1e-5)*.10; } if(h.y<q*.85) loose=max(loose,.7+1.9*h.w); } }
 float rp=0.; for(int j=0;j<MAX_R;j++) if(uR[j].w>=0.&&uR[j].w<.5){ vec3 d=p-uR[j].xyz; float s=length(d)-uR[j].w*.30; float e=exp(-s*s/.0002); v+=normalize(d+1e-5)*e*1.5*uDt*10.; if(h.z<e*.35*uDt*18.) loose=max(loose,.9+1.6*h.w); }
 if(uLoose>0.&&h.w<uLoose) loose=max(loose,1.2+1.8*h.y);
 v+=curl(p*26.+uT0*.2)*uDt*.05; p+=v*uDt; float y=dot(p,uUp); if(y<uFloor+.0012*h.x){ p+=uUp*(uFloor+.0012*h.x-y); float n=dot(v,uUp); v-=uUp*n; v*=exp(-14.*uDt); if(n<-.15) v+=(normalize(h.xyz-.5)*.12-uUp*n*.24)*h.w; } if(!(dot(p,p)<.25)){ p=g; v=vec3(0.); loose=0.; } oP=vec4(p,P.w); oV=vec4(v,loose); }`;
export default {
  id: 'sand', name: 'Living sand', family: 'matter', blurb: 'Knock it loose and it really falls', color: 0xf2b45a, radius: .10, body: 'float', hover: .15,
  create(ctx) {
    const T = touchUniforms(), S = swap(W, W, { count: 2 }), u = { ...T.uniforms, tP: { value: null }, tV: { value: null }, uDt: { value: 0 }, uT0: { value: 40 }, uWide: { value: 1 }, uFloor: { value: -.2 }, uFirst: { value: 1 }, uLoose: { value: 0 }, uAcc: { value: V() }, uUp: { value: V(0, 1, 0) }, uSpin: { value: V() }, uWind: { value: V() } }, sim = simMat(SIM, u), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(W * W * 3), 3));
    const d = { tP: { value: null }, tV: { value: null }, uH: { value: 720 }, uKey: { value: new THREE.Color(1, .9, .8) }, uAmb: { value: new THREE.Color(.3, .3, .3) }, uKD: { value: V(.3, .8, .5) }, uG: { value: .4 }, uT0: u.uT0 };
    const m = new THREE.ShaderMaterial({ uniforms: d, vertexShader: `uniform sampler2D tP,tV; uniform float uH,uG,uT0; uniform vec3 uKey,uAmb,uKD; varying vec3 vC; ${PATH} void main(){ ivec2 c=ivec2(gl_VertexID%${W},gl_VertexID/${W}); vec4 P=texelFetch(tP,c,0),S=texelFetch(tV,c,0); vec4 h=hh(float(gl_VertexID)); vec3 p=P.xyz; vec4 mv=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*mv; float sz=(.00062+.00055*h.w*h.w)*(1.-.35*step(.985,h.y)); gl_PointSize=max(1.35,sz*uH*projectionMatrix[1][1]/-mv.z);
 vec3 base=h.y<.12?vec3(.16,.085,.045):h.y<.5?vec3(.78,.47,.20):h.y<.9?vec3(.93,.66,.34):vec3(1.,.90,.72); vec3 rn=normalize(h.xyz-.5); vec3 out3=normalize(vec3(p.x,p.y*-.6*sign(p.y),p.z)+1e-5); float dif=max(dot(normalize(rn*.9+out3),uKD),0.); float r=length(p.xz)/(.0045+.066*pow(min(abs(p.y)/.094,1.),1.55)); float ao=mix(.35,1.,smoothstep(.2,1.,r)); float neck=exp(-p.y*p.y/.0006)*exp(-dot(p.xz,p.xz)/.0009); vec3 c3=base*(uKey*dif*1.5+uAmb*.8+.16)*ao; c3+=vec3(1.,.42,.10)*neck*(.5+1.6*uG); c3+=vec3(1.,.55,.2)*min(length(S.xyz)*.7,.9)*step(.001,S.w)*.35; float gl=step(.965,h.w)*pow(.5+.5*sin(uT0*(3.+5.*h.x)+h.z*40.),18.); c3+=vec3(1.,.92,.75)*gl*2.2; vC=c3; }`, fragmentShader: 'varying vec3 vC; void main(){ vec2 q=gl_PointCoord-.5; float r=dot(q,q); if(r>.25) discard; gl_FragColor=vec4(vC*(1.15-1.6*r+q.y*-.5),1.); }' }), pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.onBeforeRender = r => { d.uH.value = r.getRenderTarget()?.height ?? 720; };
    const lv = V(), em = [{ pos: V(0, 0, 0), color: new THREE.Color(1, .50, .16), power: .3, radius: .05 }]; let all = 0, wide = 1;
    return { object: pts, emitters: em,
      update(ctx, B) {
        T.tick(ctx, B); const dt = Math.min(ctx.dt, 1 / 30); u.uTime.value = ctx.t; u.uT0.value += dt * (.7 + B.energy * .9); wide = damp(wide, 1 + B.stretch.amount * .8 + (ctx.audio.on ? ctx.audio.bass * .3 : 0), 6, dt); u.uWide.value = wide; u.uAcc.value.copy(B.vel).sub(lv).divideScalar(Math.max(dt, 1e-3)).clampLength(0, 30); lv.copy(B.vel); B.dirToLocal(u.uAcc.value, u.uAcc.value); B.dirToLocal(u.uUp.value.set(0, 1, 0), u.uUp.value); const y = ctx.room?.desk?.y; u.uFloor.value = y === undefined ? -.3 : (y - B.pos.y) / B.scale; u.uLoose.value = all; all = 0;
        const n = 2; for (let i = 0; i < n; i++) { u.uDt.value = dt / n; u.tP.value = S.read.textures[0]; u.tV.value = S.read.textures[1]; run(ctx.renderer, sim, S.write); S.flip(); u.uFirst.value = 0; u.uLoose.value = 0; } d.tP.value = S.read.textures[0]; d.tV.value = S.read.textures[1]; const l = ctx.room?.light; if (l) { d.uKey.value.copy(l.color).multiplyScalar(l.level ?? .4); d.uAmb.value.copy(l.ambient); B.dirToLocal(l.dir, d.uKD.value); } d.uG.value = B.energy; em[0].power = .15 + .3 * B.energy;
      },
      poke(t) { if (t) T.ripple(t.p); ctx.sound.play('air', { gain: .3, id: 'sand' }); }, clap() { all = 1; }, throw() { all = .35; }, wave() { all = .6; }, snap() { all = .8; }, bounce(k) { all = clamp(k * .3, 0, .6); }, beat(k) { T.ripple(V(0, 0, 0)); },
      dispose() { S.dispose(); sim.dispose(); g.dispose(); m.dispose(); } };
  },
};
