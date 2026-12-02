'use client';
import { useEffect, useRef } from 'react';
import type { TrapEvent } from './api';

// One EventSource for the whole page, shared by every component that wants live events.
type Fn = (e: TrapEvent) => void;
const subs = new Set<Fn>();
let es: EventSource | null = null;

function ensure() {
  if (es || typeof window === 'undefined') return;
  es = new EventSource('/api/stream');
  es.onmessage = (m) => { try { const e = JSON.parse(m.data) as TrapEvent; subs.forEach((f) => f(e)); } catch { /* skip */ } };
}

export function useTrapStream(fn: Fn) {
  const ref = useRef(fn);
  useEffect(() => { ref.current = fn; });
  useEffect(() => {
    const f: Fn = (e) => ref.current(e);
    subs.add(f); ensure();
    return () => { subs.delete(f); if (!subs.size && es) { es.close(); es = null; } };
  }, []);
}
