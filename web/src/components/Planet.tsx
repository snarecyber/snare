'use client';
import { useEffect, useRef } from 'react';
import dots from '@/data/landdots.json';
import type { TrapEvent } from '@/lib/api';
import { useTrapStream } from '@/lib/stream';

type Hit = { lat: number; lon: number; t: number; hot: boolean };
const D = Math.PI / 180;

/** A dark planet with a lit rim in a field of stars, its land drawn in dots. Real attacks flare where they came from. */
export default function Planet({ initial }: { initial: TrapEvent[] }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const hits = useRef<Hit[]>([]);
  const add = (e: TrapEvent, t: number) => {
    if (!e.geo) return;
    hits.current.push({ lat: e.geo.lat, lon: e.geo.lon, t, hot: e.sev === 'high' });
    if (hits.current.length > 300) hits.current.shift();
  };
  useEffect(() => {
    const now = performance.now();
    const list = initial.slice().reverse(), step = 25_000 / Math.max(1, list.length);
    list.forEach((e, i) => add(e, now - 30_000 + i * step)); // all in the past, oldest first
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useTrapStream((e) => add(e, performance.now()));

  useEffect(() => {
    const cv = canvas.current!, ctx = cv.getContext('2d')!;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0, w = 0, h = 0, dpr = 1;
    let stars: [number, number, number, number][] = [];
    const size = () => {
      dpr = Math.min(2, window.devicePixelRatio || 1); w = cv.clientWidth; h = cv.clientHeight; cv.width = w * dpr; cv.height = h * dpr;
      let s = 11; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
      stars = Array.from({ length: Math.round((w * h) / 5200) }, () => [r() * w, r() * h, r() < 0.08 ? 1.4 : 0.8, 0.25 + r() * 0.6]);
    };
    size(); window.addEventListener('resize', size);
    const tilt = -16 * D, ct = Math.cos(tilt), st = Math.sin(tilt);
    const frame = (now: number) => {
      const narrow = w < 900;
      const R = narrow ? w * 0.78 : Math.min(w, h * 1.6) * 0.5;
      const cx = narrow ? w * 0.5 : w * 0.82, cy = narrow ? h * 0.98 : h * 0.6;
      const rot = still ? -0.9 : now * 0.00004 - 0.9;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
      for (const [x, y, r, a] of stars) {
        const tw = still ? 1 : 0.75 + 0.25 * Math.sin(now * 0.0012 + x);
        ctx.fillStyle = `rgba(255,255,255,${a * tw})`; ctx.fillRect(x, y, r, r);
      }
      // atmosphere glow outside the rim
      const halo = ctx.createRadialGradient(cx, cy, R * 0.96, cx, cy, R * 1.22);
      halo.addColorStop(0, 'rgba(190,200,230,0.20)'); halo.addColorStop(0.35, 'rgba(160,170,210,0.06)'); halo.addColorStop(1, 'rgba(160,170,210,0)');
      ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(cx, cy, R * 1.22, 0, Math.PI * 2); ctx.fill();
      // the body: dark, lit from the upper left
      const body = ctx.createRadialGradient(cx - R * 0.55, cy - R * 0.6, R * 0.1, cx, cy, R);
      body.addColorStop(0, '#2a2d36'); body.addColorStop(0.45, '#0f1015'); body.addColorStop(1, '#050506');
      ctx.fillStyle = body; ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill();
      // bright rim on the lit side
      const rim = ctx.createLinearGradient(cx - R, cy - R, cx + R * 0.3, cy + R * 0.3);
      rim.addColorStop(0, 'rgba(235,240,255,0.95)'); rim.addColorStop(0.5, 'rgba(200,210,240,0.25)'); rim.addColorStop(1, 'rgba(200,210,240,0)');
      ctx.strokeStyle = rim; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke();
      // land, in dots, turning with the planet
      for (const [lat, lon] of dots as [number, number][]) {
        const la = lat * D, lo = lon * D + rot;
        const x = Math.cos(la) * Math.sin(lo), y = Math.sin(la), z = Math.cos(la) * Math.cos(lo);
        const y2 = y * ct - z * st, z2 = y * st + z * ct;
        if (z2 <= 0) continue;
        ctx.fillStyle = `rgba(236,238,245,${0.1 + z2 * 0.62})`;
        const d = narrow ? 1.6 : 2;
        ctx.fillRect(cx + x * R - d / 2, cy - y2 * R - d / 2, d, d);
      }
      // a faint orbit
      ctx.strokeStyle = 'rgba(255,255,255,0.08)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.ellipse(cx, cy, R * 1.45, R * 0.42, -0.35, 0, Math.PI * 2); ctx.stroke();
      // attacks on the near face
      for (const p of hits.current) {
        const la = p.lat * D, lo = p.lon * D + rot;
        const x = Math.cos(la) * Math.sin(lo), y = Math.sin(la), z = Math.cos(la) * Math.cos(lo);
        const y2 = y * ct - z * st, z2 = y * st + z * ct;
        if (z2 <= 0.08) continue;
        const sx = cx + x * R, sy = cy - y2 * R, age = Math.max(0, (now - p.t) / 1000);
        const a = Math.max(0.18, 1 - age / 80) * z2;
        const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, 9);
        g.addColorStop(0, `rgba(255,${p.hot ? 80 : 120},40,${a})`); g.addColorStop(1, 'rgba(255,90,31,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(sx, sy, 9, 0, Math.PI * 2); ctx.fill();
        if (age < 3) { const k = age / 3; ctx.strokeStyle = `rgba(255,120,60,${(1 - k) * z2})`; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(sx, sy, 6 + k * 30, 0, Math.PI * 2); ctx.stroke(); }
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', size); };
  }, []);
  return <canvas ref={canvas} className="planet" role="img" aria-label="A planet where recent attacks flare at the place they came from" />;
}
