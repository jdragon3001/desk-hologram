// Shared by all holograms: springs, touch → shader uniforms, noise GLSL. Import what you need.
import * as THREE from 'three';
export const clamp = THREE.MathUtils.clamp, damp = THREE.MathUtils.damp, lerp = THREE.MathUtils.lerp;
/** Damped spring, stable at any dt. s = new Spring(freqHz, damping 0..1+); s.to(target, dt) -> value; s.kick(v) */
export class Spring { constructor(f = 3, z = .4, x = 0) { this.f = f; this.z = z; this.x = x; this.v = 0; }
  to(t, dt) { const w = 6.2832 * this.f, k = 1 + 2 * dt * this.z * w, h = dt * w * w, d = 1 / (k + dt * h), x = (k * this.x + dt * this.v + dt * h * t) * d; this.v = (this.v + h * (t - this.x)) * d; return this.x = x; } kick(v) { this.v += v; } }
export const MAX_T = 10, MAX_R = 6;
/** Touch for shaders, body-local metres. uniforms: uT[MAX_T] xyz + strength (negative = near, not touching), uTV[MAX_T] velocity + radius, uR[MAX_R] ripple origin + age (<0 off). Call tick(ctx, body) each frame, poke(t) from your poke(). */
export function touchUniforms() {
  const v4 = n => Array.from({ length: n }, () => new THREE.Vector4(0, 0, 0, 0)), uT = v4(MAX_T), uTV = v4(MAX_T), uR = v4(MAX_R).map(v => (v.w = -1, v)); let ri = 0; const soft = new Map();
  return { uniforms: { uT: { value: uT }, uTV: { value: uTV }, uTN: { value: 0 }, uR: { value: uR }, uTime: { value: 0 } },
    tick(ctx, b) { const dt = ctx.dt; for (const r of uR) if (r.w >= 0 && (r.w += dt) > 4) r.w = -1; let n = 0;
      for (const s of soft.values()) s.live = false;
      for (const t of b.touches) { let s = soft.get(t.key); if (!s) soft.set(t.key, s = { a: 0, p: new THREE.Vector3(), v: new THREE.Vector3(), r: .01, live: true, touch: 0 }); s.live = true; s.p.copy(t.p); s.v.copy(t.v); s.r = t.r; s.touch = t.depth > 0 ? 1 : 0; s.near = t.near ?? 0; }
      for (const [k, s] of soft) { s.a = damp(s.a, s.live ? (s.touch ? 1 : (s.near ?? 0) * .999) : 0, s.live ? 30 : 9, dt); if (!s.live && s.a < .01) { soft.delete(k); continue; } if (n < MAX_T) { uT[n].set(s.p.x, s.p.y, s.p.z, s.touch ? s.a : -s.a); uTV[n].set(s.v.x, s.v.y, s.v.z, s.r); n++; } }
      this.uniforms.uTN.value = n; this.uniforms.uTime.value = ctx.t; },
    ripple(p) { const r = uR[ri++ % MAX_R]; r.set(p.x, p.y, p.z, 0); } };
}
export const GLSL_TOUCH = `#define MAX_T ${MAX_T}\n#define MAX_R ${MAX_R}\nuniform vec4 uT[MAX_T], uTV[MAX_T], uR[MAX_R]; uniform int uTN; uniform float uTime;
float rippleAt(vec3 p, float speed, float width){ float s=0.; for(int i=0;i<MAX_R;i++) if(uR[i].w>=0.){ float d=distance(p,uR[i].xyz)-uR[i].w*speed; s+=exp(-d*d/(width*width))*exp(-uR[i].w*2.2)*cos(d/width*2.2); } return s; }
float touchAt(vec3 p, float reach){ float s=0.; for(int i=0;i<uTN;i++){ float d=max(0.,distance(p,uT[i].xyz)-uTV[i].w); s+=abs(uT[i].w)*exp(-d*d/(reach*reach)); } return s; }`;
export const GLSL_NOISE = `
vec3 h33(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx)*2.-1.; }
float gnoise(vec3 p){ vec3 i=floor(p),f=fract(p),u=f*f*f*(f*(f*6.-15.)+10.); return mix(mix(mix(dot(h33(i),f),dot(h33(i+vec3(1,0,0)),f-vec3(1,0,0)),u.x),mix(dot(h33(i+vec3(0,1,0)),f-vec3(0,1,0)),dot(h33(i+vec3(1,1,0)),f-vec3(1,1,0)),u.x),u.y),mix(mix(dot(h33(i+vec3(0,0,1)),f-vec3(0,0,1)),dot(h33(i+vec3(1,0,1)),f-vec3(1,0,1)),u.x),mix(dot(h33(i+vec3(0,1,1)),f-vec3(0,1,1)),dot(h33(i+1.),f-1.),u.x),u.y),u.z); }
float fbm(vec3 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*gnoise(p); p=p*2.03+17.1; a*=.5; } return s; }
vec3 curl(vec3 p){ const float e=.08; vec3 dx=vec3(e,0,0),dy=vec3(0,e,0),dz=vec3(0,0,e); float a=gnoise(p+dy+31.)-gnoise(p-dy+31.),b=gnoise(p+dz+57.)-gnoise(p-dz+57.),c=gnoise(p+dz)-gnoise(p-dz),d=gnoise(p+dx+31.)-gnoise(p-dx+31.),f=gnoise(p+dx+57.)-gnoise(p-dx+57.),g=gnoise(p+dy)-gnoise(p-dy); return vec3(a-b,c-d,f-g)/(2.*e); }`;
export const GLSL_BLACKBODY = `vec3 blackbody(float t){ t=max(t,600.)/100.; vec3 c; c.r=t<=66.?1.:1.2929*pow(t-60.,-.1332); c.g=t<=66.?.39008*log(t)-.63184:1.1299*pow(t-60.,-.0755); c.b=t>=66.?1.:t<=19.?0.:.54321*log(t-10.)-1.19625; return pow(clamp(c,0.,1.),vec3(2.2)); }`;
