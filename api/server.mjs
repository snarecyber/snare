// Read-only public API over the trap log: stats, the event feed, sessions, analyst reports, and a live stream.
// Attacker IPs are masked, URLs defanged, and canary secrets never leave (they would let anyone fake a reuse).
import http from 'node:http';
import { db } from '../sensor/lib/store.mjs';
import { defang, maskIp } from '../analyst/digest.mjs';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import maxmind from 'maxmind';
import { corroborate, listedOn } from './blocklists.mjs';

// coarse location for the globe: country, city and coordinates rounded to ~10 km (DB-IP City Lite, CC BY 4.0)
const GEO_DB = process.env.GEO_DB || new URL('../data/geo/dbip-city-lite.mmdb', import.meta.url).pathname;
const geoReader = existsSync(GEO_DB) ? await maxmind.open(GEO_DB) : null;
const geoCache = new Map();
function geo(ip) {
  if (!geoReader) return null;
  if (geoCache.has(ip)) return geoCache.get(ip);
  let g = null;
  try {
    const r = geoReader.get(ip);
    if (r?.location) g = { cc: r.country?.iso_code ?? null, country: r.country?.names?.en ?? null, city: r.city?.names?.en ?? null,
      lat: Math.round(r.location.latitude * 10) / 10, lon: Math.round(r.location.longitude * 10) / 10 };
  } catch { g = null; }
  if (geoCache.size > 50_000) geoCache.clear();
  geoCache.set(ip, g); return g;
}

db.exec(`CREATE TABLE IF NOT EXISTS reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, win_from INTEGER NOT NULL, win_to INTEGER NOT NULL,
  digest TEXT NOT NULL, headline TEXT NOT NULL, findings TEXT NOT NULL, post TEXT, model TEXT, cost REAL DEFAULT 0)`);
const PORT = Number(process.env.PORT_API ?? 8790);
const SEV = ['info', 'low', 'medium', 'high'];

function publicEvent(e) {
  const d = JSON.parse(e.data), tags = JSON.parse(e.tags);
  if (d.canary) { d.pass = '[canary]'; d.canary = true; }
  if (tags.includes('canary-reuse')) d.pass = '[canary]';
  for (const k of ['cmd', 'path', 'params', 'body']) if (d[k]) d[k] = defang(d[k]);
  return { id: e.id, ts: e.ts, session: e.session, trap: e.trap, from: maskIp(e.ip), geo: geo(e.ip), kind: e.kind, sev: SEV[e.sev], tags, ttps: JSON.parse(e.ttps), data: d };
}
const publicSession = (s) => ({ id: s.id, trap: s.trap, port: s.port, from: maskIp(s.ip), geo: geo(s.ip), started: s.started, ended: s.ended, events: s.events, sev: SEV[s.sev], tags: JSON.parse(s.tags), ttps: JSON.parse(s.ttps) });

/** Telnet/FTP lines that were really HTTP headers or binary noise are not passwords. */
const looksLikePassword = (p) => p.length <= 64 && !/[^\x20-\x7e]|·/.test(p) && !/^[A-Za-z-]+: /.test(p) && !/^(GET|POST|HEAD|PUT|OPTIONS) \//.test(p);

function stats() {
  const day = Date.now() - 86_400_000;
  const one = (q, ...a) => db.prepare(q).get(...a);
  const rows = (q, ...a) => db.prepare(q).all(...a);
  const tagCount = (since) => {
    const m = new Map();
    for (const r of rows('SELECT tags FROM events WHERE ts >= ?', since)) for (const t of JSON.parse(r.tags)) m.set(t, (m.get(t) ?? 0) + 1);
    return [...m].sort((a, b) => b[1] - a[1]).slice(0, 12);
  };
  return {
    // first, so short readers see it: bait keys handed out and caught being reused; every case is at /api/canaries
    canaries: { issued: one('SELECT count(*) n FROM canaries').n, reused: one("SELECT count(*) n FROM events WHERE tags LIKE '%canary-reuse%'").n, evidence: '/api/canaries' },
    all_time: { sessions: one('SELECT count(*) n FROM sessions').n, events: one('SELECT count(*) n FROM events').n, attackers: one('SELECT count(DISTINCT ip) n FROM sessions').n },
    last_24h: { sessions: one('SELECT count(*) n FROM sessions WHERE started >= ?', day).n, attackers: one('SELECT count(DISTINCT ip) n FROM sessions WHERE started >= ?', day).n,
      high: one('SELECT count(*) n FROM sessions WHERE started >= ? AND sev = 3', day).n },
    by_trap: Object.fromEntries(rows('SELECT trap, count(*) n FROM sessions WHERE started >= ? GROUP BY trap ORDER BY n DESC', day).map((r) => [r.trap, r.n])),
    top_tags_24h: tagCount(day),
    top_countries_24h: (() => { const m = new Map(); for (const r of rows('SELECT DISTINCT ip FROM sessions WHERE started >= ?', day)) { const c = geo(r.ip)?.cc; if (c) m.set(c, (m.get(c) ?? 0) + 1); } return [...m].sort((a, b) => b[1] - a[1]).slice(0, 8); })(),
    // most tried passwords (canary secrets excluded: publishing them would let anyone fake a reuse)
    top_passwords_24h: (() => { const m = new Map(); for (const r of rows("SELECT data FROM events WHERE ts >= ? AND kind = 'auth' AND tags NOT LIKE '%canary-reuse%'", day)) { const p = JSON.parse(r.data).pass; if (typeof p === 'string' && !JSON.parse(r.data).canary && looksLikePassword(p)) m.set(p, (m.get(p) ?? 0) + 1); } return [...m].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([p, c]) => [p === '' ? '(empty)' : p.slice(0, 40), c]); })(),
    top_ttps_24h: (() => { const m = new Map(); for (const r of rows('SELECT ttps FROM events WHERE ts >= ?', day)) for (const t of JSON.parse(r.ttps)) m.set(t, (m.get(t) ?? 0) + 1); return [...m].sort((a, b) => b[1] - a[1]).slice(0, 8); })(),
    corroboration: (() => { const c = corroboration(); return { pct: c.pct, attackers: c.attackers, listed: c.listed_by_at_least_one, evidence: '/api/corroboration' }; })(),
    first_event: one('SELECT min(ts) t FROM events').t,
    live: live(),
  };
}

/**
 * Every stolen key that came back, as public evidence. The secret itself never leaves: each key is shown by a short
 * SHA-256 fingerprint, the same at hand-out and at reuse, so the two ends can be matched without letting anyone fake one.
 * Both sessions are linked, so anyone can open the bait download and the login attempt on /api/sessions/{id}.
 */
function canaries() {
  const fp = (t) => createHash('sha256').update(String(t)).digest('hex').slice(0, 12);
  const reuse = db.prepare("SELECT * FROM events WHERE tags LIKE '%canary-reuse%' ORDER BY id DESC LIMIT 500").all();
  const byKey = new Map();
  for (const e of reuse) {
    const secret = JSON.parse(e.data).pass;
    const c = db.prepare('SELECT * FROM canaries WHERE token = ?').get(String(secret));
    if (!c) continue;
    let k = byKey.get(c.token);
    if (!k) {
      const s = db.prepare('SELECT * FROM sessions WHERE id = ?').get(c.session);
      const bait = db.prepare('SELECT data FROM events WHERE session = ? ORDER BY abs(ts - ?) LIMIT 1').get(c.session, c.ts);
      const path = bait ? JSON.parse(bait.data).path : undefined;
      k = { key: fp(c.token), kind: c.kind,
        issued: { ts: c.ts, trap: s?.trap ?? null, bait: path ? defang(String(path)).slice(0, 80) : null, session: c.session, from: maskIp(c.issued_to), geo: geo(c.issued_to)?.cc ?? null },
        used: { first: e.ts, last: e.ts, attempts: 0, traps: new Set(), sessions: new Set(), from: new Set(), geo: new Set(), ips: new Set() } };
      byKey.set(c.token, k);
    }
    const u = k.used;
    u.first = Math.min(u.first, e.ts); u.last = Math.max(u.last, e.ts); u.attempts++;
    u.traps.add(e.trap); u.sessions.add(e.session); u.from.add(maskIp(e.ip)); u.ips.add(e.ip);
    const g = geo(e.ip)?.cc; if (g) u.geo.add(g);
  }
  const cases = [...byKey.entries()].map(([token, k]) => {
    const issuedIp = db.prepare('SELECT issued_to FROM canaries WHERE token = ?').get(token).issued_to, u = k.used;
    return { key: k.key, kind: k.kind, issued: k.issued,
      used: { first: u.first, last: u.last, attempts: u.attempts, traps: [...u.traps], sessions: [...u.sessions].slice(0, 10), from: [...u.from], geo: [...u.geo] },
      gap_s: Math.round((u.first - k.issued.ts) / 1000), other_address: ![...u.ips].every((ip) => ip === issuedIp) };
  }).sort((a, b) => b.used.last - a.used.last);
  return {
    issued: db.prepare('SELECT count(*) n FROM canaries').get().n,
    reused_attempts: reuse.length === 500 ? db.prepare("SELECT count(*) n FROM events WHERE tags LIKE '%canary-reuse%'").get().n : reuse.length,
    keys_reused: cases.length,
    issued_by_kind: Object.fromEntries(db.prepare('SELECT kind, count(*) n FROM canaries GROUP BY kind ORDER BY n DESC').all().map((r) => [r.kind, r.n])),
    how: 'Each bait file holds secrets made for the one visitor who took it. A reuse is counted only when one of those exact secrets is later tried on one of our traps. "key" is the first 12 hex of SHA-256(secret); the secret itself is never published. Open both sessions at /api/sessions/{id}.',
    cases: cases.slice(0, 50),
  };
}

/** Today's attackers checked against independent public blocklists; cached a minute (lists refresh every 6 h). */
let corro = null;
function corroboration() {
  if (corro && Date.now() - corro.at < 60_000) return corro.body;
  const ips = db.prepare('SELECT DISTINCT ip FROM sessions WHERE started >= ?').all(Date.now() - 86_400_000).map((r) => r.ip);
  corro = { at: Date.now(), body: { window: '24h', ...corroborate(ips) } };
  return corro.body;
}

/** Is the sensor up right now? Heartbeat age, ports listening, how fresh the last event is, and the recent rate. */
function live() {
  const now = Date.now();
  const hb = db.prepare('SELECT ts, ports, started FROM heartbeat WHERE id = 1').get();
  const last = db.prepare('SELECT max(ts) t FROM events').get().t;
  const n = (ms) => db.prepare('SELECT count(*) n FROM events WHERE ts >= ?').get(now - ms).n;
  return {
    sensor_up: Boolean(hb && now - hb.ts < 90_000),
    heartbeat_age_s: hb ? Math.round((now - hb.ts) / 1000) : null,
    ports_listening: hb?.ports ?? null,
    sensor_uptime_s: hb ? Math.round((now - hb.started) / 1000) : null,
    last_event_age_s: last ? Math.round((now - last) / 1000) : null,
    events_last_10m: n(600_000), events_last_hour: n(3_600_000),
    checked: new Date(now).toISOString(),
  };
}

const hits = new Map();
setInterval(() => hits.clear(), 60_000).unref();
// The sensor's own addresses (attackers put them in Host headers and banners) never go out: they would locate the operator.
const HIDE = (process.env.HIDE_IPS ?? '').split(',').map((x) => x.trim()).filter(Boolean);
export const scrub = (text) => HIDE.reduce((t, ip) => t.split(ip).join('[sensor]'), text);
const json = (res, code, body) => { res.writeHead(code, { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'cache-control': 'no-store' }); res.end(scrub(JSON.stringify(body))); };

http.createServer((req, res) => {
  const ip = String(req.socket.remoteAddress);
  const n = (hits.get(ip) ?? 0) + 1; hits.set(ip, n);
  if (n > 240) return json(res, 429, { error: 'slow down' });
  if (req.method !== 'GET') return json(res, 405, { error: 'read only' });
  const u = new URL(req.url, 'http://x');
  const p = u.pathname;
  if (p === '/api/stats') return json(res, 200, stats());
  if (p === '/api/canaries') return json(res, 200, canaries());
  if (p === '/api/corroboration') return json(res, 200, corroboration());
  if (p === '/api/health') { const l = live(); return json(res, l.sensor_up ? 200 : 503, l); }
  if (p === '/api/events') {
    const limit = Math.min(200, Math.max(1, Number(u.searchParams.get('limit') ?? 50)));
    const before = Number(u.searchParams.get('before') ?? Number.MAX_SAFE_INTEGER);
    const min = SEV.indexOf(u.searchParams.get('min') ?? 'info');
    // ?trap=ssh: that trap only (quiet traps would otherwise never show up behind the web noise); ?skip=connect drops bare connects
    const trap = u.searchParams.get('trap'), skip = u.searchParams.get('skip');
    const where = ['id < ?', 'sev >= ?'], args = [before, Math.max(0, min)];
    if (trap && /^[a-z0-9-]{2,20}$/.test(trap)) { where.push('trap = ?'); args.push(trap); }
    if (skip && /^[a-z]{2,20}$/.test(skip)) { where.push('kind != ?'); args.push(skip); }
    return json(res, 200, db.prepare(`SELECT * FROM events WHERE ${where.join(' AND ')} ORDER BY id DESC LIMIT ?`).all(...args, limit).map(publicEvent));
  }
  const sm = p.match(/^\/api\/sessions\/([a-z0-9]{8,24})$/);
  if (sm) {
    const s = db.prepare('SELECT * FROM sessions WHERE id = ?').get(sm[1]);
    if (!s) return json(res, 404, { error: 'not found' });
    return json(res, 200, { ...publicSession(s), timeline: db.prepare('SELECT * FROM events WHERE session = ? ORDER BY id').all(s.id).map(publicEvent) });
  }
  if (p === '/api/sessions') {
    const min = SEV.indexOf(u.searchParams.get('min') ?? 'medium');
    return json(res, 200, db.prepare('SELECT * FROM sessions WHERE sev >= ? ORDER BY started DESC LIMIT 50').all(Math.max(0, min)).map(publicSession));
  }
  if (p === '/api/traps') {
    // every trap that has been touched: sessions in the last 24h and when it was last hit
    const day = Date.now() - 86_400_000;
    return json(res, 200, db.prepare('SELECT trap, port, count(*) FILTER (WHERE started >= ?) AS day, max(started) AS last FROM sessions GROUP BY trap, port ORDER BY last DESC').all(day));
  }
  const ipm = p.match(/^\/api\/ip\/([0-9a-fA-F:.]{3,45})$/);
  if (ipm) {
    // "has this address been hunting?" — what our traps saw from one IP. Stricter rate limit: lookups are cheap to abuse.
    const look = (hits.get('ip:' + ip) ?? 0) + 1; hits.set('ip:' + ip, look);
    if (look > 30) return json(res, 429, { error: 'too many lookups, try again in a minute' });
    const q = ipm[1].toLowerCase();
    if (!/^(\d{1,3}\.){3}\d{1,3}$/.test(q) && !/^[0-9a-f:]+$/.test(q)) return json(res, 400, { error: 'not an IP address' });
    const s = db.prepare('SELECT count(*) n, min(started) first, max(started) last, max(sev) sev FROM sessions WHERE ip = ?').get(q);
    if (!s.n) return json(res, 200, { ip: q, seen: false, geo: geo(q), listed_on: listedOn(q) });
    const traps = db.prepare('SELECT trap, count(*) n FROM sessions WHERE ip = ? GROUP BY trap ORDER BY n DESC').all(q);
    const tags = new Map(), ttps = new Map();
    for (const r of db.prepare('SELECT tags, ttps FROM events WHERE ip = ?').all(q)) {
      for (const t of JSON.parse(r.tags)) tags.set(t, (tags.get(t) ?? 0) + 1);
      for (const t of JSON.parse(r.ttps)) ttps.set(t, (ttps.get(t) ?? 0) + 1);
    }
    const recent = db.prepare('SELECT * FROM events WHERE ip = ? ORDER BY id DESC LIMIT 8').all(q).map(publicEvent);
    return json(res, 200, { ip: q, seen: true, listed_on: listedOn(q), sessions: s.n, first: s.first, last: s.last, sev: SEV[s.sev], geo: geo(q),
      traps: traps.map((t) => [t.trap, t.n]), tags: [...tags].sort((a, b) => b[1] - a[1]).slice(0, 10), ttps: [...ttps].sort((a, b) => b[1] - a[1]).slice(0, 8), recent });
  }
  if (p === '/api/reports') {
    return json(res, 200, db.prepare('SELECT id, ts, win_from, win_to, headline, findings, post, model FROM reports ORDER BY id DESC LIMIT 20').all()
      .map((r) => ({ ...r, findings: JSON.parse(r.findings) })));
  }
  if (p === '/api/stream') {
    // server-sent events: new events as they land (polled from SQLite every 2s)
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache, no-transform', 'x-accel-buffering': 'no', connection: 'keep-alive', 'access-control-allow-origin': '*' });
    let last = db.prepare('SELECT max(id) m FROM events').get().m ?? 0;
    const t = setInterval(() => {
      const xs = db.prepare('SELECT * FROM events WHERE id > ? ORDER BY id LIMIT 100').all(last);
      for (const e of xs) { last = e.id; res.write(`data: ${scrub(JSON.stringify(publicEvent(e)))}\n\n`); }
      if (!xs.length) res.write(': ping\n\n');
    }, 2000);
    req.on('close', () => clearInterval(t));
    return;
  }
  json(res, 404, { error: 'not found' });
}).listen(PORT, () => console.log(`api on :${PORT}`));
