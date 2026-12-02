// Limits that keep a trap from becoming a resource for the attacker: connections per IP and in total,
// bytes per session, and a hard time limit. Traps never open outbound connections at all.
import { randomBytes } from 'node:crypto';

const PER_IP = Number(process.env.TRAP_PER_IP ?? 6);
const TOTAL = Number(process.env.TRAP_TOTAL ?? 400);
export const MAX_BYTES = Number(process.env.TRAP_MAX_BYTES ?? 64 * 1024);
export const MAX_MS = Number(process.env.TRAP_MAX_MS ?? 30_000);
const live = new Map();
let total = 0;

/** Normalised peer address ("::ffff:1.2.3.4" -> "1.2.3.4"). */
export const peer = (sock) => String(sock.remoteAddress ?? '').replace(/^::ffff:/, '');

/** Admit a socket or refuse it. Returns a release function, or null if refused. */
export function admit(sock) {
  const ip = peer(sock);
  const n = live.get(ip) ?? 0;
  if (n >= PER_IP || total >= TOTAL) { sock.destroy(); return null; }
  live.set(ip, n + 1); total++;
  let done = false;
  return () => { if (done) return; done = true; total--; const m = (live.get(ip) ?? 1) - 1; m ? live.set(ip, m) : live.delete(ip); };
}

export const sessionId = () => `${Date.now().toString(36)}${randomBytes(4).toString('hex')}`;

/** Utility for text traps: kill the socket after MAX_MS or MAX_BYTES, whichever comes first. */
export function limit(sock, onBytes) {
  let bytes = 0;
  const t = setTimeout(() => sock.destroy(), MAX_MS);
  sock.on('data', (b) => { bytes += b.length; onBytes?.(bytes); if (bytes > MAX_BYTES) sock.destroy(); });
  sock.on('close', () => clearTimeout(t));
  return () => bytes;
}

/** Printable, bounded copy of attacker input for storage. */
export const clean = (s, max = 2000) => String(s).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '·').slice(0, max);
