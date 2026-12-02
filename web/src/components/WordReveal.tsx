'use client';
import { useEffect, useRef } from 'react';

/** A big sentence whose words light up as it scrolls through the screen. */
export default function WordReveal({ text, accent = [] }: { text: string; accent?: string[] }) {
  const el = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    const p = el.current!; const words = [...p.querySelectorAll<HTMLSpanElement>('span')];
    let raf = 0;
    const tick = () => {
      raf = 0;
      const r = p.getBoundingClientRect(), vh = window.innerHeight;
      const prog = Math.min(1, Math.max(0, (vh * 0.85 - r.top) / (r.height + vh * 0.35)));
      const lit = prog * words.length;
      words.forEach((w, i) => { const k = Math.min(1, Math.max(0, lit - i)); w.style.opacity = String(0.12 + 0.88 * k); w.style.filter = `blur(${(1 - k) * 6}px)`; });
    };
    const on = () => { if (!raf) raf = requestAnimationFrame(tick); };
    tick(); window.addEventListener('scroll', on, { passive: true }); window.addEventListener('resize', on);
    return () => { window.removeEventListener('scroll', on); window.removeEventListener('resize', on); cancelAnimationFrame(raf); };
  }, []);
  return <p ref={el} className="reveal-text">{text.split(' ').map((w, i) => <span key={i} className={accent.includes(w.replace(/[.,]/g, '')) ? 'acc' : undefined}>{w} </span>)}</p>;
}
