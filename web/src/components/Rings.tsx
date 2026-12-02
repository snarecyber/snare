'use client';
import { useEffect, useRef } from 'react';

/** Concentric rings that tighten around a core as the section scrolls past: the snare closing. */
export default function Rings() {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const b = box.current!; const rings = [...b.querySelectorAll<SVGCircleElement>('circle.r')];
    let raf = 0;
    const tick = () => {
      raf = 0;
      const r = b.getBoundingClientRect(), vh = window.innerHeight;
      const p = Math.min(1, Math.max(0, (vh - r.top) / (r.height + vh)));
      rings.forEach((c, i) => { const base = 60 + i * 34; c.setAttribute('r', String(base * (1.25 - p * 0.75))); c.style.opacity = String(0.25 + p * 0.6 - i * 0.04); });
    };
    const on = () => { if (!raf) raf = requestAnimationFrame(tick); };
    tick(); window.addEventListener('scroll', on, { passive: true });
    return () => { window.removeEventListener('scroll', on); cancelAnimationFrame(raf); };
  }, []);
  return (
    <div ref={box} className="rings" aria-hidden="true">
      <svg viewBox="-300 -300 600 600">
        <line x1="-300" y1="0" x2="300" y2="0" className="axis" /><line x1="0" y1="-300" x2="0" y2="300" className="axis" />
        {Array.from({ length: 7 }, (_, i) => <circle key={i} className="r" cx="0" cy="0" r={60 + i * 34} />)}
        <circle cx="0" cy="0" r="5" className="core" />
      </svg>
    </div>
  );
}
