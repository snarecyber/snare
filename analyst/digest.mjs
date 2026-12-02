// Turns raw events into a compact, deterministic digest: counts, techniques, the notable commands and
// payload URLs, and canary reuse. Attacker text is truncated and defanged; it is data, never instructions.
import { db } from '../sensor/lib/store.mjs';

export const defang = (s) => String(s)
  .replace(/https?:\/\//gi, (m) => m.toLowerCase().replace('http', 'hxxp'))
  .replace(/\b(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\b/g, '$1.$2.$3[.]$4');
export const maskIp = (ip) => (ip.includes(':') ? ip.split(':').slice(0, 3).join(':') + ':…' : ip.replace(/\.\d+$/, '.x'));
const short = (s, n = 160) => defang(String(s).slice(0, n));

export function digest(from, to) {
  const ev = db.prepare('SELECT * FROM events WHERE ts >= ? AND ts < ? ORDER BY ts').all(from, to)
    .map((e) => ({ ...e, data: JSON.parse(e.data), tags: JSON.parse(e.tags), ttps: JSON.parse(e.ttps) }));
  const ss = db.prepare('SELECT * FROM sessions WHERE started >= ? AND started < ?').all(from, to);
  const count = (xs, f) => { const m = new Map(); for (const x of xs) for (const k of [].concat(f(x))) m.set(k, (m.get(k) ?? 0) + 1); return [...m].sort((a, b) => b[1] - a[1]); };
  const ips = new Set(ss.map((s) => s.ip));
  const cmds = ev.filter((e) => e.kind === 'command' && e.sev >= 2);
  const urls = [...new Set(cmds.flatMap((e) => String(e.data.cmd).match(/https?:\/\/[^\s'"|;]+/g) ?? []))];
  const creds = count(ev.filter((e) => e.kind === 'auth' && e.data.pass !== undefined), (e) => `${e.data.user ?? ''}:${e.data.pass}`).slice(0, 8);
  return {
    window: { from: new Date(from).toISOString(), to: new Date(to).toISOString() },
    totals: { sessions: ss.length, events: ev.length, attackers: ips.size, high: ss.filter((s) => s.sev >= 3).length },
    by_trap: Object.fromEntries(count(ss, (s) => s.trap)),
    top_tags: count(ev, (e) => e.tags).slice(0, 10),
    top_techniques: count(ev, (e) => e.ttps).slice(0, 8),
    notable_commands: [...new Set(cmds.map((e) => `[${e.trap}] ${short(e.data.cmd)}`))].slice(0, 12),
    payload_urls: urls.slice(0, 10).map((u) => defang(u)),
    top_credentials: creds.map(([c, n]) => [short(c, 60), n]),
    rpc_methods: count(ev.filter((e) => e.trap === 'rpc' && e.data.method), (e) => e.data.method).slice(0, 8),
    bait_taken: ev.filter((e) => e.tags.includes('took-bait')).length,
    canary_reuse: ev.filter((e) => e.tags.includes('canary-reuse')).map((e) => ({ trap: e.trap, by: maskIp(e.ip), bait_taken_by: e.data.canary ? maskIp(e.data.canary) : null })),
  };
}
