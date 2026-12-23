// A beating heart, traced as a solid: two ventricles, two atria, the aorta's arch, the lung artery crossing in front, the great veins.
// The beat runs as it really does: atria first, then the ventricles wring from the tip. Tap a rhythm and it follows; pull it open to see inside.
import * as THREE from 'three';
import { damp, clamp, Spring } from '../kit/common.js';
import { GLSL_ROOM, roomUniforms, roomUpdate } from '../kit/roomtex.js';
const E = .125, V = (...a) => new THREE.Vector3(...a);
const FRAG = `precision highp float; ${GLSL_ROOM} uniform vec3 uEye; uniform mat4 uMV,uPr; uniform float uA,uVe,uO,uTm,uPxl; uniform vec4 uF[5]; uniform vec4 uW; varying vec3 p;
float smin(float a,float b,float k){ float h=max(k-abs(a-b),0.)/k; return min(a,b)-h*h*h*k/6.; } float smax(float a,float b,float k){ return -smin(-a,-b,k); }
float ell(vec3 q,vec3 r){ float k=length(q/r); return k*(k-1.)/max(length(q/(r*r)),1e-4); }
float cap(vec3 q,vec3 a,vec3 b,float ra,float rb){ vec3 d=b-a; float h=clamp(dot(q-a,d)/dot(d,d),0.,1.); return length(q-a-d*h)-mix(ra,rb,h); }
float arch(vec3 q,vec3 c,float R,float r){ q-=c; float a=length(q.xy)-R; return q.y>0.?length(vec2(a,q.z))-r:1.; }
mat2 rot(float a){ float c=cos(a),s=sin(a); return mat2(c,-s,s,c); }
vec2 mn(vec2 a,vec2 b){ return a.x<b.x?a:b; }
// x distance, y what: 0 muscle, 1 artery, 2 lung artery, 3 vein, 4 inner wall
float muscle(vec3 q,float grow){ float tw=uVe*.30*(1.-smoothstep(-.06,.03,q.y)); q.xz=rot(tw*1.2)*q.xz; vec3 a=q-vec3(.010,-.016,.002); a.xy=rot(-.42)*a.xy; float s=1.-.13*uVe; float lv=ell(a,vec3(.0375*s,.056*(1.-.07*uVe),.0365*s)+grow); vec3 b=q-vec3(-.012,-.008,.014); b.xy=rot(-.62)*b.xy; float rv=ell(b,vec3(.0335*s,.045*(1.-.06*uVe),.0280*s)+grow); return smin(lv,rv,.022); }
float atria(vec3 q,float g){ float s=1.-.14*uA; float r=ell(q-vec3(-.033,.026,.004),vec3(.0215,.0245,.0225)*s+g); r=smin(r,ell(q-vec3(-.020,.030,.022),vec3(.017,.010,.010)*s+g),.012); float l=ell(q-vec3(.022,.030,-.012),vec3(.0235,.0185,.0190)*s+g); l=smin(l,ell(q-vec3(.034,.024,.008),vec3(.0125,.0085,.0100)*s+g),.010); return min(r,l); }
vec2 vess(vec3 q){ float P=.0009*uVe; float ao=cap(q,vec3(-.004,.018,.002),vec3(-.008,.048,.000),.0112+P,.0102+P); vec3 c=q-vec3(.008,.050,-.004); c.xz=rot(.55)*c.xz; ao=smin(ao,arch(c,vec3(0.),.0165,.0098+P),.004); ao=smin(ao,cap(q,vec3(.022,.050,-.013),vec3(.021,.028,-.030),.0088,.0080),.004); for(int i=0;i<3;i++){ float f=float(i); vec3 o=vec3(-.002+f*.0105,.064-abs(f-1.)*.0015,-.002-f*.0050); ao=smin(ao,cap(q,o,o+vec3((f-1.)*.005,.022,0.),.0042-.0004*f,.0036),.004); }
 float pa=cap(q,vec3(-.002,.014,.022),vec3(.013,.042,.010),.0108,.0098); pa=smin(pa,cap(q,vec3(.013,.042,.010),vec3(.040,.047,-.010),.0088,.0062),.007); pa=smin(pa,cap(q,vec3(.013,.042,.008),vec3(-.026,.043,-.016),.0084,.0060),.007);
 float ve=cap(q,vec3(-.034,.030,-.002),vec3(-.030,.082,-.004),.0088,.0078); ve=min(ve,cap(q,vec3(-.034,.016,-.004),vec3(-.030,-.030,-.026),.0088,.0088)); ve=min(ve,cap(q,vec3(.026,.032,-.018),vec3(.052,.034,-.026),.0052,.0046)); ve=min(ve,cap(q,vec3(.024,.022,-.018),vec3(.050,.018,-.028),.0050,.0044));
 return mn(vec2(ao,1.),mn(vec2(pa,2.),vec2(ve,3.))); }
float coron(vec3 q){ vec3 d=q-vec3(.004,.016,0.); float a=atan(d.x,d.z),h=q.y; float w=1e3; float l1=abs(a-.55-(.016-h)*7.5-.10*sin(h*150.)); w=min(w,l1); float l2=abs(a+1.15-.06*sin(h*170.)-(.016-h)*3.); w=min(w,l2+.02); for(int i=0;i<3;i++){ float f=float(i),y0=.002-f*.016; float e=abs((a-.60-(.016-y0)*7.5)*(.40+.12*f)-(y0-h)*18.); if(a>.5+(.016-y0)*7.5&&h<y0+.002) w=min(w,e*.8+.03); e=abs((a-.4-(.016-y0)*7.5)*-.45-(y0-h)*18.); if(a<.5+(.016-y0)*7.5&&h<y0+.002) w=min(w,e*.9+.035); } return w; }
vec2 map(vec3 q){ float side=0.; vec2 r=vec2(1.,0.); vec3 q0=q;
 for(int i=0;i<5;i++) if(uF[i].w>0.){ vec3 d=q-uF[i].xyz; float l=length(d); q-=d/max(l,1e-4)*-.0; }
 float m=muscle(q,0.),a=atria(q,0.); float body=smin(m,a,.0055); vec2 v=vess(q); float art=v.x; r=vec2(smin(body,art,.0035),art<body+.0005?v.y:0.);
 float cor=1e3; if(m<.004&&m<a){ float w=coron(q); float ra=clamp((q.y+.075)/.09,.25,1.); r.x-=.0013*ra*exp(-w*w*220.); }
 r.x+=.00035*sin(q.x*210.+q.y*340.)*sin(q.z*260.-q.y*150.);
 if(uO>.01){ float in1; { vec3 a1=q-vec3(.013,-.012,-.002); a1.xy=rot(-.42)*a1.xy; float s=1.-.30*uVe; in1=ell(a1,vec3(.0215*s,.040,.0205*s)); vec3 b1=q-vec3(-.019,-.004,.018); b1.xy=rot(-.62)*b1.xy; in1=min(in1,ell(b1,vec3(.0205*s,.034,.0165*s))); in1=min(in1,atria(q,-.0042)); in1=min(in1,v.x+.0024); in1+=.0016*sin(q.y*430.+q.x*300.)*sin(q.z*380.+q.x*210.); }
  float cut=q.z-mix(.060,.004+.10*q.x,uO); float hol=-in1; if(hol>r.x-.0002) r=vec2(hol,4.); if(cut>r.x){ r=vec2(cut,in1<.0025?4.:5.); } }
 for(int i=0;i<5;i++) if(uF[i].w>0.) r.x=smax(r.x,-(length(q0-uF[i].xyz)-uF[i].w-.002),.012);
 if(uW.w>=0.){ float d=distance(q0,uW.xyz)-uW.w*.26; r.x+=.0016*cos(d*260.)*exp(-d*d*2500.)*exp(-uW.w*4.); } return r; }
vec3 nor(vec3 q){ vec2 e=vec2(.0005,-.0005); return normalize(e.xyy*map(q+e.xyy).x+e.yyx*map(q+e.yyx).x+e.yxy*map(q+e.yxy).x+e.xxx*map(q+e.xxx).x); }
void main(){ vec3 ro=uEye,rd=normalize(p-uEye); vec3 m=1./rd,n=m*ro,k=abs(m)*${E.toFixed(3)}; float tN=max(max(-n.x-k.x,-n.y-k.y),-n.z-k.z),tF=min(min(-n.x+k.x,-n.y+k.y),-n.z+k.z),t=max(tN,0.),mnd=1.; vec2 d=vec2(1.); vec3 q;
 for(int i=0;i<90;i++){ q=ro+rd*t; d=map(q); mnd=min(mnd,max(d.x,0.)/t); if(d.x<.00025||t>tF) break; t+=d.x*.72; } if(t>tF&&mnd>uPxl) discard; float cov=t>tF?1.-smoothstep(0.,uPxl,mnd):1.;
 vec3 N=nor(q); mat3 W=mat3(uMV); vec3 nv=normalize(W*N),v=normalize(-(uMV*vec4(q,1.)).xyz); float f=1.-max(dot(nv,v),0.),ao=clamp(map(q+N*.008).x/.008,0.,1.)*.6+.4*clamp(map(q+N*.02).x/.02,0.,1.);
 float id=d.y; vec3 base; float fib=.5+.5*sin(q.y*520.+q.x*380.+6.*sin(q.z*90.+q.x*60.)), fat=0.; if(id<.5){ base=mix(vec3(.42,.040,.030),vec3(.62,.10,.070),fib*.6); float w=coron(q); float mu=muscle(q,0.); if(mu<atria(q,0.)){ float c=exp(-w*w*220.); base=mix(base,vec3(.75,.05,.04),c*.8); fat=exp(-w*w*26.)*(1.-c)*.75; fat*=.6+.4*sin(q.x*600.)*sin(q.y*560.); base=mix(base,vec3(.95,.62,.26),fat*.6); } else base=mix(base,vec3(.55,.09,.10),.5); }
 else if(id<1.5) base=vec3(.80,.12,.075); else if(id<2.5) base=vec3(.25,.18,.52); else if(id<3.5) base=vec3(.13,.17,.46); else if(id<4.5) base=vec3(.55,.055,.05); else base=vec3(.70,.16,.12)*(.85+.25*fib);
 float dl=dot(nv,uKeyDir); vec3 wrap=clamp((vec3(dl)+vec3(.55,.18,.12))/vec3(1.55,1.18,1.12),0.,1.); base*=base*.55+.45; vec3 c=base*(uKey*wrap*1.05+uAmb*.75+.05)*mix(.22,1.,ao); float pulse=uVe*.6+uA*.25; c+=base*vec3(1.,.35,.25)*(pow(1.-f,1.5)*(.08+.85*pulse)); c+=vec3(1.,.20,.12)*pow(f,2.4)*(.10+.30*pulse); if(id>3.5&&id<4.5) c+=vec3(1.,.16,.07)*(.25+.9*pulse)*ao;
 vec3 r=reflect(-v,nv); c+=roomEnv(r,.22)*(.07+.7*pow(f,4.))*ao*1.6; for(int i=0;i<5;i++) if(uF[i].w>0.){ float g=distance(q,uF[i].xyz)-uF[i].w; c+=vec3(1.,.4,.25)*exp(-g*g*9000.)*.6; } gl_FragColor=vec4(c*cov,cov); vec4 cp=uPr*uMV*vec4(q,1.); gl_FragDepth=clamp(cp.z/cp.w*.5+.5,0.,1.); }`;
export default {
  id: 'heart', name: 'Heart', family: 'useful', blurb: 'Tap a rhythm and it follows', color: 0xff5a4a, radius: .088, body: 'float', hover: .15,
  create(ctx) {
    const u = { ...roomUniforms(), uEye: { value: V() }, uMV: { value: new THREE.Matrix4() }, uPr: { value: new THREE.Matrix4() }, uA: { value: 0 }, uVe: { value: 0 }, uO: { value: 0 }, uTm: { value: 0 }, uPxl: { value: .002 }, uF: { value: Array.from({ length: 5 }, () => new THREE.Vector4(0, 0, 0, 0)) }, uW: { value: new THREE.Vector4(0, 0, 0, -1) } };
    const mat = new THREE.ShaderMaterial({ uniforms: u, vertexShader: 'varying vec3 p; void main(){ p=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: FRAG, side: THREE.BackSide, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }), m = new THREE.Mesh(new THREE.BoxGeometry(2 * E, 2 * E, 2 * E), mat); m.frustumCulled = false;
    const em = [{ pos: V(0, -.01, .02), color: new THREE.Color(1, .16, .09), power: .3, radius: .05 }], open = new Spring(1.8, .6), wob = new Spring(4, .2); let ph = 0, bpm = 62, taps = [], own = 0, soft = 0;
    const bump = (x, a, b, c, d) => x < a || x > d ? 0 : x < b ? Math.sin((x - a) / (b - a) * Math.PI / 2) ** 2 : x < c ? 1 : Math.cos((x - c) / (d - c) * Math.PI / 2) ** 2;
    return { object: m, emitters: em,
      update(ctx, B) {
        const dt = ctx.dt, T = ctx.t; own = Math.max(0, own - dt); const rest = 58 + 34 * B.energy - 18 * B.mood.asleep; if (!own) bpm = damp(bpm, rest, .5, dt); const L = 60 / bpm, p0 = ph; ph += dt / L; if (ph >= 1) ph -= 1; const x = ph * L; // seconds since the atria fired: 0.16 s later the ventricles, 0.3 s of squeeze, then rest
        u.uA.value = bump(x, 0, .08, .10, .20); u.uVe.value = bump(x, .15, .27, .36, .52); const at = s => { const a = p0 * L, b = a + dt; return a < s && b >= s; }; if (at(.16)) ctx.sound.play('heart1', { gain: .55, pitch: 1, pos: B.pos, id: 'heart' }); if (at(.46)) ctx.sound.play('heart2', { gain: .38, pitch: 1.25, pos: B.pos, id: 'heart' });
        u.uO.value = clamp(open.to(B.stretch.amount > .03 ? clamp(B.stretch.amount * 1.5, 0, 1) : B.motion === 'exploded' ? 1 : 0, dt), 0, 1); let k = 0; for (const f of u.uF.value) f.w = Math.max(0, f.w - dt * .05); for (const t of B.touches) if (k < 5 && t.finger < 5 && t.depth > -.006) { const f = u.uF.value[k++], r = clamp(t.depth + .006, 0, .012) / .012 * (t.r ?? .008); f.set(t.p.x, t.p.y, t.p.z, Math.max(r, .001)); } if (u.uW.value.w >= 0 && (u.uW.value.w += dt) > 1.2) u.uW.value.w = -1;
        m.rotation.z = wob.to(0, dt) * .02 + u.uVe.value * .03; m.rotation.y = -.15 + u.uVe.value * -.05; u.uTm.value = T; const c = ctx.camera; c.updateMatrixWorld(); m.updateWorldMatrix(true, false); u.uEye.value.copy(c.position); m.worldToLocal(u.uEye.value); u.uMV.value.multiplyMatrices(c.matrixWorldInverse, m.matrixWorld); u.uPr.value.copy(c.projectionMatrix); u.uPxl.value = 1.6 / (c.projectionMatrix.elements[5] * (ctx.settings.outH || 1080)); roomUpdate(u, ctx); em[0].power = .18 + .55 * u.uVe.value + .2 * u.uA.value;
      },
      poke(t) { const n = ctx.t; if (t) u.uW.value.set(t.p.x, t.p.y, t.p.z, 0); wob.kick(12); taps = taps.filter(x => n - x < 4); const last = taps.at(-1); taps.push(n); if (last && n - last > .24 && n - last < 2) { const g = []; for (let i = 1; i < taps.length; i++) g.push(taps[i] - taps[i - 1]); g.sort((a, b) => a - b); bpm = clamp(60 / g[g.length >> 1], 35, 190); own = 25; ph = .16 * bpm / 60; } else if (!last) bpm = Math.min(120, bpm + 18); },
      clap() { bpm = 140; own = 0; wob.kick(20); }, throw() { bpm = Math.max(bpm, 125); }, wave() { bpm = Math.max(bpm, 110); }, snap() { open.kick(-6); wob.kick(16); bpm = Math.max(bpm, 110); }, beat(k) { if (k > .4 && !own) { ph = .16 * bpm / 60; } }, bounce(k) { wob.kick(k * 20); },
      dispose() { m.geometry.dispose(); mat.dispose(); } };
  },
};
