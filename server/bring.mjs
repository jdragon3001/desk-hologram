// Module workers cannot see the page's import map, so /esm/<file> serves the same file with bare imports turned into /esm paths.
import fs from 'node:fs'; import path from 'node:path';
const MAP = { three: 'node_modules/three/build/three.module.js', '@dimforge/rapier3d-compat': 'node_modules/@dimforge/rapier3d-compat/dist/rapier.mjs', 'linkedom/worker': 'node_modules/linkedom/worker.js' };
const bare = s => MAP[s] ? '/esm/' + MAP[s] : s.startsWith('three/addons/') ? '/esm/node_modules/three/examples/jsm/' + s.slice(13) : s;
const cache = new Map();
export default function (route, { root }) {
  route('GET', '/esm/*', async (req, res, url) => {
    const f = path.normalize(path.join(root, decodeURIComponent(url.pathname.slice(5))));
    if (!f.startsWith(root + path.sep) || f.includes('/.') || !/\.m?js$/.test(f) || !fs.existsSync(f)) { res.writeHead(404); return res.end('not found'); }
    const m = fs.statSync(f).mtimeMs; let c = cache.get(f);
    if (c?.m !== m) cache.set(f, c = { m, body: Buffer.from(fs.readFileSync(f, 'utf8').replace(/(\bfrom\s*|\bimport\s*\(?\s*)(['"])([@a-z][^'"\n]*)\2/g, (_, a, q, s) => a + q + bare(s) + q)) });
    res.writeHead(200, { 'content-type': 'text/javascript', 'content-length': c.body.length }); res.end(c.body);
  });
}
