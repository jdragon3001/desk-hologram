// First free port of ours (ten from PORT_BASE, 5140 by default), starting at the wanted one, so two tests can run side by side.
import net from 'node:net';
const B = +(process.env.PORT_BASE || 5140);
export async function freePort(want) { for (let i = 0; i < 10; i++) { const p = B + (want - 5140 + i + 10) % 10; if (await new Promise(ok => { const s = net.createServer(); s.once('error', () => ok(false)); s.listen(p, '127.0.0.1', () => s.close(() => ok(true))); })) return p; } throw new Error(`ports ${B}-${B + 9} are all busy`); }
// On a busy Mac the server can need many seconds to start: wait until it answers, and give the page time too.
export async function serverUp(port, page) { page?.setDefaultNavigationTimeout(120000); for (let i = 0; i < 300; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/api/holograms`)).ok) return; } catch {} await new Promise(r => setTimeout(r, 200)); } throw new Error('the server did not start within a minute'); }
