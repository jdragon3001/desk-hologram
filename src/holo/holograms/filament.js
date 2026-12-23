// One hair of light wound into a ball, coming undone at one end. Two hands draw it out into strands; let go and it winds itself up.
import * as THREE from 'three';
import { Spring, damp, clamp } from '../kit/common.js';
import { createThreads } from '../kit/threads.js';
const N = 74, M = 72, R = .088, V = (...a) => new THREE.Vector3(...a);
const SHAPE = `uniform float uT0,uFree,uPull,uBr,uLen; uniform vec3 uPole,uAxis,uDrift; uniform vec2 uSwell;
mat3 frame(vec3 y){ vec3 x=normalize(cross(abs(y.z)<.9?vec3(0.,0.,1.):vec3(1.,0.,0.),y)); return mat3(x,y,cross(x,y)); }
vec3 ring(float f,float a){ float c=1.-2.*f, s=sqrt(max(0.,1.-c*c)); return vec3(s*cos(a),c,s*sin(a)); }
vec4 threadRest(int id,float s,vec4 h){ float f=(float(id)+s+.15)/${N}.3, n=float(id)/${(N - 1).toFixed(1)}; mat3 F=frame(uPole); float a=6.28318*s+uT0*.35; float w=1.+uSwell.x*sin(n*9.-uSwell.y)+.012*sin(uT0*1.3+n*5.);
 vec3 p=F*ring(f,a)*${R}*w; float loose=smoothstep(1.-uFree-.10*h.x,1.-uFree+.16,n); float cut=mix(1.,.30+.22*h.y,loose); float u=max(0.,s-cut)/max(1.-cut,.001);
 if(loose>0.&&u>0.){ float a0=6.28318*cut+uT0*.35; vec3 q=ring(f,a0), t=vec3(-sin(a0),0.,cos(a0)); vec3 P=F*q*${R}*w, T=F*t; float L=(.055+.085*h.z)*uLen*(.35+.65*loose); vec3 d=normalize(uDrift+(h.xyz-.5)*.9); float e=u*u; vec3 o=P+T*L*u*(1.-.45*u)+d*L*e*1.15; float g=uT0*(1.1+h.w)+h.x*30.; o+=(F[0]*sin(u*5.+g)+F[2]*cos(u*4.3+g*.9))*.016*e*(.6+uLen*.5); p=mix(p,o,smoothstep(0.,.12,u)); }
 if(uPull>.001){ mat3 G=frame(uAxis); float k=h.x*6.2832, x=s*2.-1.; float sw=1.-x*x; float rr=(.006+.050*sqrt(h.y))*mix(.35,1.,sw)+.004*sin(x*9.+uT0*3.+h.z*20.); float tw=k+x*(1.6-uPull)+uT0*.25; vec3 S=G*vec3(cos(tw)*rr,x*(.085+.085*uPull)*(.9+.1*h.w),sin(tw)*rr); p=mix(p,S,smoothstep(0.,1.,clamp(uPull*1.9-h.w*.5,0.,1.))); }
 float hot=.34+.30*uBr+.5*smoothstep(.6,1.,u)*loose; return vec4(p,hot); }
vec4 threadDash(int id,int l,vec4 h){ float k=fract(uT0*(.05+.10*h.x)+h.y+float(l)*.5); return vec4(k,.010+.012*h.z,.00042,(.5+uBr)*step(.45,h.w)*sin(k*3.1416)); }`;
export default {
  id: 'filament', name: 'Filament orb', family: 'energy', blurb: 'Draw it apart, watch it wind up again', color: 0xff5a28, radius: .10, body: 'float', hover: .16,
  create(ctx) {
    const u = { uT0: { value: 0 }, uFree: { value: .28 }, uPull: { value: 0 }, uBr: { value: .4 }, uLen: { value: 1 }, uPole: { value: V(.25, .82, .5).normalize() }, uAxis: { value: V(1, 0, 0) }, uDrift: { value: V(.7, -.6, .1) }, uSwell: { value: new THREE.Vector2() } };
    const th = createThreads({ count: N, points: M, shape: SHAPE, uniforms: u, dashLayers: 2, width: .00085, minPx: 1.5, color: [1, .085, .045], hot: [1, .52, .10], tint: [1, .20, .02], light: 1.05, dashLight: .9, cover: 1, glows: 1, depthR: R, back: .55, shutter: .5, stiffness: 300, damping: 7, inertia: .65 });
    const em = [{ pos: V(0, 0, 0), color: new THREE.Color(1, .22, .07), power: .7, radius: .07 }], pull = new Spring(2.6, .5), len = new Spring(1.6, .35, 1), swell = new Spring(5, .16), lv = V(), a = V(), mo = { acc: V(), vel: V(), spin: V() }; let free = .28, extra = 0, T = 3, b = .4, tu = 0;
    return { object: th.object, emitters: em,
      update(ctx, B) {
        const dt = ctx.dt; tu = damp(tu, 0, .8, dt); T += dt * (.6 + B.energy * .9 + tu); const slow = .5 + .5 * Math.sin(T * .23); extra = damp(extra, 0, .55, dt); free = damp(free, clamp(.20 + .16 * slow + extra + B.vel.length() * .5 - .16 * B.mood.asleep, .04, .85), 2.2, dt); u.uFree.value = free;
        u.uPull.value = clamp(pull.to(B.stretch.amount > .02 ? Math.min(1.1, B.stretch.amount * 1.4) : 0, dt), 0, 1.3); if (B.stretch.amount > .02) u.uAxis.value.copy(B.stretch.axis).normalize(); b = damp(b, clamp(B.energy * .8 + (ctx.audio.on ? ctx.audio.bass : 0) * .6, .1, 1.5), 6, dt); u.uBr.value = b; u.uLen.value = Math.max(.2, len.to(.8 + .5 * B.energy, dt)); u.uT0.value = T; u.uSwell.value.set(swell.to(0, dt) * .02, T * 9);
        u.uPole.value.set(Math.sin(T * .19) * .5, .8, .45 + .25 * Math.cos(T * .13)).normalize(); B.dirToLocal(a.copy(B.vel).multiplyScalar(-2.4), a); u.uDrift.value.set(.65 * Math.cos(T * .11), -.62, .4 * Math.sin(T * .11)).add(a).clampLength(0, 1.6);
        mo.acc.copy(B.vel).sub(lv).divideScalar(Math.max(dt, 1e-3)).clampLength(0, 25); lv.copy(B.vel); B.dirToLocal(mo.acc, mo.acc); B.dirToLocal(B.vel, mo.vel); B.dirToLocal(B.angVel, mo.spin); th.glow[0]?.set(0, 0, 0, .05 + .06 * b); th.touches(B.touches, dt); th.backdrop(ctx.renderer, ctx.frame?.tex, dt); th.update(ctx.renderer, dt, mo); em[0].power = .45 + .45 * b;
      },
      poke(t) { if (t) th.ripple(t.p, 1.1); swell.kick(22); extra = Math.min(.5, extra + .16); ctx.sound.play('pluck', { gain: .4, pitch: .7 + free, id: 'filament' }); }, hold() { extra += .1; }, throw() { extra = .5; len.kick(5); }, snap() { swell.kick(40); len.kick(9); extra = .4; tu = 6; }, clap() { extra = .6; swell.kick(50); th.ripple(V(), 1.3); }, wave() { extra = .55; len.kick(7); }, spin() { tu = 5; extra = .3; }, beat(k) { swell.kick(k * 12); }, bounce(k) { swell.kick(k * 30); extra += k * .2; },
      dispose() { th.dispose(); } };
  },
};
