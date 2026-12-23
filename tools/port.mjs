// First free port of ours (5140-5149), starting at the wanted one, so two tests can run side by side.
import net from 'node:net';
export async function freePort(want) { for (let i = 0; i < 10; i++) { const p = 5140 + (want - 5140 + i + 10) % 10; if (await new Promise(ok => { const s = net.createServer(); s.once('error', () => ok(false)); s.listen(p, '127.0.0.1', () => s.close(() => ok(true))); })) return p; } throw new Error('ports 5140-5149 are all busy'); }
