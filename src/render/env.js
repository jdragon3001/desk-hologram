// Real materials in ctx.scene are lit by the picture: a blurry panorama made from the frame, plus one key light from room.light.
import * as THREE from 'three';
import { material, draw, target } from './pass.js';
export function createEnv(ctx) {
  const pano = target(256, 128), pm = new THREE.PMREMGenerator(ctx.renderer); let rt = null, next = 0;
  pano.texture.mapping = THREE.EquirectangularReflectionMapping; pano.texture.wrapS = THREE.RepeatWrapping;
  // the camera saw only what lies in front of it; that picture, folded round and blurred, stands in for the rest
  const mat = material(`uniform sampler2D tV, tB, tAvg; uniform vec3 uDir, uKey; uniform float uPitch;
    void main(){ float a = (vUv.x - .5) * 2. * PI, e = (vUv.y - .5) * PI; vec3 d = vec3(cos(a) * cos(e), sin(e), sin(a) * cos(e));
      float yaw = atan(d.x, -d.z); vec2 u = 1. - abs(1. - mod(vec2(.5 + yaw / 1.5, .5 + (e - uPitch) / 1.1), 2.)); vec3 c = mix(texture(tB, u).rgb, texture(tV, u).rgb, smoothstep(.2, .75, -d.z)), m = texture(tAvg, vec2(.5)).rgb;
      c = mix(c, m * (1. + .8 * d.y), smoothstep(.5, 1.2, abs(e))); float k = max(dot(d, uDir), 0.); c += uKey * (pow(k, 60.) * 6. + pow(k, 6.) * .3); o = vec4(c, 1.); }`,
    { tV: null, tB: null, tAvg: null, uDir: new THREE.Vector3(0, 1, 0), uKey: new THREE.Color(), uPitch: 0 });
  const key = new THREE.DirectionalLight(0xffffff, 1), amb = new THREE.AmbientLight(0xffffff, .1); ctx.scene.add(key, key.target, amb);
  return { key, amb, update(low, blurred, avg) {
    const l = ctx.room?.light, lit = l?.level ?? .15; if (l) { key.position.copy(l.dir).multiplyScalar(4); key.color.copy(l.color); amb.color.copy(l.ambient); } else key.position.set(1.2, 3.2, 2); key.intensity = lit * 3; amb.intensity = lit * .3;
    if (ctx.t < next) return; next = ctx.t + (ctx.t < 1 ? .3 : 1.5);                       // the room's light changes slowly
    const u = mat.uniforms; u.tV.value = low; u.tB.value = blurred; u.tAvg.value = avg; if (l) { u.uDir.value.copy(l.dir); u.uKey.value.copy(l.color).multiplyScalar(lit); } u.uPitch.value = ctx.camera.rotation.x;
    draw(ctx.renderer, mat, pano); rt = pm.fromEquirectangular(pano.texture, rt); ctx.scene.environment = rt.texture;
  } };
}
