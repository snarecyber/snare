'use client';
import { useEffect, useState } from 'react';
import type { TrapEvent } from '@/lib/api';
import { TRAP_NAMES, ago, describe } from '@/lib/describe';
import { useTrapStream } from '@/lib/stream';

const ORDER = ['info', 'low', 'medium', 'high'];

/** Event list kept current from the shared live stream. Starts from what the server rendered. */
export default function LiveFeed({ initial, max = 8, minSev = 'info' }: { initial: TrapEvent[]; max?: number; minSev?: 'info' | 'low' | 'medium' | 'high' }) {
  const [items, setItems] = useState(initial);
  const [now, setNow] = useState<number | null>(null);
  const [fresh, setFresh] = useState<number | null>(null);
  useTrapStream((e) => {
    if (ORDER.indexOf(e.sev) < ORDER.indexOf(minSev)) return;
    setItems((xs) => [e, ...xs.filter((x) => x.id !== e.id)].slice(0, max)); setFresh(e.id);
  });
  useEffect(() => { const tick = () => setNow(Date.now()); const first = setTimeout(tick, 0); const t = setInterval(tick, 5000); return () => { clearTimeout(first); clearInterval(t); }; }, []);
  if (!items.length) return <div className="empty">Waiting for the first attacker. The traps are listening.</div>;
  return (
    <ul className="feed">
      {items.map((e) => (
        <li key={e.id} className={`ev sev-${e.sev}${e.id === fresh ? ' fresh' : ''}`}>
          <span className="ev-trap">{TRAP_NAMES[e.trap] ?? e.trap}</span>
          <span className="ev-what"><code>{describe(e)}</code>{e.tags.filter((t) => !t.endsWith('-probe')).slice(0, 1).map((t) => <i key={t}>{t}</i>)}</span>
          <span className="ev-from">{e.geo?.cc ? `${e.geo.cc} · ` : ''}{e.from}</span>
          <span className="ev-when" suppressHydrationWarning>{now ? ago(e.ts, now) : ''}</span>
        </li>
      ))}
    </ul>
  );
}
