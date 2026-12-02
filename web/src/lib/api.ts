// Reads the trap API from the server side. If the sensor or API is down, pages render empty states, never made-up numbers.
const API = process.env.SNARE_API ?? 'http://127.0.0.1:8790';

export type Sev = 'info' | 'low' | 'medium' | 'high';
export type Geo = { cc: string | null; country: string | null; city: string | null; lat: number; lon: number } | null;
export type TrapEvent = { id: number; ts: number; session: string; trap: string; from: string; geo?: Geo; kind: string; sev: Sev; tags: string[]; ttps: string[]; data: Record<string, unknown> };
export type Stats = {
  all_time: { sessions: number; events: number; attackers: number };
  last_24h: { sessions: number; attackers: number; high: number };
  by_trap: Record<string, number>; top_tags_24h: [string, number][]; top_countries_24h?: [string, number][];
  top_passwords_24h?: [string, number][]; top_ttps_24h?: [string, number][];
  canaries: { issued: number; reused: number }; first_event: number | null;
  live?: { sensor_up: boolean; heartbeat_age_s: number | null; ports_listening: number | null; sensor_uptime_s: number | null; last_event_age_s: number | null; events_last_10m: number; events_last_hour: number; checked: string };
};
export type Report = { id: number; ts: number; win_from: number; win_to: number; headline: string; findings: string[]; post: string | null; model: string | null };

async function get<T>(path: string): Promise<T | null> {
  try {
    const r = await fetch(`${API}${path}`, { cache: 'no-store', signal: AbortSignal.timeout(3000) });
    return r.ok ? ((await r.json()) as T) : null;
  } catch { return null; }
}
export const getStats = () => get<Stats>('/api/stats');
export const getEvents = (q = 'limit=8') => get<TrapEvent[]>(`/api/events?${q}`);
export const getReports = () => get<Report[]>('/api/reports');
export type Session = { id: string; trap: string; port: number; from: string; geo?: Geo; started: number; ended: number | null; events: number; sev: Sev; tags: string[]; ttps: string[] };
export const getSessions = (q = 'min=high') => get<Session[]>(`/api/sessions?${q}`);
export const getSession = (id: string) => get<Session & { timeline: TrapEvent[] }>(`/api/sessions/${encodeURIComponent(id)}`);
export type TrapStatus = { trap: string; port: number; day: number; last: number };
export const getTrapStatus = () => get<TrapStatus[]>('/api/traps');
export type CanaryCase = {
  key: string; kind: string; gap_s: number; other_address: boolean;
  issued: { ts: number; trap: string | null; bait: string | null; session: string; from: string; geo: string | null };
  used: { first: number; last: number; attempts: number; traps: string[]; sessions: string[]; from: string[]; geo: string[] };
};
export type Canaries = { issued: number; reused_attempts: number; keys_reused: number; issued_by_kind: Record<string, number>; how: string; cases: CanaryCase[] };
export const getCanaries = () => get<Canaries>('/api/canaries');
export type Corroboration = {
  window: string; attackers: number; listed_by_at_least_one: number; pct: number | null; how: string;
  lists: { name: string; about: string; source: string; entries: number; updated: number | null; matched: number; error: string | null }[];
};
export const getCorroboration = () => get<Corroboration>('/api/corroboration');
