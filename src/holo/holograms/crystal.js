// A floating cluster of quartz. Every ray is refracted into a real six-sided crystal, bounces off its inner faces, is split into colour and
// leaves toward the real room picture. Tap a crystal and it rings and lights; hold a finger still and the nearest one grows toward it.
import * as THREE from 'three';
import { damp, clamp, Spring, GLSL_NOISE } from '../kit/common.js';
import { GLSL_ROOM, roomUniforms, roomUpdate } from '../kit/roomtex.js';
const N = 13, E = .165;
const VERT = `varying vec3 p; void main(){ p=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`;
const FRAG = `
uniform vec4 uK[${N}]; uniform vec4 uX[${N}]; uniform vec3 uEye; uniform mat4 uMV,uPr; uniform float uGlow,uT2; varying vec3 p;
${GLSL_NOISE}
${GLSL_ROOM}
const float C6[6]=float[6](1.,.5,-.5,-1.,-.5,.5); const float S6[6]=float[6](0.,.8660254,.8660254,0.,-.8660254,-.8660254);
// ray against one crystal in its own frame (z along it): 6 sides, 6 tip faces, 1 base. returns near, far and both normals
bool prism(vec3 o,vec3 d,float R,float L,float sk,out float tn,out float tf,out vec3 nn,out vec3 nf){ tn=-1e3; tf=1e3; nn=nf=vec3(0.,0.,1.);
 for(int i=0;i<13;i++){ vec3 n; float h; if(i<6){ float w=1.+.16*sin(float(i)*2.4+sk*7.); n=vec3(C6[i],S6[i],0.); h=R*.866*w; } else if(i<12){ float w=1.+.20*sin(float(i)*3.1+sk*11.); n=normalize(vec3(C6[i-6]*.80,S6[i-6]*.80,.60)); h=n.z*L*(.985+.03*w)-.0; } else { n=vec3(0.,0.,-1.); h=.0; }
  float dn=dot(d,n), q=h-dot(o,n); if(abs(dn)<1e-6){ if(q<0.) return false; continue; } float t=q/dn; if(dn<0.){ if(t>tn){ tn=t; nn=n; } } else if(t<tf){ tf=t; nf=n; } if(tn>tf) return false; } return tf>0.; }
mat3 frame(vec3 z){ vec3 x=normalize(cross(abs(z.y)<.95?vec3(0.,1.,0.):vec3(1.,0.,0.),z)); return mat3(x,cross(z,x),z); }
void main(){ vec3 ro=uEye, rd=normalize(p-uEye); float T=1e3,F=0.; int id=-1; vec3 Nn; for(int i=0;i<${N};i++){ mat3 M=frame(uK[i].xyz); vec3 o=(ro-uK[i].xyz*.004)*M,d=rd*M; float a,b; vec3 n,m; if(prism(o,d,uX[i].x,uK[i].w,uX[i].z,a,b,n,m)&&a<T&&a>0.){ T=a; id=i; Nn=n; F=b; } } if(id<0) discard;
 mat3 M=frame(uK[id].xyz); vec3 o=(ro-uK[id].xyz*.004)*M, d=rd*M; float R=uX[id].x,L=uK[id].w,sk=uX[id].z, hit=uX[id].y; vec3 q=o+d*T; mat3 W=mat3(uMV)*M; float c0=max(-dot(d,Nn),0.), fr=.05+.95*pow(1.-c0,5.);
 // growth lines on the prism faces bend the normal a little, like real quartz
 vec3 nb=Nn; if(abs(Nn.z)<.1){ float st=gnoise(vec3(q.z*900.,sk*9.+Nn.x*3.,1.))*.5+gnoise(vec3(q.z*300.,sk*5.,Nn.y*3.))*.5; nb=normalize(Nn+vec3(0.,0.,st*.09)); }
 vec3 col=roomEnv(normalize(W*reflect(d,nb)),.6)*fr; vec3 tint=mix(vec3(9.,17.,4.),vec3(4.,13.,2.),sk); vec3 inside=vec3(0.); float veil=0.;
 for(int c=0;c<3;c++){ float eta=1./(1.50+.035*float(c)); vec3 v=refract(d,nb,eta), x=q+v*1e-5; float path=0., w=1.; for(int b=0;b<4;b++){ float a,f; vec3 n,m; if(!prism(x-v*.0002,v,R,L,sk,a,f,n,m)) break; if(c==0&&b<2){ vec3 y=x+v*f*.5; float pl=abs(gnoise(y*vec3(60.,60.,34.)+sk*20.)); veil+=smoothstep(.06,.0,pl)*(1.-smoothstep(.2,.75,y.z/L))*.5; } path+=f; x+=v*f; vec3 out_=refract(v,-m,1./eta); float k=length(out_)<.1?1.:.04+.96*pow(1.-max(dot(v,m),0.),5.); if(k<.99||b==3){ inside[c]+=w*(1.-k*step(float(b),2.5))*roomEnv(normalize(W*(k<.99?out_:v)),.3)[c]*exp(-path*tint[c]*1.6); } w*=k; if(w<.03) break; v=reflect(v,-m); x+=v*1e-5; } }
 col+=inside*(1.-fr)*1.05; float edge=1.-smoothstep(.0,.0011,R*.866-length(q.xy)*cos(mod(atan(q.y,q.x)+.5236,1.0472)-.5236)); vec3 milk=vec3(.62,.58,.80); col+=milk*(veil*.10+.10*exp(-q.z/L*4.))*(uKey+uAmb+.35);
 float ring=hit*(.55+.45*sin(q.z*420.-uT2*26.)); vec3 hue=mix(vec3(.45,.55,1.),vec3(1.,.45,.85),sk); col+=hue*(uGlow*.05+ring*.75+hit*.45*exp(-pow((q.z/L-1.+hit)*3.,2.)))*(.35+1.3*fr+veil*.5+.7*smoothstep(.4,1.,q.z/L)); col+=hue*.10*uGlow*smoothstep(.55,1.05,q.z/L);
 gl_FragColor=vec4(col,1.); vec4 cp=uPr*uMV*vec4(ro+rd*T,1.); gl_FragDepth=clamp(cp.z/cp.w*.5+.5,0.,1.); }`;
export default {
  id: 'crystal', name: 'Crystal', family: 'matter', blurb: 'Tap it, it rings. Wait, it grows.', color: 0xb59cff, radius: .095, body: 'float', hover: .15,
  create(ctx, body) {
    const V = () => new THREE.Vector3(), v4 = () => Array.from({ length: N }, () => new THREE.Vector4()), u = { uK: { value: v4() }, uX: { value: v4() }, uEye: { value: V() }, uMV: { value: new THREE.Matrix4() }, uPr: { value: new THREE.Matrix4() }, uGlow: { value: 1 }, uT2: { value: 0 }, ...roomUniforms() };
    const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: u, side: THREE.BackSide }), mesh = new THREE.Mesh(new THREE.BoxGeometry(2 * E, 2 * E, 2 * E), mat), root = new THREE.Group(); mesh.frustumCulled = false; root.add(mesh);
    const K = Array.from({ length: N }, (_, i) => { const g = i * 2.39996, y = i === 0 ? 1 : 1 - 2 * (i + .2) / (N + .2), r = Math.sqrt(Math.max(0, 1 - y * y)), d = new THREE.Vector3(Math.cos(g) * r + .12 * Math.sin(i * 7), y + .22, Math.sin(g) * r).normalize(), up = clamp(d.y, -1, 1), L = i === 0 ? .102 : (.052 + .030 * Math.abs(Math.sin(i * 3.7))) * (1 + .22 * up); return { d, L0: L, L: 0, R: (i === 0 ? .0175 : .0085 + .0065 * Math.abs(Math.sin(i * 5.3))), hit: 0, sk: Math.abs(Math.sin(i * 12.99)) % 1, g: 0, born: i * .045, bend: V(), bv: V() }; });
    const em = { pos: V(), color: new THREE.Color(.66, .58, 1), power: .12 }, t1 = V(), t2 = V(), wob = new Spring(2.6, .16); let age = 0, still = 0, last = V(), swell = 0; const SC = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28];
    const TS = [], iq = new THREE.Quaternion(), own = p => p.applyQuaternion(iq.copy(root.quaternion).invert());
    const near = p => { let b = 0, bd = 9; K.forEach((k, i) => { const s = clamp(p.dot(k.d), 0, k.L), d = t2.copy(k.d).multiplyScalar(s).distanceTo(p) - k.R; if (d < bd) { bd = d; b = i; } }); return [b, bd]; };
    const ring = (i, a) => { const k = K[i]; k.hit = Math.min(1.3, k.hit + a); ctx.sound.play('chime', { gain: .25 + .5 * a, pitch: Math.pow(2, SC[N - 1 - i] / 12), pos: body.pos, id: 'crystal' }); };
    return { object: root, emitters: [em], solids: [mesh], explode: 0,
      update(ctx, B) { const dt = Math.min(ctx.dt, 1 / 30); age += dt; roomUpdate(u, ctx); u.uT2.value += dt; u.uGlow.value = damp(u.uGlow.value, .6 + .8 * B.energy - .4 * B.mood.asleep, 3, dt); TS.length = 0; for (const t of B.touches) TS.push({ ...t, p: own(t.p.clone()), v: t.v }); let tip = null; for (const t of TS) if (t.finger < 5 && (!tip || t.near + t.depth > tip.near + tip.depth)) tip = t;
        still = tip && tip.v.length() < .07 ? still + dt : 0; let grow = -1; if (still > .5) grow = near(tip.p)[0]; swell = damp(swell, B.stretch.amount, 6, dt); let tot = 0;
        for (let i = 0; i < N; i++) { const k = K[i], want = k.L0 * (1 + .55 * swell) * (1 + .18 * clamp(B.energy - .5, 0, 1)); if (i === grow) k.g = Math.min(k.g + dt * .030, clamp(tip.p.dot(k.d) - want - .006, 0, .055)); else k.g = damp(k.g, 0, .35, dt); const T = (age > k.born ? want : .002) + k.g; k.L = damp(k.L, T, age < 2 ? 6 : 10, dt); k.hit = damp(k.hit, 0, 1.5, dt); tot += k.hit;
          t1.set(0, 0, 0); for (const t of TS) { const s = clamp(t.p.dot(k.d), 0, k.L); t2.copy(k.d).multiplyScalar(s).sub(t.p); const d = t2.length() - k.R - t.r; if (d < 0) t1.addScaledVector(t2.normalize(), -d * 9); } k.bv.addScaledVector(k.bend, -900 * dt).addScaledVector(t1, 900 * dt).multiplyScalar(Math.exp(-9 * dt)); k.bend.addScaledVector(k.bv, dt).clampLength(0, .35); t1.copy(k.d).add(k.bend).normalize(); u.uK.value[i].set(t1.x, t1.y, t1.z, Math.min(k.L, .150)); u.uX.value[i].set(k.R * (1 + .15 * swell) * Math.min(1, .3 + k.L / k.L0 * .7), k.hit, k.sk, 0); }
        root.rotation.y += dt * (.10 + .12 * B.energy); root.rotation.z = wob.to(0, dt) * .12; const c = ctx.camera; c.updateMatrixWorld(); mesh.updateWorldMatrix(true, false); u.uEye.value.copy(c.position); mesh.worldToLocal(u.uEye.value); u.uMV.value.multiplyMatrices(c.matrixWorldInverse, mesh.matrixWorld); u.uPr.value.copy(c.projectionMatrix); em.power = .07 + .05 * u.uGlow.value + Math.min(.5, tot * .30);
      },
      poke(t) { if (t) { const [i] = near(own(t.p.clone())); ring(i, 1); wob.kick(3); } }, clap() { K.forEach((k, i) => setTimeout(() => ring(i, .5), 45 * i)); }, wave() { K.forEach((k, i) => { k.hit = .6; }); wob.kick(6); }, throw() { wob.kick(5); }, snap() { K.forEach(k => { k.hit = .9; k.L *= .7; }); }, beat(b) { K[(Math.random() * N) | 0].hit += b * .8; }, bounce(h) { ring(3, h); wob.kick(h * 8); },
      dispose() { mesh.geometry.dispose(); mat.dispose(); } };
  },
};
