'use client';
import { useCallback, useEffect, useState } from 'react';

type Overview = {
  ca: string | null; chain: string; explorer: string;
  sensor: { sensor_up: boolean; ports_listening: number | null; last_event_age_s: number | null; events_last_hour: number } | null;
  last_24h: { sessions: number; attackers: number; high: number } | null;
  canaries: { issued: number; reused: number } | null;
};
type Check = { ca: string; chain: string; name: string | null; symbol: string | null; decimals: number | null; supply: string | null };

const KEY = 'snare-admin';
const n = (v?: number | null) => (v === undefined || v === null ? '—' : v.toLocaleString('en-US'));
const supply = (s: string | null, d: number | null) => {
  if (!s) return '—';
  if (d === null) return s;
  const whole = BigInt(s) / 10n ** BigInt(d);
  return whole.toLocaleString('en-US');
};

export default function AdminPanel() {
  const [token, setToken] = useState('');
  const [typed, setTyped] = useState('');
  const [ov, setOv] = useState<Overview | null>(null);
  const [err, setErr] = useState('');
  const [ca, setCa] = useState('');
  const [check, setCheck] = useState<Check | null>(null);
  const [busy, setBusy] = useState<'' | 'check' | 'save' | 'remove' | 'login'>('');
  const [msg, setMsg] = useState('');

  const call = useCallback(async (path: string, init?: RequestInit, t = token) => {
    const r = await fetch(path, { ...init, headers: { ...(init?.headers ?? {}), authorization: `Bearer ${t}`, 'content-type': 'application/json' }, cache: 'no-store' });
    const j = await r.json().catch(() => ({ error: `HTTP ${r.status}` }));
    if (!r.ok) throw Object.assign(new Error(j.error ?? `HTTP ${r.status}`), { status: r.status });
    return j;
  }, [token]);

  const load = useCallback(async (t: string) => {
    setBusy('login'); setErr('');
    try { setOv(await call('/admin/api/overview', undefined, t)); setToken(t); try { sessionStorage.setItem(KEY, t); } catch { /* private mode */ } }
    catch (e) { setErr((e as Error).message); setToken(''); try { sessionStorage.removeItem(KEY); } catch { /* */ } }
    finally { setBusy(''); }
  }, [call]);

  useEffect(() => { let t = ''; try { t = sessionStorage.getItem(KEY) ?? ''; } catch { /* */ } if (t) load(t); }, [load]);
  useEffect(() => { if (!token) return; const i = setInterval(() => call('/admin/api/overview').then(setOv).catch(() => {}), 15_000); return () => clearInterval(i); }, [token, call]);

  const doCheck = async () => {
    setBusy('check'); setMsg(''); setCheck(null);
    try { setCheck(await call(`/admin/api/token?check=${encodeURIComponent(ca.trim())}`)); } catch (e) { setMsg((e as Error).message); } finally { setBusy(''); }
  };
  const doSave = async () => {
    setBusy('save'); setMsg('');
    try { await call('/admin/api/token', { method: 'POST', body: JSON.stringify({ ca: check?.ca ?? ca.trim() }) }); setMsg('Saved. The site shows it now.'); setCheck(null); setCa(''); setOv(await call('/admin/api/overview')); }
    catch (e) { setMsg((e as Error).message); } finally { setBusy(''); }
  };
  const doRemove = async () => {
    setBusy('remove'); setMsg('');
    try { await call('/admin/api/token', { method: 'POST', body: JSON.stringify({ ca: null }) }); setMsg('Removed from the site.'); setOv(await call('/admin/api/overview')); }
    catch (e) { setMsg((e as Error).message); } finally { setBusy(''); }
  };
  const logout = () => { setToken(''); setOv(null); try { sessionStorage.removeItem(KEY); } catch { /* */ } };

  if (!token || !ov) {
    return (
      <form className="adm-login" onSubmit={(e) => { e.preventDefault(); load(typed.trim()); }}>
        <h1>Admin</h1>
        <label htmlFor="adm-t">Admin token</label>
        <input id="adm-t" type="password" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="SNARE_ADMIN_TOKEN from web.env" />
        <button className="btn white" disabled={!typed.trim() || busy === 'login'}>{busy === 'login' ? 'Checking…' : 'Open'}</button>
        {err && <p className="adm-err" role="alert">{err}</p>}
      </form>
    );
  }

  const s = ov.sensor;
  return (
    <div className="adm-body">
      <div className="adm-top"><h1>Admin</h1><button className="btn ghost sm" onClick={logout}>Log out</button></div>

      <section className="adm-card">
        <h2>Token contract</h2>
        <p className="adm-sub">Chain: <b>{ov.chain}</b>. Saving shows the address on the homepage at once, no restart.</p>
        <div className="adm-cur">
          <span>On the site now</span>
          {ov.ca ? <><code>{ov.ca}</code><a href={`${ov.explorer}/address/${ov.ca}`} target="_blank" rel="noreferrer">explorer ↗</a><button className="btn ghost sm" onClick={doRemove} disabled={busy !== ''}>{busy === 'remove' ? 'Removing…' : 'Remove CA'}</button></> : <code className="dim">not set (the site says “not launched yet”)</code>}
        </div>
        <div className="adm-ca">
          <label htmlFor="adm-ca" className="sr">Contract address</label>
          <input id="adm-ca" value={ca} onChange={(e) => { setCa(e.target.value); setCheck(null); setMsg(''); }} placeholder="0x… token contract" spellCheck={false} autoComplete="off" />
          <button className="btn ghost" onClick={doCheck} disabled={!ca.trim() || busy !== ''}>{busy === 'check' ? 'Checking…' : 'Check'}</button>
        </div>
        {check && (
          <div className="adm-check">
            <div><span>Name</span><b>{check.name ?? '—'}</b></div>
            <div><span>Symbol</span><b>{check.symbol ?? '—'}</b></div>
            <div><span>Supply</span><b>{supply(check.supply, check.decimals)}</b></div>
            <div><span>Chain</span><b>{check.chain}</b></div>
            <button className="btn white" onClick={doSave} disabled={busy !== ''}>{busy === 'save' ? 'Saving…' : 'Save to the site'}</button>
          </div>
        )}
        {msg && <p className="adm-msg" role="status">{msg}</p>}
      </section>

      <section className="adm-grid">
        <div className="adm-card"><span className="adm-k">Sensor</span><b className={s?.sensor_up ? 'ok' : 'bad'}>{s ? (s.sensor_up ? 'up' : 'DOWN') : '—'}</b><small>{n(s?.ports_listening)} ports · last event {s?.last_event_age_s ?? '—'}s ago</small></div>
        <div className="adm-card"><span className="adm-k">Events, last hour</span><b>{n(s?.events_last_hour)}</b><small>{n(ov.last_24h?.sessions)} sessions in 24h</small></div>
        <div className="adm-card"><span className="adm-k">Attackers, 24h</span><b>{n(ov.last_24h?.attackers)}</b><small>{n(ov.last_24h?.high)} high severity</small></div>
        <div className="adm-card"><span className="adm-k">Canary keys</span><b>{n(ov.canaries?.reused)}</b><small>reused of {n(ov.canaries?.issued)} handed out</small></div>
      </section>
    </div>
  );
}
