// GPU side of the room: depthRT = occlusion depth at picture resolution. r = metres along the view axis, g = soft hand mask.
import * as THREE from 'three';
const VS = `out vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`;
const geo = new THREE.PlaneGeometry(2, 2), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
export class Pass {
  constructor(frag, uniforms = {}, outs = 1) {
    this.u = Object.fromEntries(Object.entries(uniforms).map(([k, value]) => [k, { value }]));
    this.mat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VS, uniforms: this.u, depthTest: false, depthWrite: false, blending: THREE.NoBlending,
      fragmentShader: `precision highp float; precision highp sampler2D; in vec2 vUv;\n${Array.from({ length: outs }, (_, i) => `layout(location=${i}) out highp vec4 o${i || ''};`).join('')}\n${frag}` });
    this.scene = new THREE.Scene(); const m = new THREE.Mesh(geo, this.mat); m.frustumCulled = false; this.scene.add(m);
  }
  render(r, target) { const a = r.autoClear, t = r.getRenderTarget(); r.autoClear = false; r.setRenderTarget(target); r.render(this.scene, cam); r.setRenderTarget(t); r.autoClear = a; }
}
export const rt = (w, h, { type = THREE.HalfFloatType, format = THREE.RGBAFormat, filter = THREE.NearestFilter, count = 1, depth = false } = {}) =>
  new THREE.WebGLRenderTarget(w, h, { type, format, minFilter: filter, magFilter: filter, depthBuffer: depth, count, generateMipmaps: false, colorSpace: THREE.NoColorSpace });
export function depthTexture(w, h, format = THREE.RedFormat, n = 1, filter = THREE.LinearFilter) {
  const t = new THREE.DataTexture(new Float32Array(w * h * n), w, h, format, THREE.FloatType); t.minFilter = t.magFilter = filter; t.flipY = false; t.unpackAlignment = 4; return t;
}
// copy a top-left-first map into a texture whose v=0 is the bottom of the picture (same uv as the screen)
// The picture's size can change between two answers of the worker (another camera, another clip): the texture follows.
export function putFlipped(tex, src, w, h, n = 1) { if (tex.image.width !== w || tex.image.height !== h) { const T = tex.image.data.constructor; tex.dispose(); tex.image = { data: new T(w * h * n), width: w, height: h }; } const d = tex.image.data; for (let y = 0; y < h; y++) d.set(src.subarray(y * w * n, (y + 1) * w * n), (h - 1 - y) * w * n); tex.needsUpdate = true; }

// ---- hands: every bone is a round cone drawn as a screen quad, exact depth from the ray hit.
// r = depth of the skin, g = how deep inside the capsule outline this pixel is: 1 at the axis, .5 at the skin outline, 0 at `GROW` radii out
export const GROW = 1.7;
const PALM = [[0, 5], [0, 9], [0, 13], [0, 17], [5, 9], [9, 13], [13, 17], [1, 5]], FING = [[0, 1], [1, 2], [2, 3], [3, 4], [5, 6], [6, 7], [7, 8], [9, 10], [10, 11], [11, 12], [13, 14], [14, 15], [15, 16], [17, 18], [18, 19], [19, 20]];
const BONES = [...FING, ...PALM], MAXH = 4;
export class HandPass {
  constructor(w, h) {
    this.rt = rt(w, h, { type: THREE.FloatType, format: THREE.RGBAFormat, depth: true });
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const n = MAXH * BONES.length; this.a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); this.b = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); this.a.usage = this.b.usage = THREE.DynamicDrawUsage;
    g.setAttribute('a', this.a); g.setAttribute('b', this.b); g.instanceCount = 0; this.g = g;
    this.mat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: true, depthWrite: true, blending: THREE.NoBlending, side: THREE.DoubleSide, uniforms: { T: { value: new THREE.Vector2() } },
      vertexShader: `in vec4 a; in vec4 b; uniform vec2 T; flat out vec4 A, B; out vec2 p;
      void main(){ A = a; B = b; float g = ${GROW.toFixed(2)};                     // a,b: view space, z negative in front; w radius
        vec2 lo = vec2(9.), hi = vec2(-9.);
        for (int i = 0; i < 2; i++) { vec4 q = i == 0 ? a : b; float z = max(.03, -q.z - q.w); vec2 c = q.xy / max(.03, -q.z), r = vec2(q.w * g / z * 1.15); lo = min(lo, c - r); hi = max(hi, c + r); }
        p = mix(lo, hi, position.xy * .5 + .5); gl_Position = vec4(p / T, 0., 1.); }`,
      fragmentShader: `precision highp float; flat in vec4 A, B; in vec2 p; layout(location=0) out highp vec4 o;
      void main(){ vec3 d = vec3(p, -1.), ba = B.xyz - A.xyz; float dl = length(d); vec3 n = d / dl;
        // closest approach between the view ray and the bone
        float bb = max(dot(ba, ba), 1e-9), nb = dot(n, ba), na = dot(n, A.xyz), ab = dot(ba, A.xyz), den = bb - nb * nb;
        float s = clamp(den > 1e-9 ? (na * nb - ab) / den : 0., 0., 1.);
        vec3 c = A.xyz + ba * s; float r = mix(A.w, B.w, s), t = dot(c, n), m = length(c - n * t), q = m / r;
        if (q > ${GROW.toFixed(2)}) discard;
        float skin = t - sqrt(max(0., r * r - m * m));                               // outside the outline: silhouette depth
        float z = skin / dl; o = vec4(z, q < 1. ? 1. - .5 * q : .5 * (${GROW.toFixed(2)} - q) / ${(GROW - 1).toFixed(2)}, 0., 1.);
        gl_FragDepth = clamp((q < 1. ? 0. : .5 + .4 * (q - 1.)) + z * .1, 0., 1.); }` });
    this.scene = new THREE.Scene(); this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.scene.add(this.mesh); this.v = new THREE.Vector3(); this.cc = new THREE.Color();
  }
  render(r, camera, list) {
    let n = 0; const v = this.v, A = this.a.array, B = this.b.array, M = camera.matrixWorldInverse;
    for (const h of list || []) { if (!h.present || n >= MAXH * BONES.length) continue;
      for (const [i, j] of BONES) { v.copy(h.joints[i]).applyMatrix4(M); A.set([v.x, v.y, v.z, h.radii[i]], n * 4); v.copy(h.joints[j]).applyMatrix4(M); B.set([v.x, v.y, v.z, h.radii[j]], n * 4); n++; } }
    if (!n && this.empty) return; this.empty = !n;
    this.a.needsUpdate = this.b.needsUpdate = true; this.g.instanceCount = n; const ty = Math.tan(camera.fov * Math.PI / 360); this.mat.uniforms.T.value.set(ty * camera.aspect, ty);
    const t = r.getRenderTarget(), ac = r.autoClear, al = r.getClearAlpha(); r.getClearColor(this.cc); r.setClearColor(0, 0); r.setRenderTarget(this.rt); r.autoClear = false; r.clear(true, true, false); if (n) r.render(this.scene, cam);
    r.setRenderTarget(t); r.autoClear = ac; r.setClearColor(this.cc, al);
  }
}
