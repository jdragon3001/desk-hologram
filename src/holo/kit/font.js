// One local font for every hologram that writes. shapes(char) are in units where a capital is about .7 high.
import { TTFLoader } from 'three/addons/loaders/TTFLoader.js'; import { Font } from 'three/addons/loaders/FontLoader.js';
const all = {}; export const font = (name = 'Baloo2') => all[name] ??= new TTFLoader().loadAsync(`/assets/text/${name}.ttf`).then(j => new Font(j));
export const advance = (f, ch) => { const g = f.data.glyphs[ch] ?? f.data.glyphs['?']; return (g?.ha ?? 500) / f.data.resolution; };
