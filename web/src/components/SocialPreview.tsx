'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';

type Repo = { full_name: string; description: string | null; stargazers_count: number; forks_count: number; language: string | null; pushed_at: string; open_issues_count: number };
let repoCache: Repo | null = null;

const ago = (iso: string) => { const s = Math.round((Date.now() - Date.parse(iso)) / 1000); return s < 3600 ? `${Math.max(1, Math.round(s / 60))}m ago` : s < 86400 ? `${Math.round(s / 3600)}h ago` : `${Math.round(s / 86400)}d ago`; };

/** A nav button that shows a small preview card on hover or keyboard focus. */
function Hover({ href, label, button, children, onOpen }: { href: string; label: string; button: ReactNode; children: ReactNode; onOpen?: () => void }) {
  const [open, setOpen] = useState(false);
  const t = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = () => { if (t.current) clearTimeout(t.current); t.current = setTimeout(() => { setOpen(true); onOpen?.(); }, 120); };
  const hide = () => { if (t.current) clearTimeout(t.current); t.current = setTimeout(() => setOpen(false), 160); };
  return (
    <span className="sp" onMouseEnter={show} onMouseLeave={hide} onFocus={show} onBlur={hide}>
      <a className="btn ghost sm gh" href={href} target="_blank" rel="noreferrer" aria-label={label}>{button}</a>
      <a className={`sp-card ${open ? 'on' : ''}`} href={href} target="_blank" rel="noreferrer" tabIndex={-1} aria-hidden onMouseEnter={show} onMouseLeave={hide}>{children}</a>
    </span>
  );
}

const GH = <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M12 .5C5.65.5.5 5.65.5 12a11.5 11.5 0 0 0 7.86 10.92c.58.1.79-.25.79-.56v-2c-3.2.7-3.87-1.37-3.87-1.37-.53-1.33-1.28-1.69-1.28-1.69-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.2 1.77 1.2 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.29 1.19-3.1-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.78 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.84 1.19 3.1 0 4.42-2.7 5.39-5.26 5.68.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" /></svg>;
const XI = <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" /></svg>;

export default function SocialPreview() {
  const [repo, setRepo] = useState<Repo | null>(repoCache);
  const [failed, setFailed] = useState(false);
  // live repo facts straight from GitHub's public API, fetched on first hover only
  const loadRepo = () => {
    if (repoCache || failed) return;
    fetch('https://api.github.com/repos/snarecyber/snare', { headers: { accept: 'application/vnd.github+json' } })
      .then((r) => (r.ok ? r.json() : Promise.reject())).then((j: Repo) => { repoCache = j; setRepo(j); }).catch(() => setFailed(true));
  };
  useEffect(() => { if (repoCache) setRepo(repoCache); }, []);
  return (
    <>
      <Hover href="https://github.com/snarecyber/snare" label="Snare on GitHub" button={<>{GH}<span>GitHub</span></>} onOpen={loadRepo}>
        <span className="sp-top"><img src="/mark.png" alt="" width={36} height={36} /><span><b>snarecyber/snare</b><small>Public repository · MIT</small></span></span>
        <span className="sp-text">{repo?.description ?? 'Decoy servers that look easy to break into. Every attack recorded, explained by AI, and shown live.'}</span>
        <span className="sp-stats">
          {repo ? <><span>★ {repo.stargazers_count}</span><span>⑂ {repo.forks_count}</span>{repo.language && <span><i className="lang" />{repo.language}</span>}<span>updated {ago(repo.pushed_at)}</span></>
            : failed ? <span>Open the code on GitHub</span> : <span className="sp-load">Loading live repo stats…</span>}
        </span>
        <span className="sp-cta">View the code →</span>
      </Hover>
      <Hover href="https://x.com/snarecyber" label="Snare on X" button={XI}>
        <span className="sp-top"><img src="/mark.png" alt="" width={36} height={36} /><span><b>Snare</b><small>@snarecyber</small></span></span>
        <span className="sp-text">Decoy servers that look easy to break into. Every attack recorded, explained by AI, and shown live.</span>
        <span className="sp-stats"><span>Catches, reports and the live feed, as they happen</span></span>
        <span className="sp-cta">Follow on X →</span>
      </Hover>
    </>
  );
}
