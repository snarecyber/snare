'use client';
import { useEffect, useRef, useState } from 'react';
import type { TrapEvent } from '@/lib/api';
import { TRAP_NAMES, describe } from '@/lib/describe';
import { useTrapStream } from '@/lib/stream';
import { GROUPS, TRAPS } from '@/lib/traps';

type Node = { key: string; name: string; x: number; y: number; flash: number; last: number };

/**
 * The console radar: a sweep turning over every trap on the sensor, one quadrant per kind of trap.
 * A real probe flashes its trap, draws the way in, and fills the side panel. Nothing here is generated.
 */
export default function Radar({ last }: { last: Record<string, number> }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const nodes = useRef<Node[]>([]);
  const shots = useRef<{ key: string; t: number; hot: boolean; a: number }[]>([]);
  const [contact, setContact] = useState<TrapEvent | null>(null);
  const [count, setCount] = useState(0);

  useTrapStream((e) => {
    const n = nodes.current.find((x) => x.key === e.trap); if (!n) return;
    n.flash = 1; n.last = Date.now();
    shots.current.push({ key: e.trap, t: performance.now(), hot: e.sev === 'high', a: Math.random() * Math.PI * 2 });
    if (shots.current.length > 40) shots.current.shift();
    // keep a serious probe on screen for a few seconds instead of letting a trailing QUIT replace it
    const RANK = ['info', 'low', 'medium', 'high'];
    if (e.kind !== 'connect') setContact((c) => (!c || RANK.indexOf(e.sev) >= RANK.indexOf(c.sev) || Date.now() - c.ts > 5000 ? e : c));
    setCount((c) => c + 1);
  });

  useEffect(() => {
    const cv = canvas.current!, ctx = cv.getContext('2d')!;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0, w = 0, h = 0, dpr = 1;
    const place = () => {
      // quadrants by group; within a quadrant, spread over angle and two radii
      nodes.current = TRAPS.map((t) => {
        const g = GROUPS.indexOf(t.group), members = TRAPS.filter((x) => x.group === t.group), i = members.indexOf(t);
        const a0 = -Math.PI / 2 + g * (Math.PI / 2) + 0.22, span = Math.PI / 2 - 0.44;
        const a = a0 + (members.length === 1 ? span / 2 : (span * i) / (members.length - 1));
        const r = i % 2 ? 0.52 : 0.78;
        const prev = nodes.current.find((n) => n.key === t.key);
        return { key: t.key, name: t.name, x: Math.cos(a) * r, y: Math.sin(a) * r, flash: prev?.flash ?? 0, last: prev?.last ?? last[t.key] ?? 0 };
      });
    };
    const size = () => { dpr = Math.min(2, window.devicePixelRatio || 1); w = cv.clientWidth; h = cv.clientHeight; cv.width = w * dpr; cv.height = h * dpr; };
    size(); place(); window.addEventListener('resize', size);
    const frame = (ms: number) => {
      const R = Math.min(w, h) * 0.46, cx = w / 2, cy = h / 2, sweep = still ? -Math.PI / 2 : (ms / 1000) * 0.9;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
      // rings, axes, quadrant labels
      ctx.strokeStyle = 'rgba(255,255,255,.08)'; ctx.lineWidth = 1;
      for (const k of [0.25, 0.52, 0.78, 1]) { ctx.beginPath(); ctx.arc(cx, cy, R * k, 0, Math.PI * 2); ctx.stroke(); }
      ctx.beginPath(); ctx.moveTo(cx - R, cy); ctx.lineTo(cx + R, cy); ctx.moveTo(cx, cy - R); ctx.lineTo(cx, cy + R); ctx.stroke();
      ctx.font = '500 11px ui-monospace, monospace'; ctx.fillStyle = 'rgba(255,255,255,.32)';
      GROUPS.forEach((g, i) => { const a = -Math.PI / 4 + i * (Math.PI / 2); ctx.textAlign = 'center'; ctx.fillText(g.toUpperCase(), cx + Math.cos(a) * R * 1.0, cy + Math.sin(a) * R * 1.0 + (Math.sin(a) > 0 ? 18 : -10)); });
      // the sweep: a fading wedge behind a bright edge
      for (let k = 0; k < 40; k++) {
        const a = sweep - k * 0.018;
        ctx.strokeStyle = `rgba(255,106,43,${0.18 * (1 - k / 40)})`; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(255,140,90,.85)'; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(sweep) * R, cy + Math.sin(sweep) * R); ctx.stroke();
      // incoming probes: a line from the rim to the trap
      const now = performance.now();
      for (const s of shots.current) {
        const n = nodes.current.find((x) => x.key === s.key); if (!n) continue;
        const k = Math.min(1, (now - s.t) / 700), age = (now - s.t) / 1000; if (age > 6) continue;
        const sx = cx + Math.cos(s.a) * R, sy = cy + Math.sin(s.a) * R, tx = cx + n.x * R, ty = cy + n.y * R;
        ctx.strokeStyle = s.hot ? `rgba(255,68,51,${1 - age / 6})` : `rgba(255,140,90,${0.8 * (1 - age / 6)})`; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + (tx - sx) * k, sy + (ty - sy) * k); ctx.stroke(); ctx.lineWidth = 1;
      }
      // traps
      const wall = Date.now();
      ctx.textAlign = 'left'; ctx.font = '500 12px ui-sans-serif, system-ui';
      for (const n of nodes.current) {
        const x = cx + n.x * R, y = cy + n.y * R;
        // the sweep re-lights anything hit in the last ten minutes
        const recent = n.last && wall - n.last < 600_000;
        const da = Math.atan2(n.y, n.x) - sweep, near = Math.abs(Math.atan2(Math.sin(da), Math.cos(da))) < 0.25;
        n.flash *= 0.965;
        const glow = Math.max(n.flash, recent && near ? 0.6 : 0);
        ctx.fillStyle = glow > 0.05 ? `rgba(255,${120 - glow * 60},${60 - glow * 30},${0.4 + glow * 0.6})` : recent ? 'rgba(255,140,90,.55)' : 'rgba(255,255,255,.35)';
        ctx.beginPath(); ctx.arc(x, y, 4 + glow * 4, 0, Math.PI * 2); ctx.fill();
        if (glow > 0.05) { ctx.strokeStyle = `rgba(255,106,43,${glow})`; ctx.beginPath(); ctx.arc(x, y, 8 + (1 - glow) * 22, 0, Math.PI * 2); ctx.stroke(); }
        ctx.fillStyle = glow > 0.3 ? '#fff' : 'rgba(241,241,243,.6)'; ctx.fillText(n.name, x + 10, y + 4);
      }
      ctx.fillStyle = '#ff6a2b'; ctx.beginPath(); ctx.arc(cx, cy, 3, 0, Math.PI * 2); ctx.fill();
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', size); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const row = (k: string, v: string) => <div className="cx-row"><span>{k}</span><b>{v}</b></div>;
  return (
    <div className="radar-wrap">
      <canvas ref={canvas} className="radar" role="img" aria-label="Radar: every trap on the sensor; a trap flashes when it is probed" />
      <aside className="contact" aria-live="polite">
        <div className="cx-title"><span className="dot" />Last contact {count > 0 ? <em>· {count} on this page</em> : null}</div>
        {contact ? (
          <>
            {row('trap', TRAP_NAMES[contact.trap] ?? contact.trap)}
            {row('from', contact.from)}
            {row('origin', contact.geo ? [contact.geo.city, contact.geo.cc].filter(Boolean).join(', ') : 'unknown')}
            {row('tried', describe(contact).slice(0, 60) || contact.kind)}
            {row('severity', contact.sev)}
            {row('executed', 'nothing')}
          </>
        ) : <p className="cx-wait">Listening. The next real probe lands here the moment it arrives.</p>}
      </aside>
    </div>
  );
}
