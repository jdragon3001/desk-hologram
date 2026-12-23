// Every hologram is one file in ./holograms. Its id is its file name; drop the file in and it exists.
const ORDER = 'thread jellyfish koi fire blackhole engine watch galaxy butterflies dragon snowglobe bubbles filament plasma robot drone city mountain storm tornado solar earth liquidmetal jelly sand cloth crystal smoke chime cradle clock visualiser screen text heart molecule'.split(' ');
const rank = i => { const k = ORDER.indexOf(i); return k < 0 ? 999 : k; };
export const IDS = await fetch('/api/holograms').then(r => r.json()).then(a => a.sort((x, y) => rank(x) - rank(y) || x.localeCompare(y))).catch(() => ORDER);
const cache = new Map();
export async function load(id) {
  if (!cache.has(id)) cache.set(id, import(`./holograms/${id}.js`).then(m => m.default).catch(e => { cache.delete(id); throw e; }));
  return cache.get(id);
}
export const loadAll = () => Promise.all(IDS.map(i => load(i).catch(e => (console.error('hologram', i, e), null)))).then(a => a.filter(Boolean));
// types made at run time (dropped files) register themselves
export const dynamic = new Map();
export const addDynamic = def => { dynamic.set(def.id, def); return def; };
export const get = id => dynamic.has(id) ? Promise.resolve(dynamic.get(id)) : load(id);
