'use client';
import { useState } from 'react';

export default function CopyCA({ ca }: { ca: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button className="btn ghost sm" onClick={async () => { try { await navigator.clipboard.writeText(ca); setOk(true); setTimeout(() => setOk(false), 1800); } catch { /* blocked */ } }}>
      {ok ? 'Copied ✓' : 'Copy'}
    </button>
  );
}
