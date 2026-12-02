import type { Metadata } from 'next';
import Footer from '@/components/Footer';
import IpCheck from '@/components/IpCheck';
import Nav from '@/components/Nav';
import PageHead from '@/components/PageHead';
import Radar from '@/components/Radar';
import { getStats, getTrapStatus } from '@/lib/api';
import LiveStatus from '@/components/LiveStatus';
import { ago } from '@/lib/describe';
import { GROUPS, TRAPS } from '@/lib/traps';

export const metadata: Metadata = { title: 'Console', description: 'Every trap on the Snare sensor, live: a radar of incoming probes, the state of each trap, and an IP checker.' };
export const dynamic = 'force-dynamic';
const n = (v: number | undefined) => (v === undefined ? '—' : v.toLocaleString('en-US'));

export default async function Page() {
  const [stats, status] = await Promise.all([getStats(), getTrapStatus()]);
  const day: Record<string, number> = {}, last: Record<string, number> = {};
  for (const s of status ?? []) { day[s.trap] = (day[s.trap] ?? 0) + s.day; last[s.trap] = Math.max(last[s.trap] ?? 0, s.last); }
  // rendered per request (force-dynamic), so reading the clock here is fine
  // eslint-disable-next-line react-hooks/purity
  const now = Date.now();
  return (
    <>
      <Nav current="console" />
      <PageHead pill={<><span className="dot" />Console</>} title="Every door, watched.">
        {TRAPS.length} kinds of trap on {new Set(TRAPS.flatMap((t) => t.ports.split(' '))).size} ports. The sweep re-lights anything hit in the last ten minutes; a new probe flashes the moment it lands. Nothing on this page is generated.
      </PageHead>
      <main className="wrap page-body console">
        <LiveStatus initial={stats?.live} />
        <dl className="bignums">
          <div><dt>Probes, all time</dt><dd>{n(stats?.all_time.sessions)}</dd></div>
          <div><dt>Sources, 24h</dt><dd>{n(stats?.last_24h.attackers)}</dd></div>
          <div><dt>High severity, 24h</dt><dd className="acc">{n(stats?.last_24h.high)}</dd></div>
          <div><dt>Attacker commands run</dt><dd>0 <small className="by-design">by design</small></dd></div>
        </dl>

        <Radar last={last} />

        <section className="trap-status">
          <h2 className="sec-title">Trap status</h2>
          {GROUPS.map((g) => (
            <div key={g} className="ts-group">
              <h3>{g}</h3>
              <ul>
                {TRAPS.filter((t) => t.group === g).map((t) => {
                  const hot = last[t.key] && now - last[t.key] < 600_000;
                  return (
                    <li key={t.key} className={hot ? 'hot' : ''}>
                      <span className="ts-dot" aria-hidden="true" />
                      <span className="ts-name">{t.name}</span>
                      <span className="ts-port">:{t.ports.split(' ').join(' :')}</span>
                      <span className="ts-day">{n(day[t.key] ?? 0)} today</span>
                      <span className="ts-last" suppressHydrationWarning>{last[t.key] ? `hit ${ago(last[t.key], now)}` : 'listening'}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </section>

        <section className="ip-sec">
          <div className="sec-head">
            <span className="kicker">IP checker</span>
            <h2>Has this address <span className="soft">been hunting?</span></h2>
            <p>Paste an IP from your own logs. If it has knocked on any of our traps, you will see when, which doors, and what it tried.</p>
          </div>
          <IpCheck />
        </section>
      </main>
      <Footer />
    </>
  );
}
