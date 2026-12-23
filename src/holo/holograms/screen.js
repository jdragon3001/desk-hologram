// A thin curved screen in the air. It plays a film; drop any video on the page to see your own.
import * as THREE from 'three';
import { panel } from '../../bring/flat.js';
export default { id: 'screen', name: 'Air screen', family: 'useful', blurb: 'Poke to pause, swipe to seek', color: 0xd8dce6, radius: .13, body: 'float', hover: .17,
  async create(ctx, body) { const v = Object.assign(document.createElement('video'), { src: '/assets/screen/clip.mp4', loop: true, playsInline: true, muted: true }); await new Promise(ok => { v.onloadeddata = v.onerror = ok; setTimeout(ok, 2500); }); const t = new THREE.VideoTexture(v); t.colorSpace = THREE.SRGBColorSpace; const i = panel(t, (v.videoWidth || 16) / (v.videoHeight || 9), '', v).create(ctx, body), off = i.dispose; i.dispose = () => { off(); t.dispose(); v.removeAttribute('src'); }; return i; } };
