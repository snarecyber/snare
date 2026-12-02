'use client';
import { Children, useState, type ReactNode } from 'react';

/** Renders the first `initial` children, then `step` more per click: long lists stay light to load and to scroll. */
export default function ShowMore({ children, initial = 10, step = 10, as = 'div', className, noun = 'more' }:
  { children: ReactNode; initial?: number; step?: number; as?: 'div' | 'ol'; className?: string; noun?: string }) {
  const all = Children.toArray(children);
  const [n, setN] = useState(initial);
  const Tag = as;
  const left = all.length - n;
  return (
    <>
      <Tag className={className}>{all.slice(0, n)}</Tag>
      {left > 0 && (
        <div className="showmore">
          <button className="btn ghost" onClick={() => setN((x) => x + step)}>Show {Math.min(step, left)} {noun} <span className="dim">· {left} left</span></button>
        </div>
      )}
    </>
  );
}
