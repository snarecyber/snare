'use client';
import { useEffect, useRef } from 'react';

/** The trap layers as a silent seamless loop; holds on the still frame for people who prefer less motion. */
export default function TrapsLoop() {
  const v = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = v.current; if (!el) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { el.pause(); el.removeAttribute('autoplay'); }
  }, []);
  return (
    <video ref={v} className="traps-video" autoPlay muted loop playsInline preload="metadata" poster="/hero.webp"
      aria-label="The four decoy layers (Web, RPC, Redis, SSH), data falling on their screens, an intruder's path stopped in the front one">
      <source src="/traps-loop.webm" type="video/webm" />
      <source src="/traps-loop.mp4" type="video/mp4" />
    </video>
  );
}
