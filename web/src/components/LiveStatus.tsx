'use client';
import { useEffect, useState } from 'react';

type Live = { sensor_up: boolean; heartbeat_age_s: number | null; ports_listening: number | null; last_event_age_s: number | null; events_last_10m: number; events_last_hour: number };

const ago = (s: number | null) => (s == null ? '—' : s < 60 ? `${s}s ago` : s < 3600 ? `${Math.floor(s / 60)}m ago` : `${Math.floor(s / 3600)}h ago`);

/** Proof of life from /api/health, refreshed every 15 s: a quiet feed and a dead sensor look different. */
export default function LiveStatus({ initial }: { initial?: Live }) {
  const [l, setL] = useState<Live | undefined>(initial);
  useEffect(() => {
    let on = true;
    const tick = () => fetch('/api/health', { cache: 'no-store' }).then((r) => r.json()).then((x) => { if (on) setL(x); }).catch(() => {});
    const t = setInterval(tick, 15_000);
    return () => { on = false; clearInterval(t); };
  }, []);
  if (!l) return null;
  return (
    <p className={`livestatus ${l.sensor_up ? 'up' : 'down'}`} aria-live="polite">
      <span className="dot" />
      <b>{l.sensor_up ? 'Sensor up' : 'Sensor not reporting'}</b>
      <span>heartbeat {ago(l.heartbeat_age_s)}</span>
      <span>{l.ports_listening ?? '—'} trap ports listening</span>
      <span>last event {ago(l.last_event_age_s)}</span>
      <span>{l.events_last_hour} events in the last hour</span>
    </p>
  );
}
