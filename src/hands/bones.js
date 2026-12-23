// Numbers of an average adult hand. No imports, so workers can use it too.
// Parent of every joint (MediaPipe order), and the capsules used for touch and occlusion.
export const PARENT = [-1, 0, 1, 2, 3, 0, 5, 6, 7, 0, 9, 10, 11, 0, 13, 14, 15, 0, 17, 18, 19];
export const BONES = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[0,9],[9,10],[10,11],[11,12],[0,13],[13,14],[14,15],[15,16],[0,17],[17,18],[18,19],[19,20],[5,9],[9,13],[13,17],[1,5]];
export const TIPS = [4, 8, 12, 16, 20];
// Flesh radius at each joint for an average adult hand (metres).
export const RADII = [.026,.018,.0125,.0105,.0085,.0135,.0095,.0085,.0075,.0135,.0095,.0085,.0075,.0125,.009,.008,.007,.0115,.008,.007,.0062];
// Proportions: the mean of the tracker's own shape on 6773 hands of real people on film and the MakeHuman skeleton, which agree within 8 mm;
// a knuckle point sits where the tracker puts it, about a centimetre nearer the fingertip than the bone's joint. research/touch-feel.md
// Palm frame of an average adult hand: x towards the thumb, y towards the fingers, z out of the palm.
export const MCP = [[.0276,.0340,.0083],[.0273,.1025,-.0000],[.0040,.1023,-.0031],[-.0154,.0981,-.0023],[-.0331,.0857,.0024]];
export const LEN = [[.0319,.0359,.0264],[.0274,.0249,.0244],[.0344,.0284,.0259],[.0299,.0264,.0244],[.0219,.0199,.0180]];
// Bone lengths in PARENT order; MCPs measured from the wrist.
export const BONE_LEN = (() => { const l = new Float32Array(21); for (let f = 0; f < 5; f++) { l[1 + f * 4] = Math.hypot(...MCP[f]); for (let k = 0; k < 3; k++) l[2 + f * 4 + k] = LEN[f][k]; } return l; })();

