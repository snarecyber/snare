/** Top bar: mark, three routes, one white call to action. */
export default function Nav({ current }: { current?: 'feed' | 'reports' | 'traps' | 'console' | 'caught' }) {
  const L = (href: string, key: typeof current, label: string) => <a href={href} aria-current={current === key ? 'page' : undefined}>{label}</a>;
  return (
    <header className="nav">
      <a className="brand" href="/"><img src="/mark.png" alt="" width={28} height={28} /><span>Snare</span></a>
      <nav aria-label="Main" className="links">{L('/console', 'console', 'Console')}{L('/feed', 'feed', 'Live feed')}{L('/reports', 'reports', 'Reports')}{L('/traps', 'traps', 'Traps')}{L('/caught', 'caught', 'Caught')}</nav>
      <div className="nav-cta">
        <a className="btn ghost sm gh" href="https://github.com/snarecyber/snare" target="_blank" rel="noreferrer" aria-label="Snare on GitHub">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M12 .5C5.65.5.5 5.65.5 12a11.5 11.5 0 0 0 7.86 10.92c.58.1.79-.25.79-.56v-2c-3.2.7-3.87-1.37-3.87-1.37-.53-1.33-1.28-1.69-1.28-1.69-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.2 1.77 1.2 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.29 1.19-3.1-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.78 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.84 1.19 3.1 0 4.42-2.7 5.39-5.26 5.68.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" /></svg>
          <span>GitHub</span>
        </a>
        <a className="btn ghost sm gh" href="https://x.com/snarecyber" target="_blank" rel="noreferrer" aria-label="Snare on X">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" /></svg>
        </a>
        <a className="btn ghost sm" href="/api/stats">API</a><a className="btn white sm" href="/feed">Watch live</a>
      </div>
    </header>
  );
}
