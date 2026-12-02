'use client';
import { useState } from 'react';
import type { TrapEvent } from '@/lib/api';
import { TRAP_NAMES, describe } from '@/lib/describe';
import { mitre } from '@/lib/mitre';

type Result = { ip: string; seen: boolean; listed_on?: string[]; sessions?: number; first?: number; last?: number; sev?: string; geo?: { cc: string | null; country: string | null; city: string | null } | null;
  traps?: [string, number][]; tags?: [string, number][]; ttps?: [string, number][]; recent?: TrapEvent[]; error?: string };

const when = (ts?: number) => (ts ? new Date(ts).toISOString().replace('T', ' ').slice(0, 16) + ' UTC' : '');

/** "Has this address been hunting?" Looks an IP up in what our traps have recorded. */
export default function IpCheck() {
  const [ip, setIp] = useState('');
  const [busy, setBusy] = useState(false);
  const [r, setR] = useState<Result | null>(null);
  const check = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = ip.trim(); if (!q) return;
    setBusy(true); setR(null);
    try { const res = await fetch(`/api/ip/${encodeURIComponent(q)}`); setR(await res.json()); } catch { setR({ ip: q, seen: false, error: 'lookup failed, try again' }); }
    setBusy(false);
  };
  return (
    <div className="ipcheck">
      <form onSubmit={check} className="ip-form">
        <label htmlFor="ip" className="sr">IP address</label>
        <input id="ip" value={ip} onChange={(e) => setIp(e.target.value)} placeholder="e.g. 185.220.101.33" inputMode="decimal" autoComplete="off" spellCheck={false} />
        <button className="btn white" disabled={busy}>{busy ? 'Checking…' : 'Check this IP'}</button>
      </form>
      {r && (
        r.error ? <p className="ip-msg">{r.error}</p> : !r.seen ? (
          <div className="ip-card clean"><b>No record.</b> Our traps have not seen {r.ip}{r.geo?.country ? ` (${r.geo.country})` : ''}. That is good news, not a guarantee.{r.listed_on?.length ? <span className="ip-listed"> But other people&apos;s sensors have: listed on {r.listed_on.join(', ')}.</span> : null}</div>
        ) : (
          <div className={`ip-card sev-${r.sev}`}>
            <div className="ip-head"><b>{r.ip}</b><span>{r.geo?.country ?? 'unknown origin'} · {r.sessions} session{r.sessions === 1 ? '' : 's'} · worst: {r.sev}</span></div>
            {r.listed_on?.length ? <p className="ip-listed">Also reported independently by {r.listed_on.join(', ')}.</p> : <p className="ip-listed dim">Not on the public blocklists we check (yet).</p>}
            <div className="ip-grid">
              <div><h4>Seen</h4><p>{when(r.first)}<br />to {when(r.last)}</p></div>
              <div><h4>Traps hit</h4><p>{r.traps?.map(([t, n]) => `${TRAP_NAMES[t] ?? t} ×${n}`).join(', ')}</p></div>
              <div><h4>What it tried</h4><p>{r.ttps?.length ? r.ttps.map(([t]) => mitre(t)).join(', ') : 'scanning only'}</p></div>
            </div>
            {r.recent?.length ? <ul className="ip-recent">{r.recent.map((e) => <li key={e.id}><code>{describe(e)}</code><span>{TRAP_NAMES[e.trap] ?? e.trap}</span></li>)}</ul> : null}
          </div>
        )
      )}
    </div>
  );
}
