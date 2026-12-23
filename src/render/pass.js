// Full-screen passes and targets. One shared triangle, no per-frame garbage.
import * as THREE from 'three';
const VS = 'out vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); tri.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
const cam = new THREE.Camera(), scene = new THREE.Scene(), mesh = new THREE.Mesh(tri); mesh.frustumCulled = false; scene.add(mesh); scene.matrixWorldAutoUpdate = false;
export { tri };
export const COMMON = /* glsl */`
precision highp float; precision highp sampler2D;
#define sat(x) clamp(x, 0., 1.)
const float PI = 3.14159265;
vec4 ok4(vec4 c){ uvec4 b = floatBitsToUint(c) & 0x7f800000u; return any(equal(b, uvec4(0x7f800000u))) ? vec4(0.) : c; }   // a broken pixel counts as nothing
float luma(vec3 c){ return dot(c, vec3(.2126, .7152, .0722)); }
`;
export function material(frag, uniforms = {}, outs = 1, extra = {}) {
  const u = {}; for (const k in uniforms) u[k] = uniforms[k]?.isUniform ? uniforms[k] : { value: uniforms[k] };
  const decl = Array.from({ length: outs }, (_, i) => `layout(location=${i}) out highp vec4 o${i || ''};`).join('\n');
  return new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: extra.vertexShader ?? VS, uniforms: u, depthTest: false, depthWrite: false, blending: THREE.NoBlending, ...extra, fragmentShader: `${COMMON}in vec2 vUv;\n${decl}\n${frag}` });
}
export const shared = value => ({ value, isUniform: true });           // one uniform object used by many materials
export function draw(renderer, mat, target) { mesh.material = mat; renderer.setRenderTarget(target); renderer.render(scene, cam); }
export const target = (w, h, o = {}) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false, colorSpace: THREE.NoColorSpace, ...o });
