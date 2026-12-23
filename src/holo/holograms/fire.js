// A flame that burns on nothing. Raymarched gas: a hot tongue torn by rising curl noise, blackbody colour, blue root, embers that ride
// the same wind. A hand parts it, a fast hand drags it sideways, holding it chokes it to smoke, a clap lights it again.
import * as THREE from 'three';
import { damp, clamp, touchUniforms, GLSL_TOUCH, GLSL_NOISE, GLSL_BLACKBODY } from '../kit/common.js';
const BX = .085, BY = .15, NE = 90;
const VERT = `varying vec3 p; void main(){ p=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`;
const FRAG = `
uniform vec3 uEye; uniform mat4 uMV,uPr; uniform float uPow,uSmoke,uClock,uPuff; uniform vec3 uBend,uAmb; varying vec3 p;
${GLSL_TOUCH}
${GLSL_NOISE}
${GLSL_BLACKBODY}
// returns x heat, y smoke, z how blue the root burns
vec3 flame(vec3 q){ float h=(q.y+.115)/.225; if(h<-.05||h>1.25) return vec3(0.); float up=clamp(h,0.,1.2);
 q.xz-=uBend.xz*up*up*1.0; float hole=1.; for(int i=0;i<uTN;i++){ vec3 d=q-uT[i].xyz; d.y*=q.y>uT[i].y?.38:1.; float a=clamp(uT[i].w,0.,1.), l=length(d); float rr=uTV[i].w+.006; q-=d/(l+.004)*a*.021*exp(-l*l/.0011); hole*=1.-a*(1.-smoothstep(rr*.7,rr*1.9,l)); }
 vec3 w=vec3(q.x,q.y-uClock*.23,q.z); float amp=.004+.021*smoothstep(0.,.8,up); vec3 n1=vec3(gnoise(w*16.),0.,gnoise(w*16.+40.))*amp*1.8+vec3(gnoise(w*vec3(38.,27.,38.)+9.),0.,gnoise(w*vec3(38.,27.,38.)+70.))*amp*.9; q+=n1;
 // a teardrop closed at the root, and two shorter tongues that lean out of it and lick back
 float Lh=.62+.36*uPow, u0=max(up,0.), body=pow(u0,.62)*(1.+.8*exp(-u0*9.)); float R=.088*uPow*body*pow(max(1.-up/Lh,0.),.86); float r=length(q.xz*vec2(1.,1.12));
 for(int k=0;k<2;k++){ float s=k==0?1.:-1., L2=Lh*(.62+.16*sin(uClock*(1.7+.6*float(k))+s*2.)); vec2 o=vec2(s*(.010+.030*u0),s*.008*sin(uClock*1.3+s)); float R2=.064*uPow*body*pow(max(1.-up/L2,0.),.8), r2=length(q.xz-o); if(R2-r2>R-r){ R=R2; r=r2; } } float lick=gnoise(vec3(q.x*52.,(q.y-uClock*.31)*24.,q.z*52.)); float d=(R-r)/.013+lick*(.35+1.5*up); float heat=smoothstep(-.25,1.35,d)*step(.001,R)*smoothstep(-.02,.05,h)*hole;
 float s=smoothstep(.1,1.,1.-r/(.012+.045*up)+gnoise(vec3(q.x*30.,(q.y-uClock*.10)*22.,q.z*30.))*1.1)*smoothstep(.02,.3,up)*(1.-smoothstep(.85,1.2,up))*uSmoke*hole; return vec3(heat,s,exp(-up*13.)); }
float hash(vec2 v){ return fract(sin(dot(v,vec2(12.9898,78.233)))*43758.5453); }
void main(){ vec3 ro=uEye, rd=normalize(p-uEye), m=1./rd, n=m*ro, k=abs(m)*vec3(${BX},${BY},${BX}); float t0=max(max(max(-n.x-k.x,-n.y-k.y),-n.z-k.z),0.), t1=min(min(-n.x+k.x,-n.y+k.y),-n.z+k.z); if(t1<t0) discard;
 const int S=46; float dt=(t1-t0)/float(S), t=t0+dt*hash(gl_FragCoord.xy+fract(uClock)*61.); vec3 c=vec3(0.); float T=1., zd=t1, wz=0.;
 for(int i=0;i<S;i++){ vec3 q=ro+rd*t; vec3 f=flame(q); if(f.x+f.y>.004){ float a=1.-exp(-(f.x*48.+f.y*55.)*dt); float core=pow(f.x,1.7); vec3 e=blackbody(1250.+1450.*core*(.75+.25*uPow))*(.25+7.5*core*core+1.6*f.x); e=mix(e,vec3(.06,.19,1.)*1.6*f.x,f.z*.85); e*=f.x*60.; vec3 sm=(uAmb*.9+.035+vec3(1.,.42,.12)*uPow*.16)*f.y*55.; c+=T*(e*1.15+sm)*dt; T*=1.-a*.86; if(wz<=0.){ zd=t; wz=1.; } if(T<.03) break; } t+=dt; }
 float al=1.-T; if(al+max(c.r,c.g)<.003) discard; c+=vec3(1.,.8,.45)*uPuff*al; gl_FragColor=vec4(c,al); vec4 cp=uPr*uMV*vec4(ro+rd*zd,1.); gl_FragDepth=clamp(cp.z/cp.w*.5+.5,0.,1.); }`;
export default {
  id: 'fire', name: 'Fire', family: 'energy', blurb: 'Part it, choke it, clap to relight it', color: 0xff8a2a, radius: .095, body: 'float', hover: .17,
  create(ctx, body) {
    const tu = touchUniforms(), u = Object.assign({ uEye: { value: new THREE.Vector3() }, uMV: { value: new THREE.Matrix4() }, uPr: { value: new THREE.Matrix4() }, uPow: { value: 1 }, uSmoke: { value: .1 }, uClock: { value: Math.random() * 30 }, uPuff: { value: 0 }, uBend: { value: new THREE.Vector3() }, uAmb: { value: new THREE.Color(.15, .15, .18) } }, tu.uniforms);
    const add = { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }, mat = new THREE.ShaderMaterial({ ...add, vertexShader: VERT, fragmentShader: FRAG, uniforms: u, side: THREE.BackSide, depthWrite: false });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(2 * BX, 2 * BY, 2 * BX), mat); mesh.frustumCulled = false; mesh.renderOrder = 1;
    const ep = new Float32Array(NE * 3), ea = new Float32Array(NE * 2), ev = Array.from({ length: NE }, () => new THREE.Vector3()), eg = new THREE.BufferGeometry(); eg.setAttribute('position', new THREE.BufferAttribute(ep, 3)); eg.setAttribute('a', new THREE.BufferAttribute(ea, 2));
    const em = new THREE.ShaderMaterial({ ...add, depthWrite: false, uniforms: { uS: { value: 900 } }, vertexShader: `attribute vec2 a; varying float l; uniform float uS; void main(){ l=a.x; vec4 mv=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*mv; gl_PointSize=a.x>0.?max(1.6,uS*.0021*a.y/-mv.z):0.; }`, fragmentShader: `varying float l; ${GLSL_BLACKBODY} void main(){ float d=length(gl_PointCoord-.5)*2.; float s=smoothstep(1.,.1,d); if(s<.01) discard; gl_FragColor=vec4(blackbody(900.+1500.*l)*s*(.4+7.*l*l),s*.5*l); }` });
    const pts = new THREE.Points(eg, em); pts.frustumCulled = false; pts.renderOrder = 2; const root = new THREE.Group(); root.add(mesh, pts); let ei = 0, eacc = 0;
    let pow = .2, smoke = .1, out = false, puff = 0, choke = 0, flick = 0; const bend = u.uBend.value, bv = new THREE.Vector3(), w = new THREE.Vector3(), g = new THREE.Vector3();
    const spark = (n, p, s) => { while (n-- > 0) { const i = ei++ % NE; ep[i * 3] = p.x + (Math.random() - .5) * .03; ep[i * 3 + 1] = p.y + (Math.random() - .5) * .03; ep[i * 3 + 2] = p.z + (Math.random() - .5) * .03; ev[i].randomDirection().multiplyScalar(s * Math.random()); ev[i].y = Math.abs(ev[i].y) + .05; ea[i * 2] = .7 + .3 * Math.random(); ea[i * 2 + 1] = .5 + Math.random(); } };
    const light = () => { if (out) ctx.sound.play('ignite', { gain: .7, pos: body.pos, id: 'fire' }); out = false; puff = 1; pow = Math.max(pow, .5); spark(26, g.set(0, -.05, 0), .5); }, base = new THREE.Vector3(0, -.03, 0);
    return { object: root, emitters: [{ pos: new THREE.Vector3(0, -.03, 0), color: new THREE.Color(1, .42, .11), power: 1 }], solids: [],
      update(ctx, B) { const dt = Math.min(ctx.dt, 1 / 30), T = ctx.t; tu.tick(ctx, B);
        const holding = B.held ? 1 : 0; choke = clamp(choke + dt * (holding ? .9 : -1.2), 0, 1); if (choke >= 1 && !out) { out = true; smoke = 1.3; ctx.sound.play('snuff', { gain: .6, pos: B.pos, id: 'fire' }); }
        flick = damp(flick, Math.random() * 2 - 1, 9, dt); const want = out ? .0 : clamp(.80 + .28 * B.energy + .07 * flick - .35 * B.mood.asleep - .75 * choke, .12, 1.35); pow = damp(pow, want, out ? 6 : 4, dt); smoke = damp(smoke, out ? .55 : .06 + .3 * choke, out ? .5 : 2, dt); puff *= Math.exp(-5 * dt);
        u.uPow.value = pow < .02 ? 0 : pow; u.uSmoke.value = smoke; u.uPuff.value = puff; u.uClock.value += dt * (1 + .35 * pow);
        // wind: its own speed through the air, and every hand that sweeps by
        B.dirToLocal(w.copy(B.vel), w).multiplyScalar(-.16); for (const t of B.touches) { const k = (t.depth > 0 ? 1 : t.near * .6); w.addScaledVector(t.v, .13 * k); } w.y = 0; w.clampLength(0, .09); w.x += .006 * Math.sin(T * .9) + .004 * Math.sin(T * 2.3); w.z += .005 * Math.sin(T * 1.1 + 2); bv.addScaledVector(g.copy(w).sub(bend), 60 * dt).multiplyScalar(Math.exp(-7 * dt)); bend.addScaledVector(bv, dt);
        if (!out) { eacc += dt * (5 + 16 * pow * B.energy); while (eacc > 1) { eacc--; spark(1, base, .05); } }
        for (let i = 0; i < NE; i++) { if (ea[i * 2] <= 0) continue; ea[i * 2] -= dt * (.45 + .3 * ea[i * 2 + 1]); const v = ev[i], x = ep[i * 3], y = ep[i * 3 + 1], z = ep[i * 3 + 2]; v.x += (Math.sin(y * 55 + T * 3 + i) * .5 + bend.x * 9 - v.x * 1.6) * dt; v.z += (Math.cos(y * 49 - T * 2.6 + i) * .5 + bend.z * 9 - v.z * 1.6) * dt; v.y += (.32 - v.y) * 2.2 * dt; for (const t of B.touches) { const dx = x - t.p.x, dy = y - t.p.y, dz = z - t.p.z, d = Math.hypot(dx, dy, dz) + 1e-4; if (d < .035) { const q = (1 - d / .035) * 5 * dt / d; v.x += dx * q; v.y += dy * q; v.z += dz * q; v.addScaledVector(t.v, dt * 5); } } ep[i * 3] += v.x * dt; ep[i * 3 + 1] += v.y * dt; ep[i * 3 + 2] += v.z * dt; } eg.attributes.position.needsUpdate = eg.attributes.a.needsUpdate = true;
        const st = B.stretch.amount; root.scale.set(1 - .1 * st, 1 + .45 * st, 1 - .1 * st);
        const c = ctx.camera; c.updateMatrixWorld(); mesh.updateWorldMatrix(true, false); u.uEye.value.copy(c.position); mesh.worldToLocal(u.uEye.value); u.uMV.value.multiplyMatrices(c.matrixWorldInverse, mesh.matrixWorld); u.uPr.value.copy(c.projectionMatrix); em.uniforms.uS.value = (ctx.settings.outH || 720) * c.projectionMatrix.elements[5]; if (ctx.room?.light) u.uAmb.value.copy(ctx.room.light.ambient);
        this.emitters[0].power = Math.max(0, pow * pow * (.95 + .12 * flick) + puff * .8); this.emitters[0].pos.set(bend.x * .3, -.03, bend.z * .3); },
      poke(t) { if (out) return light(); spark(12, t ? t.p : base, .4); puff = Math.max(puff, .25); }, clap() { light(); }, wave(d) { spark(18, base, .5); }, throw() { spark(14, base, .3); }, snap() { light(); }, beat(k) { puff = Math.max(puff, k * .4); }, bounce(h) { spark(30 * h | 0, g.set(0, -.09, 0), .6); puff = Math.max(puff, h * .6); },
      dispose() { mesh.geometry.dispose(); mat.dispose(); eg.dispose(); em.dispose(); } };
  },
};
