// A small mip-mapped copy of the live picture that shaders can mirror or refract. One per app, updated once per frame however many use it.
import * as THREE from 'three';
let S;
export function roomTex(ctx) {
  if (!S) { const rt = new THREE.WebGLRenderTarget(512, 288, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), m = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { t: { value: null } }, vertexShader: 'varying vec2 k; void main(){ k=uv; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: 'uniform sampler2D t; varying vec2 k; void main(){ gl_FragColor=vec4(texture2D(t,k).rgb,1.); }' }), q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m), s = new THREE.Scene(); q.frustumCulled = false; s.add(q); S = { rt, m, s, c: new THREE.Camera(), id: -1 }; }
  if (ctx.frame.tex && S.id !== ctx.frame.id) { S.id = ctx.frame.id; S.m.uniforms.t.value = ctx.frame.tex; const p = ctx.renderer.getRenderTarget(); ctx.renderer.setRenderTarget(S.rt); ctx.renderer.render(S.s, S.c); ctx.renderer.setRenderTarget(p); }
  return ctx.frame.tex ? S.rt.texture : null;
}
/** needs: uniform sampler2D uRoom; uniform float uHas; uniform vec3 uKey,uAmb,uKeyDir. r = view-space direction; bl = extra blur */
export const GLSL_ROOM = `uniform sampler2D uRoom; uniform float uHas; uniform vec3 uKey,uAmb,uKeyDir;
vec3 roomEnv(vec3 r,float bl){ vec2 a=vec2(atan(r.x,-r.z)/6.2832,asin(clamp(r.y,-1.,1.))/3.1416), u=vec2(.5+a.x*1.9,.5+a.y*1.25); u=1.-abs(1.-mod(u,2.)); vec3 c=uHas>.5?textureLod(uRoom,u,bl+4.*smoothstep(.1,.5,abs(a.x))).rgb:vec3(.03,.025,.04)*(1.+r.y);
 float h=r.y+.10*sin(r.x*3.+1.), st=smoothstep(.02,.75,h)*.55+smoothstep(-.12,-.6,h)*.10; c=c*1.9*(.45+st)+(vec3(.93,.96,1.)*.75+uAmb)*st; float k=max(dot(r,uKeyDir),0.); c+=uKey*(pow(k,240.)*9.+pow(k,18.)*.35); float s=smoothstep(.86,.95,dot(r,normalize(vec3(-.5,.75,.42)))), s2=smoothstep(.90,.97,dot(r,normalize(vec3(.75,.35,.55)))); return c+vec3(.95,.98,1.)*(s*1.5+s2*.55); }`;
export const roomUniforms = () => ({ uRoom: { value: null }, uHas: { value: 0 }, uKey: { value: new THREE.Color(1, .9, .8) }, uAmb: { value: new THREE.Color(.3, .3, .35) }, uKeyDir: { value: new THREE.Vector3(.3, .8, .5).normalize() } });
export function roomUpdate(u, ctx) { const t = roomTex(ctx), l = ctx.room?.light; u.uRoom.value = t; u.uHas.value = t ? 1 : 0; if (l) { u.uKey.value.copy(l.color).multiplyScalar(l.level ?? .4); u.uAmb.value.copy(l.ambient); u.uKeyDir.value.copy(l.dir).transformDirection(ctx.camera.matrixWorldInverse); } }
