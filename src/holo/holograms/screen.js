// Heat glass: a thick curved pane that shows whatever is behind it by its warmth. Hands and lamps glow, the wall stays cold.
// What you touch stays warm: the print spreads a little, then cools.
import * as THREE from 'three';
import { damp, clamp, Spring, touchUniforms, GLSL_TOUCH, GLSL_NOISE } from '../kit/common.js';
import { simMat, run, swap } from '../kit/gpu.js';
import { GLSL_ROOM, roomUniforms, roomUpdate } from '../kit/roomtex.js';
const W = .27, H = .168, TH = .0065, RC = .020, BV = .0026, N = 160, RINGS = 22, V = (...a) => new THREE.Vector3(...a);
/** a point on a rounded rectangle, a = 0..1 round the edge, pulled in by d */
function rim(a, d) { const w = W / 2 - RC, h = H / 2 - RC, r = RC - d, arc = Math.PI / 2 * RC, per = 4 * (w + h + arc) ; let s = a * per; const seg = [[2 * h, w, -h, 0, 1, 0], [arc, w, h, 0], [2 * w, w, h, -1, 0, Math.PI / 2], [arc, -w, h, Math.PI / 2], [2 * h, -w, h, 0, -1, Math.PI], [arc, -w, -h, Math.PI], [2 * w, -w, -h, 1, 0, -Math.PI / 2], [arc, w, -h, -Math.PI / 2]];
  for (const q of seg) { if (s > q[0] + 1e-9) { s -= q[0]; continue; } const an = q.length === 6 ? q[5] : q[3] + s / RC, x = q[1] + (q.length === 6 ? q[3] * s : 0), y = q[2] + (q.length === 6 ? q[4] * s : 0); return [x + Math.cos(an) * r, y + Math.sin(an) * r, Math.cos(an), Math.sin(an)]; } return [w + r, -h, 1, 0]; }
function pane() { const P = [], M = [], I = [], z = TH / 2, prof = []; for (let i = 0; i <= RINGS; i++) prof.push([i / RINGS, BV, z, 0, 1]); for (let i = 1; i <= 5; i++) { const a = i / 5 * Math.PI / 2; prof.push([1, BV * (1 - Math.sin(a)), z - BV * (1 - Math.cos(a)), Math.sin(a), Math.cos(a)]); } for (let i = 0; i <= 5; i++) { const a = Math.PI / 2 * (1 - i / 5); prof.push([1, BV * (1 - Math.sin(a)), -z + BV * (1 - Math.cos(a)), Math.sin(a), -Math.cos(a)]); } for (let i = RINGS - 1; i >= 0; i--) prof.push([i / RINGS, BV, -z, 0, -1]);
  prof.forEach(([t, d, zz, no, nz], k) => { for (let i = 0; i <= N; i++) { const [x, y, nx, ny] = rim((i % N) / N, d); P.push(x * t, y * t, zz); M.push(nx * no, ny * no, nz); if (k && i < N) { const o = (k - 1) * (N + 1) + i; I.push(o, o + N + 1, o + 1, o + 1, o + N + 1, o + N + 2); } } });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(M, 3)); g.setIndex(I); return g; }
const SIM = `layout(location=0) out vec4 o; uniform sampler2D tH; uniform float uDt,uGo; uniform vec4 uRing;
${GLSL_TOUCH}
void main(){ vec2 e=1./vec2(textureSize(tH,0)); float c=texture(tH,k).r, n=(texture(tH,k+vec2(e.x,0.)).r+texture(tH,k-vec2(e.x,0.)).r+texture(tH,k+vec2(0.,e.y)).r+texture(tH,k-vec2(0.,e.y)).r)*.25; float h=mix(c,n,.32); h*=exp(-uDt*(.13+.10*h)); h=max(h-uDt*.006,0.);
 vec2 p=(k-.5)*vec2(${W},${H}); for(int i=0;i<uTN;i++){ vec2 d=p-uT[i].xy; float a=uT[i].w>0.?1.:.22*smoothstep(.5,1.,-uT[i].w), r=uTV[i].w*1.05; h+=a*exp(-dot(d,d)/(r*r))*uDt*7.*max(0.,1.1-h); }
 if(uRing.w>0.){ float d=length(p-uRing.xy)-uRing.z; h+=uRing.w*exp(-d*d/.00003)*uDt*3.; } o=vec4(h*uGo,0.,0.,1.); }`;
const VS = `uniform float uB; uniform mat4 uVP; uniform vec4 uT[10]; uniform int uTN; varying vec2 k; varying vec3 n,v,m; varying vec4 s;
void main(){ vec3 p=position; k=p.xy/vec2(${W},${H})+.5; m=normal; float press=0.; for(int i=0;i<uTN;i++) if(uT[i].w>0.){ vec2 d=p.xy-uT[i].xy; press+=uT[i].w*.006*exp(-dot(d,d)/.0009); } float a=p.x*uB, r=1./max(uB,.01)-p.z; vec3 q=vec3(sin(a)*r,p.y,1./max(uB,.01)-cos(a)*r-press); vec3 t=vec3(normal.x*cos(a)-normal.z*sin(a),normal.y,normal.z*cos(a)+normal.x*sin(a)); n=normalize(normalMatrix*t); vec4 e=modelViewMatrix*vec4(q,1.); v=normalize(-e.xyz); s=uVP*(modelMatrix*vec4(q,1.)); gl_Position=projectionMatrix*e; }`;
const FS = `${GLSL_ROOM} uniform sampler2D tH,tD; uniform float uHasD,uG,uT2,uAvg; varying vec2 k; varying vec3 n,v,m; varying vec4 s;
${GLSL_NOISE}
vec3 iron(float t){ t=clamp(t,0.,1.); vec3 c=mix(vec3(.004,.004,.030),vec3(.075,.010,.30),smoothstep(.0,.22,t)); c=mix(c,vec3(.52,.018,.33),smoothstep(.20,.42,t)); c=mix(c,vec3(1.05,.16,.035),smoothstep(.40,.62,t)); c=mix(c,vec3(1.35,.62,.04),smoothstep(.60,.82,t)); return mix(c,vec3(1.7,1.5,1.05),smoothstep(.82,1.,t)); }
float lum(vec2 u,float l){ return dot(textureLod(uRoom,u,l).rgb,vec3(.42,.42,.16)); }
float warmth(vec2 u){ float a=max(lum(vec2(.5),8.),.004), L=lum(u,1.4), D=lum(u,.2)-lum(u,2.6); float t=.80*L/(L+a*1.6)+clamp(D/a,-.5,.8)*.16; vec4 d=uHasD>.5?texture2D(tD,u):vec4(1.,0.,0.,0.); t*=mix(1.,.72,smoothstep(.8,2.4,d.r)); return mix(t,.74+.25*L/(L+a),d.g); }
void main(){ vec3 N0=normalize(n),W0=normalize(v); if(dot(N0,W0)<0.) N0=-N0; float nv=max(dot(N0,W0),0.), side=1.-smoothstep(.55,.98,abs(m.z)); vec2 u=s.xy/s.w*.5+.5; u+=N0.xy*.012*(1.-nv)+m.xy*side*.05; u=clamp(u,.002,.998);
 float print=texture2D(tH,k).r, t=warmth(u)*.86+print*.80; t+=.010*gnoise(vec3(k*vec2(210.,130.),uT2*3.)); vec3 c=iron(t)*uG;
 // lines of equal warmth, like heights on a map
 float q=t*11., w=fwidth(q), li=(1.-smoothstep(.6,1.6,abs(fract(q-.5)-.5)/max(w,1e-4)))*(1.-smoothstep(.10,.45,w)); c+=iron(t+.16)*li*.35;
 // the scale at the right
 vec2 g=(k-vec2(.935,.5))*vec2(${W},${H}); float y=g.y/.112+.5, in1=step(abs(g.x),.0022)*step(abs(y-.5),.5), tick=step(abs(g.x+.0052),.0016+.0010*step(abs(fract(y*2.+.5)-.5),.06))*step(abs(fract(y*10.+.5)-.5),.055)*step(abs(y-.5),.505); float dim=smoothstep(.014,.004,abs(g.x+.001))*smoothstep(.60,.52,abs(y-.5)); c*=1.-.55*dim; c=mix(c,iron(y)*1.15,in1); c+=vec3(.75,.85,1.)*tick*.55;
 // four corner marks
 vec2 b=abs(k-.5)*vec2(${W},${H}), cn=vec2(${(W / 2 - .014).toFixed(4)},${(H / 2 - .014).toFixed(4)})-b; float mk=(step(abs(cn.x),.00045)*step(-.0004,cn.y)*step(cn.y,.009)+step(abs(cn.y),.00045)*step(-.0004,cn.x)*step(cn.x,.009)); c+=vec3(.75,.85,1.)*min(mk,1.)*.40;
 float face=1.-side; float F=.04+.96*pow(1.-nv,5.); vec3 env=roomEnv(reflect(-W0,N0),.6); c+=env*F*1.3*face;
 // the light runs inside the glass and leaves at its edge
 vec3 inner=iron(clamp(texture2D(tH,clamp(k,.04,.96)).r*.6+.38+.22*sin(k.x*3.+uT2*.3)*sin(k.y*2.+1.),0.,1.)); c=mix(c,inner*1.5*uG+vec3(.25,.55,.60)*.25+env*.35,side); vec2 ed=vec2(${(W / 2).toFixed(4)},${(H / 2).toFixed(4)})-b; float nr=min(ed.x,ed.y); c+=inner*exp(-max(nr-.0026,0.)*260.)*.55*face*uG;
 gl_FragColor=vec4(c,.95); }`;
export default {
  id: 'screen', name: 'Heat glass', family: 'useful', blurb: 'Look through it. Your touch stays warm', color: 0xff7a3a, radius: .13, body: 'float', hover: .17,
  create() {
    const T = touchUniforms(), S = swap(160, 100, { type: THREE.HalfFloatType, linear: true }), su = { ...T.uniforms, tH: { value: null }, uDt: { value: 0 }, uGo: { value: 0 }, uRing: { value: new THREE.Vector4(0, 0, 0, 0) } }, sim = simMat(SIM, su), ru = roomUniforms();
    const u = { ...T.uniforms, ...ru, uB: { value: 2.6 }, uVP: { value: new THREE.Matrix4() }, tH: { value: null }, tD: { value: null }, uHasD: { value: 0 }, uG: { value: 1 }, uT2: { value: 0 } }, mat = new THREE.ShaderMaterial({ uniforms: u, side: THREE.DoubleSide, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, vertexShader: VS, fragmentShader: FS }), mesh = new THREE.Mesh(pane(), mat);
    const em = [{ pos: V(-.05, -.02, .02), color: new THREE.Color(1, .30, .12), power: .22, radius: .06 }, { pos: V(.06, -.02, .02), color: new THREE.Color(.55, .10, .75), power: .16, radius: .06 }], flex = new Spring(3.2, .16, 2.6); let glow = 0;
    return { object: mesh, solids: [mesh], emitters: em,
      update(ctx, B) {
        const dt = Math.min(ctx.dt, 1 / 30); T.tick(ctx, B); su.uDt.value = dt; su.tH.value = S.read.texture; run(ctx.renderer, sim, S.write); S.flip(); su.uGo.value = 1; u.tH.value = S.read.texture; const r = su.uRing.value; if (r.w > 0) { r.z += dt * .16; r.w = Math.max(0, r.w - dt * 1.1); }
        roomUpdate(ru, ctx); const c = ctx.camera; u.uVP.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); const d = ctx.room?.depthRT?.texture; u.tD.value = d ?? null; u.uHasD.value = d ? 1 : 0; u.uT2.value = ctx.t; u.uB.value = clamp(flex.to(2.6 - 2.2 * B.stretch.amount, dt), .05, 6); glow = damp(glow, 0, 2, dt); u.uG.value = damp(u.uG.value, .95 + .2 * B.energy - .4 * B.mood.asleep + .5 * glow, 6, dt); em[0].power = .20 * u.uG.value; em[1].power = .14 * u.uG.value;
      },
      poke(t) { glow = 1; flex.kick(9); if (t) su.uRing.value.set(t.p.x, t.p.y, .004, 1); }, clap() { glow = 1.4; flex.kick(22); su.uRing.value.set(0, 0, .004, 1.6); }, wave() { flex.kick(16); }, throw() { flex.kick(18); }, snap() { flex.kick(-20); }, bounce(h) { flex.kick(h * 20); }, beat(x) { glow = Math.max(glow, x * .6); },
      dispose() { S.dispose(); sim.dispose(); mesh.geometry.dispose(); mat.dispose(); } };
  },
};
