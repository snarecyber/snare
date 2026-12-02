'use client';
import { useEffect, useRef, useState } from 'react';
import type { Session, TrapEvent } from '@/lib/api';
import { TRAP_NAMES, describe } from '@/lib/describe';
import { mitre } from '@/lib/mitre';

const LABEL: Record<string, string> = { connect: 'connected', auth: 'tried to log in', login: 'got the fake shell', command: 'ran', request: 'requested', rpc: 'called', pubkey: 'offered a key', 'forward-attempt': 'tried to tunnel' };

/** Replays one real recorded session, line by line, once it scrolls into view. */
export default function AttackReplay({ session, timeline }: { session: Session; timeline: TrapEvent[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const el = box.current!; let t: ReturnType<typeof setInterval> | undefined;
    const io = new IntersectionObserver(([x]) => {
      if (!x.isIntersecting) return;
      io.disconnect();
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setShown(timeline.length + 1); return; }
      t = setInterval(() => setShown((n) => { if (n > timeline.length) { clearInterval(t); return n; } return n + 1; }), 650);
    }, { threshold: 0.35 });
    io.observe(el);
    return () => { io.disconnect(); if (t) clearInterval(t); };
  }, [timeline.length]);
  const t0 = timeline[0]?.ts ?? session.started;
  const dur = ((timeline.at(-1)?.ts ?? t0) - t0) / 1000;
  return (
    <div ref={box} className="replay">
      <div className="replay-head">
        <span><span className="dot" />Session {session.id.slice(0, 8)}</span>
        <span>{TRAP_NAMES[session.trap] ?? session.trap} trap · from {session.from}{session.geo?.country ? `, ${session.geo.country}` : ''}</span>
      </div>
      <ol className="replay-lines">
        {timeline.slice(0, shown).map((e) => (
          <li key={e.id} className={`sev-${e.sev}`}>
            <span className="rt">+{((e.ts - t0) / 1000).toFixed(1)}s</span>
            <span className="rk">{LABEL[e.kind] ?? e.kind}</span>
            <code className="rc">{e.kind === 'connect' ? `${TRAP_NAMES[e.trap] ?? e.trap} port` : describe(e)}</code>
            <span className="rx">{e.ttps.slice(0, 2).map(mitre).join(' · ')}</span>
          </li>
        ))}
        {shown > timeline.length && (
          <li className="replay-end"><span className="rt">end</span><span className="rk">verdict</span><code className="rc">nothing was executed · nothing left the trap · {dur.toFixed(1)}s recorded</code><span className="rx" /></li>
        )}
        {shown <= timeline.length && <li className="cursor" aria-hidden="true"><span className="rt" /><span className="blink">▍</span></li>}
      </ol>
    </div>
  );
}
