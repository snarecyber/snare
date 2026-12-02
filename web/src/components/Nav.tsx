import SocialPreview from './SocialPreview';

/** Top bar: mark, three routes, one white call to action. */
export default function Nav({ current }: { current?: 'feed' | 'reports' | 'traps' | 'console' | 'caught' }) {
  const L = (href: string, key: typeof current, label: string) => <a href={href} aria-current={current === key ? 'page' : undefined}>{label}</a>;
  return (
    <header className="nav">
      <a className="brand" href="/"><img src="/mark.png" alt="" width={28} height={28} /><span>Snare</span></a>
      <nav aria-label="Main" className="links">{L('/console', 'console', 'Console')}{L('/feed', 'feed', 'Live feed')}{L('/reports', 'reports', 'Reports')}{L('/traps', 'traps', 'Traps')}{L('/caught', 'caught', 'Caught')}</nav>
      <div className="nav-cta">
        <SocialPreview />
        <a className="btn ghost sm" href="/api/stats">API</a><a className="btn white sm" href="/feed">Watch live</a>
      </div>
    </header>
  );
}
