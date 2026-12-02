import type { Metadata } from 'next';
import Footer from '@/components/Footer';
import Nav from '@/components/Nav';
import PageHead from '@/components/PageHead';
import ShowMore from '@/components/ShowMore';
import { getCanaries } from '@/lib/api';

export const metadata: Metadata = { title: 'Caught', description: 'Every stolen Snare bait key that came back, with both sessions linked as evidence.' };
export const dynamic = 'force-dynamic';

const n = (v: number | undefined) => (v === undefined ? '—' : v.toLocaleString('en-US'));
const when = (ts: number) => new Date(ts).toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
const gap = (s: number) => (s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m ${s % 60}s` : s < 86400 ? `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m` : `${Math.floor(s / 86400)}d`);
const KIND: Record<string, string> = {
  'db-password': 'database password', 'redis-password': 'Redis password', 'ssh-password': 'SSH password', 'ftp-password': 'FTP password',
  'aws-key': 'AWS access key', 'aws-secret': 'AWS secret', 'git-token': 'Git token', 'evm-private-key': 'wallet key', 'panel-password': 'panel password',
};
const TRAP: Record<string, string> = { postgres: 'fake PostgreSQL', mysql: 'fake MySQL', redis: 'fake Redis', ssh: 'fake SSH', ftp: 'fake FTP', web: 'fake login page', telnet: 'fake Telnet', rpc: 'fake wallet node' };

export default async function Page() {
  const c = await getCanaries();
  const cases = c?.cases ?? [];
  const others = cases.filter((x) => x.other_address).length;
  return (
    <>
      <Nav current="caught" />
      <PageHead pill="Canary keys" title="Stolen, then tried.">
        Every bait file holds secrets made for the one visitor who took it. When one of those exact secrets comes back to a trap, it lands here, with both ends linked.
      </PageHead>
      <main className="wrap page-body">
        <div className="caught-nums">
          <div><b>{n(c?.issued)}</b><span>keys handed out</span></div>
          <div><b className="acc">{n(c?.keys_reused)}</b><span>keys tried again</span></div>
          <div><b>{n(others)}</b><span>tried from a different address</span></div>
        </div>
        <p className="caught-how">
          A key is shown by its fingerprint (the first 12 hex of SHA-256 of the secret), never the secret itself, so nobody can fake a catch.
          Open both sessions in the raw API: <code>/api/sessions/&#123;id&#125;</code>. The full list is at <a href="/api/canaries">/api/canaries</a>.
        </p>
        {cases.length ? (
          <ShowMore as="ol" className="caught-list" initial={10} step={10} noun="catches">
            {cases.map((x) => (
              <li key={x.key} className="ccase">
                <div className="ccase-head"><time>{when(x.used.first)}</time><code>key {x.key}</code></div>
                <p className="ccase-line">
                  <b>{x.issued.from}</b>{x.issued.geo ? ` (${x.issued.geo})` : ''} took a {KIND[x.kind] ?? x.kind}
                  {x.issued.bait ? <> from <code>{x.issued.bait}</code></> : null}.{' '}
                  <span className="acc">{gap(x.gap_s)} later</span>{' '}
                  {x.other_address ? <>a different address, <b>{x.used.from.join(', ')}</b>{x.used.geo.length ? ` (${x.used.geo.join(', ')})` : ''},</> : <>the same address</>}{' '}
                  tried it on our {x.used.traps.map((t) => TRAP[t] ?? t).join(' and ')}{x.used.attempts > 1 ? `, ${x.used.attempts} times` : ''}.
                </p>
                <p className="ccase-ev">
                  bait taken: <a href={`/api/sessions/${x.issued.session}`}>{x.issued.session}</a>
                  {' · '}key tried: {x.used.sessions.map((s, i) => <span key={s}>{i ? ', ' : ''}<a href={`/api/sessions/${s}`}>{s}</a></span>)}
                </p>
              </li>
            ))}
          </ShowMore>
        ) : <p className="muted">No stolen key has come back yet. This page fills itself the moment one does.</p>}
      </main>
      <Footer />
    </>
  );
}
