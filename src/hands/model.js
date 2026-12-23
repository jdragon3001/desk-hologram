// The hand as a set of points and capsules: constants, forward kinematics for made-up hands, and
// the derived quantities (palm, pinch, grip, open) that real and synthetic hands share.
import { Vector3 } from 'three';

// Parent of every joint (MediaPipe order), and the capsules used for touch and occlusion.
export const PARENT = [-1, 0, 1, 2, 3, 0, 5, 6, 7, 0, 9, 10, 11, 0, 13, 14, 15, 0, 17, 18, 19];
export const BONES = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[0,9],[9,10],[10,11],[11,12],[0,13],[13,14],[14,15],[15,16],[0,17],[17,18],[18,19],[19,20],[5,9],[9,13],[13,17],[1,5]];
export const TIPS = [4, 8, 12, 16, 20];
// Flesh radius at each joint for an average adult hand (metres).
export const RADII = [.026,.018,.0125,.0105,.0085,.0135,.0095,.0085,.0075,.0135,.0095,.0085,.0075,.0125,.009,.008,.007,.0115,.008,.007,.0062];
// Palm frame of an average adult hand: x towards the thumb, y towards the fingers, z out of the palm.
const MCP = [[.024,.022,.006],[.025,.090,0],[.003,.092,-.003],[-.017,.086,-.002],[-.034,.077,.002]];
const LEN = [[.044,.032,.027],[.042,.025,.022],[.046,.029,.023],[.042,.027,.023],[.033,.020,.020]];
// Bone lengths in PARENT order; MCPs measured from the wrist.
export const BONE_LEN = (() => { const l = new Float32Array(21); for (let f = 0; f < 5; f++) { l[1 + f * 4] = Math.hypot(...MCP[f]); for (let k = 0; k < 3; k++) l[2 + f * 4 + k] = LEN[f][k]; } return l; })();

export function makeHand(id, side) {
  const v = () => Array.from({ length: 21 }, () => new Vector3());
  return {
    id, side, present: false, confidence: 0, age: 0, joints: v(), vel: v(), radii: Float32Array.from(RADII), size: 1,
    apparent: side === 'right' ? 'left' : 'right',        // chirality as seen in the mirrored picture
    palm: { pos: new Vector3(), normal: new Vector3(0, 1, 0), fingers: new Vector3(0, 0, 1), vel: new Vector3(), open: 0, up: 0 },
    pinch: { strength: 0, pos: new Vector3() }, grip: 0, curl: new Float32Array(5), bones: BONES,
  };
}

const a = new Vector3(), b = new Vector3(), c = new Vector3(), d = new Vector3(), clamp = x => x < 0 ? 0 : x > 1 ? 1 : x;
/** Fills palm, pinch, grip, curl from joints. Cheap: no allocation. */
export function derive(h) {
  const J = h.joints, V = h.vel, s = h.size || 1;
  // palm plane from wrist, index knuckle, little knuckle; sign from chirality
  a.subVectors(J[5], J[0]); b.subVectors(J[17], J[0]); c.crossVectors(a, b); if (h.apparent === 'left') c.negate();
  if (c.lengthSq() > 1e-12) h.palm.normal.copy(c.normalize());
  h.palm.fingers.subVectors(J[9], J[0]).normalize();
  h.palm.pos.copy(J[0]).add(J[5]).add(J[9]).add(J[9]).add(J[13]).add(J[17]).multiplyScalar(1 / 6);
  h.palm.vel.copy(V[0]).add(V[5]).add(V[9]).add(V[17]).multiplyScalar(.25);
  h.palm.up = h.palm.normal.y;
  // curl per finger: how much the finger's path is folded (straight = 0, tip back at the knuckle = 1)
  let curl = 0;
  for (let f = 0; f < 5; f++) {
    const m = 1 + f * 4, l = J[m].distanceTo(J[m + 1]) + J[m + 1].distanceTo(J[m + 2]) + J[m + 2].distanceTo(J[m + 3]) || 1e-6;
    let k;
    if (f) { // fold of the finger itself plus bend at the knuckle
      a.subVectors(J[m + 3], J[m]).divideScalar(l); b.subVectors(J[m], J[0]).normalize();
      k = clamp((1 - a.dot(b)) / 1.15); curl += k * .25;
    } else k = clamp((1 - J[m + 3].distanceTo(J[m]) / l) * 3);
    h.curl[f] = k;
  }
  h.grip = clamp((curl - .22) / .5);
  h.palm.open = clamp((.34 - Math.max(curl, h.curl[1], h.curl[2], h.curl[3] * .9)) / .22);
  // pinch: thumb tip to index (or middle) tip, on the surface of the flesh, in units of hand size
  const di = J[4].distanceTo(J[8]), dm = J[4].distanceTo(J[12]) + .008, t = di <= dm ? 8 : 12, g = (Math.min(di, dm) / s - .016);
  h.pinch.strength = clamp(1 - (g - .008) / .034);
  h.pinch.pos.copy(J[4]).add(J[t]).multiplyScalar(.5);
  h.pinch.gap = g;
}

// ---- forward kinematics for made-up hands --------------------------------------------------------
const l = new Vector3(), u = new Vector3(), p = new Vector3(), q = new Vector3();
/**
 * pose = { f:Vector3 fingers direction, n:Vector3 palm normal, curl:[thumb,index,middle,ring,little] 0..1, spread 0..1, pinch 0..1, size }
 * Writes 21 joints with the wrist at the origin. geometry: 'left'|'right' chirality of the points themselves.
 */
export function fk(pose, geometry, out) {
  const s = pose.size || 1, f = a.copy(pose.f).normalize(), n = b.copy(pose.n).addScaledVector(f, -pose.n.dot(f)).normalize();
  l.crossVectors(f, n); if (geometry === 'left') l.negate();
  const at = (o, x, y, z) => o.set(0, 0, 0).addScaledVector(l, x * s).addScaledVector(f, y * s).addScaledVector(n, z * s);
  out[0].set(0, 0, 0);
  for (let i = 1; i < 5; i++) {
    const m = 1 + i * 4, k = pose.curl[i], fan = (pose.spread ?? .4) * [0, .22, .02, -.16, -.34][i] * (1 - .8 * k);
    at(out[m], ...MCP[i]);
    let ang = 0; const bend = [1.35, 1.75, 1.05];
    for (let j = 0; j < 3; j++) {
      ang += (j ? .06 : 0) + bend[j] * k;
      const y = Math.cos(ang), z = Math.sin(ang), L = LEN[i][j] * s;
      out[m + j + 1].copy(out[m + j]).addScaledVector(f, y * L * Math.cos(fan)).addScaledVector(l, y * L * Math.sin(fan)).addScaledVector(n, z * L);
    }
  }
  // thumb: rest direction out to the side, folding across the palm with curl
  at(out[1], ...MCP[0]);
  const k = pose.curl[0];
  const dir = (o, x, y, z) => { const m = Math.hypot(x, y, z); return at(o, x / m, y / m, z / m).divideScalar(s); };
  dir(p, .62 - .55 * k, .72, .28 + .5 * k); out[2].copy(out[1]).addScaledVector(p, LEN[0][0] * s);
  dir(p, .5 - 1.0 * k, .85, .25 + .4 * k); out[3].copy(out[2]).addScaledVector(p, LEN[0][1] * s);
  dir(p, .4 - 1.5 * k, .9, .2 + .3 * k); out[4].copy(out[3]).addScaledVector(p, LEN[0][2] * s);
  if (pose.pinch > 0) { // reach for the index tip (FABRIK, thumb root fixed)
    d.subVectors(out[4], out[8]); d.normalize().multiplyScalar(.016 * s).add(out[8]);
    q.lerpVectors(out[4], d, pose.pinch); const root = u.copy(out[1]);
    for (let it = 0; it < 6; it++) {
      out[4].copy(q);
      for (let j = 3; j >= 1; j--) { p.subVectors(out[j], out[j + 1]).normalize(); out[j].copy(out[j + 1]).addScaledVector(p, LEN[0][j - 1] * s); }
      out[1].copy(root);
      for (let j = 2; j <= 4; j++) { p.subVectors(out[j], out[j - 1]).normalize(); out[j].copy(out[j - 1]).addScaledVector(p, LEN[0][j - 2] * s); }
    }
  }
  return out;
}
