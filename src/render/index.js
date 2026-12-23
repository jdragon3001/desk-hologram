// Placeholder: picture + hologram over it, occluded by the room. The light track replaces this.
import * as THREE from 'three';
const VS = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
export function createRender(ctx) {
  const { renderer } = ctx, qs = new THREE.Scene(), qc = new THREE.Camera(), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false; qs.add(quad);
  const holo = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, samples: 4 });
  const pre = new THREE.ShaderMaterial({ vertexShader: VS, uniforms: { d: { value: null }, near: { value: .02 }, far: { value: 30 }, on: { value: 0 } }, colorWrite: false, depthTest: true, depthFunc: THREE.AlwaysDepth,
    fragmentShader: 'uniform sampler2D d; uniform float near,far,on; varying vec2 vUv; void main(){ float z=on>.5?max(texture2D(d,vUv).r,near*1.01):far*.999; gl_FragDepth=clamp((1./near-1./z)/(1./near-1./far),0.,1.); gl_FragColor=vec4(0.); }' });
  const comp = new THREE.ShaderMaterial({ vertexShader: VS, uniforms: { a: { value: null }, b: { value: holo.texture }, on: { value: 0 } }, depthTest: false, depthWrite: false,
    fragmentShader: 'uniform sampler2D a,b; uniform float on; varying vec2 vUv; vec3 s(vec3 c){ return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c)); } void main(){ vec4 h=texture2D(b,vUv); vec3 v=on>.5?texture2D(a,vUv).rgb:vec3(.004); vec3 c=v*(1.-clamp(h.a,0.,1.))+h.rgb; gl_FragColor=vec4(s(clamp(c,0.,1.)),1.); }' });
  const pass = (m, rt) => { quad.material = m; renderer.setRenderTarget(rt); renderer.render(qs, qc); };
  return { frame(ctx) {
    const H = Math.min(ctx.settings.outH, 1440), W = Math.round(H * ctx.frame.w / ctx.frame.h / 2) * 2;
    if (holo.width !== W || holo.height !== H) { holo.setSize(W, H); renderer.setPixelRatio(1); renderer.setSize(W, H, false); }
    const d = ctx.room?.depthRT?.texture; pre.uniforms.d.value = d; pre.uniforms.on.value = d ? 1 : 0; pre.uniforms.near.value = ctx.camera.near; pre.uniforms.far.value = ctx.camera.far;
    renderer.setRenderTarget(holo); renderer.setClearColor(0, 0); renderer.clear(); pass(pre, holo); renderer.render(ctx.scene, ctx.camera);
    comp.uniforms.a.value = ctx.frame.tex; comp.uniforms.on.value = ctx.frame.tex ? 1 : 0; pass(comp, null);
  } };
}
