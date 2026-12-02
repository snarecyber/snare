// Independent corroboration: are the addresses that hit our traps also reported by other people's sensors?
// Public blocklists are fetched every 6 hours (kept in memory, nothing written) and today's attacker addresses are
// matched against them. Only counts go out; addresses never do.
const LISTS = [
  { id: 'blocklist_de', name: 'blocklist.de', about: 'Attacks reported by fail2ban servers worldwide', url: 'https://lists.blocklist.de/lists/all.txt' },
  { id: 'cins_army', name: 'CINS Army', about: 'Collective Intelligence Network Security, from Sentinel IPS sensors', url: 'https://cinsscore.com/list/ci-badguys.txt' },
  { id: 'firehol_level2', name: 'FireHOL level 2', about: 'Aggregate of attack lists over the last 48 hours', url: 'https://raw.githubusercontent.com/firehol/blocklist-ipsets/master/firehol_level2.netset' },
  { id: 'greensnow', name: 'GreenSnow', about: 'Scanners and brute-forcers seen by GreenSnow honeypots', url: 'https://blocklist.greensnow.co/greensnow.txt' },
  { id: 'et_compromised', name: 'Emerging Threats', about: 'Known compromised hosts (Proofpoint ET)', url: 'https://rules.emergingthreats.net/blockrules/compromised-ips.txt' },
  { id: 'spamhaus_drop', name: 'Spamhaus DROP', about: 'Networks hijacked or run by criminals', url: 'https://www.spamhaus.org/drop/drop_v4.json', json: true },
];

const toInt = (ip) => { const p = ip.split('.').map(Number); return p.length === 4 && p.every((x) => x >= 0 && x <= 255) ? ((p[0] << 24) >>> 0) + (p[1] << 16) + (p[2] << 8) + p[3] : null; };
const state = new Map(); // id -> { ips:Set<number>, ranges:[start,end][], entries, updated, error }

function parse(text, json) {
  const ips = new Set(), ranges = [];
  const lines = json ? text.split('\n').map((l) => { try { return JSON.parse(l).cidr ?? ''; } catch { return ''; } }) : text.split('\n');
  for (const raw of lines) {
    const l = raw.trim().split(/[\s;#]/)[0];
    if (!l || !/^\d/.test(l)) continue;
    const [addr, bits] = l.split('/');
    const n = toInt(addr); if (n === null) continue;
    if (!bits || bits === '32') { ips.add(n); continue; }
    const b = Number(bits); if (!(b >= 8 && b < 32)) continue; // never trust a /0-/7 entry: it would match half the internet
    const mask = b === 0 ? 0 : (~0 << (32 - b)) >>> 0;
    const start = (n & mask) >>> 0; ranges.push([start, start + 2 ** (32 - b) - 1]);
  }
  ranges.sort((a, c) => a[0] - c[0]);
  return { ips, ranges };
}

async function refresh() {
  await Promise.all(LISTS.map(async (l) => {
    try {
      const r = await fetch(l.url, { headers: { 'user-agent': 'snare-corroboration/1.0 (+https://snarecyber.cloud)' }, signal: AbortSignal.timeout(60_000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const p = parse(await r.text(), l.json);
      if (!p.ips.size && !p.ranges.length) throw new Error('empty list');
      state.set(l.id, { ...p, entries: p.ips.size + p.ranges.length, updated: Date.now(), error: null });
    } catch (e) {
      const old = state.get(l.id);
      state.set(l.id, { ...(old ?? { ips: new Set(), ranges: [], entries: 0, updated: null }), error: String(e.message).slice(0, 80) });
    }
  }));
}
refresh(); setInterval(refresh, 6 * 3600_000).unref();

function inList(s, n) {
  if (s.ips.has(n)) return true;
  let lo = 0, hi = s.ranges.length - 1;
  while (lo <= hi) { const m = (lo + hi) >> 1; const [a, b] = s.ranges[m]; if (n < a) hi = m - 1; else if (n > b) lo = m + 1; else return true; }
  return false;
}

/** Which public lists also carry this address (names only). */
export function listedOn(ip) {
  const n = toInt(String(ip)); if (n === null) return [];
  return LISTS.filter((l) => { const s = state.get(l.id); return s && inList(s, n); }).map((l) => l.name);
}

/** Share of the given attacker addresses that at least one independent list also reports. */
export function corroborate(addresses) {
  const v4 = [...new Set(addresses)].map((ip) => [ip, toInt(ip)]).filter(([, n]) => n !== null);
  const per = new Map(LISTS.map((l) => [l.id, 0]));
  let any = 0;
  for (const [, n] of v4) {
    let hit = false;
    for (const l of LISTS) { const s = state.get(l.id); if (s && inList(s, n)) { per.set(l.id, per.get(l.id) + 1); hit = true; } }
    if (hit) any++;
  }
  return {
    attackers: v4.length, listed_by_at_least_one: any, pct: v4.length ? Math.round((any / v4.length) * 1000) / 10 : null,
    lists: LISTS.map((l) => { const s = state.get(l.id); return { name: l.name, about: l.about, source: l.url, entries: s?.entries ?? 0, updated: s?.updated ?? null, matched: per.get(l.id), error: s?.error ?? null }; }),
    how: 'Each distinct IPv4 address that touched a Snare trap in the window is looked up in public blocklists run by other people. A match means someone else, on their own sensors, saw the same address attacking. Addresses are never published; only the counts.',
  };
}
