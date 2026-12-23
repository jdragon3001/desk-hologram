// Static server + small JSON hooks. Usage: node server.mjs [port]
import http from 'node:http'; import { execFileSync } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const root = path.dirname(fileURLToPath(import.meta.url)), port = +(process.argv[2] || process.env.PORT || 5140);
const mime = { html:'text/html', js:'text/javascript', mjs:'text/javascript', css:'text/css', json:'application/json', wasm:'application/wasm', png:'image/png', jpg:'image/jpeg', svg:'image/svg+xml', mp4:'video/mp4', mov:'video/quicktime', webm:'video/webm', glb:'model/gltf-binary', task:'application/octet-stream' };
const routes = [];  // other tracks add: export default function(route){ route('POST','/api/x', async(req,res,url)=>{}) } in server/*.mjs
const route = (m, p, f) => routes.push({ m, p, f });
route('GET', '/api/holograms', (q, r) => { r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify(fs.readdirSync(path.join(root, 'src/holo/holograms')).filter(f => f.endsWith('.js')).map(f => f.slice(0, -3)))); });
const dir = path.join(root, 'server');
if (fs.existsSync(dir)) for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.mjs'))) try { (await import(path.join(dir, f))).default?.(route, { root }); } catch (e) { console.error('server module', f, e.message); }
http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin'); res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless'); res.setHeader('Cache-Control', 'no-cache');
  // only this machine's own page may call it
  const h = (req.headers.host || '').split(':')[0], o = req.headers.origin;
  if (!['localhost', '127.0.0.1'].includes(h) || (o && !/^http:\/\/(localhost|127\.0\.0\.1)(:|$)/.test(o))) { res.writeHead(403); return res.end(); }
  const r = routes.find(r => r.m === req.method && (url.pathname === r.p || (r.p.endsWith('*') && url.pathname.startsWith(r.p.slice(0, -1)))));
  if (r) { try { await r.f(req, res, url); } catch (e) { console.error(e); if (!res.headersSent) res.writeHead(500, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: String(e.message || e) })); } return; }
  let f = path.normalize(path.join(root, decodeURIComponent(url.pathname))); if (!(f === root || f.startsWith(root + path.sep)) || f.slice(root.length).includes('/.')) { res.writeHead(403); return res.end(); }
  if (url.pathname === '/') f = path.join(root, 'index.html');
  // COMMITTED=src/render,src/touch: serve those folders as last committed, so a test is not broken by someone's half-made edit
  const rel = path.relative(root, f); if (/\.js$/.test(f) && (process.env.COMMITTED ?? '').split(',').some(d => d && rel.startsWith(d + '/'))) try { const b = execFileSync('git', ['show', 'HEAD:' + rel], { cwd: root, maxBuffer: 1e8 }); res.writeHead(200, { 'content-type': 'text/javascript' }); return res.end(b); } catch {}
  let st; try { st = fs.statSync(f); if (st.isDirectory()) throw 0; } catch { res.writeHead(404); return res.end('not found'); }
  const type = mime[path.extname(f).slice(1).toLowerCase()] || 'application/octet-stream', m = /bytes=(\d+)-(\d*)/.exec(req.headers.range || '');
  if (m) { const a = +m[1], b = m[2] ? +m[2] : st.size - 1; res.writeHead(206, { 'content-type': type, 'content-range': `bytes ${a}-${b}/${st.size}`, 'accept-ranges': 'bytes', 'content-length': b - a + 1 }); return fs.createReadStream(f, { start: a, end: b }).pipe(res); }
  res.writeHead(200, { 'content-type': type, 'content-length': st.size, 'accept-ranges': 'bytes' }); fs.createReadStream(f).pipe(res);
}).listen(port, '127.0.0.1', () => console.log(`desk hologram: http://localhost:${port}`));
