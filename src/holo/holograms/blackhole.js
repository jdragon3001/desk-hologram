// A small black hole over the desk. Every pixel's light ray is really bent (Schwarzschild null geodesic, integrated in the shader), so the far
// side of the disc rises over the top and the room behind it is dragged into rings. A finger feeds it: gas is torn off and spirals in.
import * as THREE from 'three';
import { damp, clamp, Spring, touchUniforms, GLSL_TOUCH, GLSL_NOISE, GLSL_BLACKBODY } from '../kit/common.js';
const RS = .0150, E = .165; // Schwarzschild radius and half the drawing box, metres
const VERT = `varying vec3 p; void main(){ p=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`;
const FRAG = `
uniform vec3 uEye; uniform mat4 uMV,uPr; uniform vec2 uRes; uniform float uHeat,uFeed,uClock,uFlare,uThick; uniform vec4 uTilt; varying vec3 p;
${GLSL_TOUCH}
${GLSL_NOISE}
${GLSL_BLACKBODY}
const float RI=2.75, RO=7.7, RS_M=${RS.toFixed(4)};
// gas shearing at Keplerian speed: two copies that fade over each other, so it never winds up and never visibly repeats
float gas(float r,float a){ float om=2.6/pow(r,1.5), s=0., w=0.; for(int k=0;k<2;k++){ float ph=uClock*.16+float(k)*.5, c=fract(ph), id=floor(ph)+float(k)*37.; float A=a-om*(c-.5)*22.; float wt=1.-abs(2.*c-1.);
  vec3 q=vec3(cos(A)*2.1,sin(A)*2.1,r*2.3+id*7.3); float n=fbm(q*1.1)+.55*gnoise(vec3(q.xy*3.2,r*9.+id)); s+=wt*n; w+=wt; } return s/w; }
// the plane of the disc rises to meet a finger, and rings run out from each touch
float lift(vec3 q){ float h=0.; vec3 m=q*RS_M; for(int i=0;i<uTN;i++){ vec3 f=uT[i].xyz/RS_M; vec2 d=q.xz-f.xz; h+=(uT[i].w>0.?1.:.35)*abs(uT[i].w)*clamp(f.y,-1.3,1.3)*exp(-dot(d,d)/4.); } h=clamp(h,-1.3,1.3); if(uFlare>.02) h+=1.5*min(uFlare,1.)*rippleAt(vec3(m.x,0.,m.z),.13,.013); float l=length(q.xz); return h*smoothstep(RI*.9,RI*1.7,l)*(1.-smoothstep(RO*.62,RO*1.02,l)); }   // flat again at the rim, or the bump is cut off there
vec4 disc(vec3 q,vec3 dir){ float r=length(q.xz), a=atan(q.z,q.x); if(r<RI*.86||r>RO*1.12) return vec4(0.);
  float n=gas(r,a), edge=smoothstep(RI*.9,RI*1.18,r)*(1.-smoothstep(RO*(.50+.22*n),RO*(1.02+.1*n),r)); float d=edge*clamp(.50+1.35*n,0.,1.6);
  float hot=0.; for(int i=0;i<uTN;i++){ vec3 f=uT[i].xyz/RS_M; vec2 fd=q.xz-f.xz*min(1.,RO*.95/max(length(f.xz),.1)); hot+=abs(uT[i].w)*2.6*exp(-dot(fd,fd)/1.7); if(uT[i].w<=0.) continue; float r0=clamp(length(f.xz),RI*1.2,RO*1.35), a0=atan(f.z,f.x); if(r>r0+.7) continue; float lg=log(r0/max(r,.1)); float da=mod(a-a0+3.4*lg*1.6+3.14159,6.28318)-3.14159; hot+=uT[i].w*exp(-da*da/(.05+.20*lg))*smoothstep(r0+.7,r0-.2,r)*(.7+.9*gnoise(vec3(da*5.,r*3.+uClock*5.,uClock))); }
  hot=max(hot,0.); hot+=2.*uFlare*max(0.,rippleAt(vec3(q.x,0.,q.z)*RS_M,.13,.013));
  float beta=.52/sqrt(max(r-1.,.6)); vec3 vdir=normalize(vec3(q.z,0.,-q.x)); float D=sqrt(1.-beta*beta)/(1.-beta*dot(vdir,-dir)); float g=D*sqrt(max(1.-1./r,.02));
  float T=(4300.+2600.*uHeat)*pow(RI/r,.75)*g; float I=pow(g,3.)*pow(RI/r,1.55)*(d*(1.5+1.1*uHeat)+hot*2.4); vec3 c=blackbody(T+hot*1500.)*I; float al=clamp(d*.9+min(hot,1.)*.7,0.,.94); return vec4(c*3.2,al); }
void main(){ vec3 ro=uEye/${RS.toFixed(4)}, rd=normalize(p-uEye); float B=${(E / RS).toFixed(3)}; float tc=-dot(ro,rd), b=length(ro+rd*tc); if(b>B) discard; float h0=sqrt(B*B-b*b); vec3 x=ro+rd*(tc-h0), v=rd; vec3 hv=cross(x,v); float h2=dot(hv,hv);
  vec4 acc=vec4(0.); bool fell=false; bool warm=uTN>0||uFlare>.02; float y0=x.y-(warm?lift(x):0.); float minr=1e3; vec3 near=x;
  for(int i=0;i<110;i++){ float r=length(x); if(r<1.02){ fell=true; break; } if(r>B*1.02&&dot(x,v)>0.) break; float dt=clamp(r*.115,.045,1.); vec3 a=-1.5*h2*x/pow(r,5.); vec3 v1=v+a*dt; vec3 x1=x+(v+v1)*.5*dt; if(r<minr){ minr=r; near=x; }
    float y1=x1.y; if(warm&&abs(x1.y)<4.) y1-=lift(x1); if(y0*y1<0.){ float k=y0/(y0-y1); vec4 s=disc(mix(x,x1,k),normalize(v)); acc.rgb+=(1.-acc.a)*s.rgb; acc.a+=(1.-acc.a)*s.a; if(acc.a>.98) break; }
    // thin glowing haze around the plane gives the disc body
    float rr=length(x.xz); float hz=exp(-pow(abs(x.y)/(.10*rr*uThick),1.5))*smoothstep(RI*.8,RI*1.3,rr)*(1.-smoothstep(RO*.45,RO,rr)); acc.rgb+=(1.-acc.a)*blackbody(4200.+1500.*uHeat)*hz*dt*.055*(1.+uHeat);
    x=x1; v=v1; y0=y1; }
  vec3 bg=vec3(0.); float cov=0.;
  if(fell) cov=1.; // the room behind is bent by the engine itself (ctx.render.warps), so it keeps its own light
  // light that skims the photon sphere piles up into one hair-thin ring
  float ring=fell?0.:exp(-pow((minr-1.5)/.10,2.)); acc.rgb+=(1.-acc.a)*blackbody(5600.)*ring*(.55+.8*uHeat);
  vec3 col=acc.rgb+(1.-acc.a)*bg*cov; float al=acc.a+(1.-acc.a)*cov; gl_FragColor=vec4(col,al); vec4 cp=uPr*uMV*vec4(near*${RS.toFixed(4)},1.); gl_FragDepth=clamp(cp.z/cp.w*.5+.5,0.,1.); }`;
export default {
  id: 'blackhole', name: 'Black hole', family: 'energy', blurb: 'Feed it with a fingertip', color: 0xffb070, radius: .115, body: 'float', hover: .16,
  create(ctx, body) {
    const tu = touchUniforms(), u = Object.assign({ uEye: { value: new THREE.Vector3() }, uMV: { value: new THREE.Matrix4() }, uPr: { value: new THREE.Matrix4() }, uRes: { value: new THREE.Vector2(1920, 1080) }, uHeat: { value: .4 }, uFeed: { value: 0 }, uClock: { value: Math.random() * 40 }, uFlare: { value: 0 }, uThick: { value: 1 }, uTilt: { value: new THREE.Vector4() } }, tu.uniforms);
    const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: u, transparent: true, side: THREE.BackSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(2 * E, 2 * E, 2 * E), mat), tilt = new THREE.Group(); mesh.frustumCulled = false; tilt.add(mesh); tilt.rotation.set(.20, 0, -.16);
    const inv = new THREE.Matrix4(), q = new THREE.Vector3(), sp = new Spring(1.1, .28), puff = new Spring(2.2, .3), v2 = new THREE.Vector2(); let heat = .4, feed = 0, flare = 0;
    const em = { pos: new THREE.Vector3(), color: new THREE.Color(1, .62, .34), power: .5 }, bend = { pos: new THREE.Vector3(), radius: .001, strength: .9, kind: 0 }; ctx.render?.warps?.push(bend);
    const dq = new THREE.Vector3();
    return { object: tilt, emitters: [em], solids: [],
      distance(p) { dq.copy(p).applyMatrix4(inv); return Math.hypot(Math.max(0, Math.hypot(dq.x, dq.z) - RS * 7.2), dq.y) - .024; }, // the disc you see, not a ball round it
      update(ctx, B) { const dt = Math.min(ctx.dt, 1 / 30); tu.tick(ctx, B); tilt.updateMatrix(); inv.copy(tilt.matrix).invert();
        // touches arrive in body space; the disc is tilted inside it
        for (let i = 0; i < u.uTN.value; i++) { const t = u.uT.value[i]; q.set(t.x, t.y, t.z).applyMatrix4(inv); t.x = q.x; t.y = q.y; t.z = q.z; }
        let f = 0; for (const t of B.touches) if (t.depth > 0) f = Math.max(f, clamp(.35 + t.v.length() * 1.5, 0, 1)); feed = damp(feed, f, f > feed ? 14 : 1.4, dt); flare *= Math.exp(-1.6 * dt);
        heat = damp(heat, clamp(.28 + .30 * B.energy + .55 * feed + .4 * flare - .3 * B.mood.asleep, .04, 1.5), 5, dt); u.uHeat.value = heat; u.uFeed.value = feed; u.uFlare.value = flare; u.uClock.value += dt * (.75 + .7 * heat + feed); u.uThick.value = 1 + puff.to(0, dt) + .5 * feed;
        tilt.rotation.x = .20 + sp.to(clamp(-B.vel.z * .9, -.6, .6), dt) + .035 * Math.sin(ctx.t * .31); tilt.rotation.z = -.16 + .03 * Math.sin(ctx.t * .23 + 1.); tilt.scale.setScalar(1 + .12 * puff.x + (B.stretch.amount > .01 ? .1 * B.stretch.amount : 0));
        const c = ctx.camera; c.updateMatrixWorld(); mesh.updateWorldMatrix(true, false); u.uEye.value.copy(c.position); mesh.worldToLocal(u.uEye.value); u.uMV.value.multiplyMatrices(c.matrixWorldInverse, mesh.matrixWorld); u.uPr.value.copy(c.projectionMatrix);
        const rt = ctx.renderer.getRenderTarget(); if (ctx.settings.outW) u.uRes.value.set(ctx.settings.outW, ctx.settings.outH); else ctx.renderer.getDrawingBufferSize(u.uRes.value);
        bend.pos.copy(B.pos); bend.radius = RS * 2.45 * B.scale * (B.appear ?? 1); em.power = .22 + .55 * heat; em.color.setRGB(1, .56 + .12 * heat, .28 + .16 * heat); },
      poke(t) { if (t) { q.copy(t.p).applyMatrix4(inv); q.y = 0; tu.ripple(q); } flare = Math.min(1.4, flare + .7); puff.kick(3); }, clap() { flare = 1.6; puff.kick(9); }, wave() { flare = 1; puff.kick(5); }, throw() { flare = 1; }, snap() { puff.kick(-7); flare = 1.4; }, beat(k) { puff.kick(k * 3); }, bounce(h) { puff.kick(h * 5); },
      dispose() { const w = ctx.render?.warps, i = w?.indexOf(bend) ?? -1; if (i >= 0) w.splice(i, 1); mesh.geometry.dispose(); mat.dispose(); } };
  },
};
