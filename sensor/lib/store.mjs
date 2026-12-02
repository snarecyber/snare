// Everything the traps see goes here: one row per session, one row per event. Node's built-in SQLite.
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const PATH = process.env.TRAP_DB || new URL('../../data/snare.db', import.meta.url).pathname;
mkdirSync(dirname(PATH), { recursive: true });
export const db = new DatabaseSync(PATH);
db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA busy_timeout = 5000;
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY, trap TEXT NOT NULL, port INTEGER NOT NULL, ip TEXT NOT NULL,
  started INTEGER NOT NULL, ended INTEGER, bytes INTEGER DEFAULT 0, events INTEGER DEFAULT 0,
  sev INTEGER DEFAULT 0, tags TEXT DEFAULT '[]', ttps TEXT DEFAULT '[]'
);
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, session TEXT NOT NULL, trap TEXT NOT NULL,
  ip TEXT NOT NULL, kind TEXT NOT NULL, data TEXT NOT NULL, sev INTEGER DEFAULT 0, tags TEXT DEFAULT '[]', ttps TEXT DEFAULT '[]'
);
CREATE INDEX IF NOT EXISTS events_ts ON events(ts);
CREATE INDEX IF NOT EXISTS events_ip ON events(ip);
CREATE INDEX IF NOT EXISTS sessions_started ON sessions(started);
-- canary credentials handed out by bait files: if one comes back anywhere, we know who it was
-- the sensor writes here every 30 s, so "quiet" and "down" can be told apart from outside
CREATE TABLE IF NOT EXISTS heartbeat (id INTEGER PRIMARY KEY CHECK (id = 1), ts INTEGER NOT NULL, ports INTEGER NOT NULL, started INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS canaries (
  token TEXT PRIMARY KEY, kind TEXT NOT NULL, issued_to TEXT NOT NULL, session TEXT NOT NULL, ts INTEGER NOT NULL
);
`);

const insSession = db.prepare('INSERT INTO sessions (id, trap, port, ip, started) VALUES (?, ?, ?, ?, ?)');
const insEvent = db.prepare('INSERT INTO events (ts, session, trap, ip, kind, data, sev, tags, ttps) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
const getSession = db.prepare('SELECT sev, tags, ttps FROM sessions WHERE id = ?');
const updSession = db.prepare('UPDATE sessions SET events = events + 1, sev = ?, tags = ?, ttps = ? WHERE id = ?');
const endSession = db.prepare('UPDATE sessions SET ended = ?, bytes = ? WHERE id = ?');
const insCanary = db.prepare('INSERT OR IGNORE INTO canaries (token, kind, issued_to, session, ts) VALUES (?, ?, ?, ?, ?)');
const findCanary = db.prepare('SELECT * FROM canaries WHERE token = ?');

export const openSession = (id, trap, port, ip) => insSession.run(id, trap, port, ip, Date.now());
export const closeSession = (id, bytes) => endSession.run(Date.now(), bytes, id);

/** Record an event and fold its severity, tags and techniques into the session. */
export function record(session, trap, ip, kind, data, { sev = 0, tags = [], ttps = [] } = {}) {
  insEvent.run(Date.now(), session, trap, ip, kind, JSON.stringify(data), sev, JSON.stringify(tags), JSON.stringify(ttps));
  const s = getSession.get(session);
  if (!s) return;
  const t = [...new Set([...JSON.parse(s.tags), ...tags])], x = [...new Set([...JSON.parse(s.ttps), ...ttps])];
  updSession.run(Math.max(s.sev, sev), JSON.stringify(t), JSON.stringify(x), session);
}

export const issueCanary = (token, kind, ip, session) => insCanary.run(token, kind, ip, session, Date.now());
export const canary = (token) => (token ? findCanary.get(String(token)) : undefined);

const upBeat = db.prepare('INSERT INTO heartbeat (id, ts, ports, started) VALUES (1, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET ts = excluded.ts, ports = excluded.ports, started = excluded.started');
export const beat = (ports, started) => upBeat.run(Date.now(), ports, started);

/** A password/secret seen anywhere: if it is one of our canaries, tag the event as a reuse of stolen bait. */
export const authLabels = (secret, base) => { const c = canary(secret); return { c, labels: c ? { sev: 3, tags: ['canary-reuse', ...base.tags], ttps: base.ttps } : base }; };
