import AttackReplay from '@/components/AttackReplay';
import CopyCA from '@/components/CopyCA';
import LiveStatus from '@/components/LiveStatus';
import Footer from '@/components/Footer';
import LiveFeed from '@/components/LiveFeed';
import Nav from '@/components/Nav';
import Globe3D from '@/components/Globe3D';
import Rings from '@/components/Rings';
import TrapViews from '@/components/TrapViews';
import Tunnel from '@/components/Tunnel';
import WordReveal from '@/components/WordReveal';
import { getCorroboration, getEvents, getReports, getSession, getSessions, getStats } from '@/lib/api';
import { mitre } from '@/lib/mitre';
import { CHAIN, addressUrl } from '@/lib/chain';
import { tokenCa } from '@/lib/token';

export const dynamic = 'force-dynamic';
const n = (v: number | undefined) => (v === undefined ? '—' : v.toLocaleString('en-US'));
const countryName = (cc: string) => { try { return new Intl.DisplayNames(['en'], { type: 'region' }).of(cc) ?? cc; } catch { return cc; } };

function List({ rows, fmt }: { rows?: [string, number][]; fmt?: (k: string) => string }) {
  return rows?.length
    ? <ol className="toplist">{rows.slice(0, 6).map(([k, v]) => <li key={k}><span>{fmt ? fmt(k) : k}</span><b>{n(v)}</b></li>)}</ol>
    : <p className="muted small">Nothing yet.</p>;
}

/** The richest recent high-severity session, for the replay. */
async function pickSession() {
  const list = await getSessions('min=high');
  const best = (list ?? []).filter((s) => s.events >= 3).sort((a, b) => b.events - a.events || b.started - a.started)[0];
  return best ? getSession(best.id) : null;
}

export default async function Home() {
  const CA = await tokenCa();
  const VIEW_TRAPS = ['ssh', 'telnet', 'redis', 'rpc', 'docker', 'web'];
  const [stats, events, reports, replay, corro, perTrap] = await Promise.all([getStats(), getEvents('limit=200&min=info'), getReports(), pickSession(), getCorroboration(),
    // each trap's own latest records for the "both sides of the glass" panel
    Promise.all(VIEW_TRAPS.map((t) => getEvents(`trap=${t}&skip=connect&limit=7`)))]);
  const trapEvents = perTrap.flatMap((x) => x ?? []);
  const notable = (events ?? []).filter((e) => e.sev !== 'info');
  const report = reports?.[0];
  return (
    <>
      <Nav />
      <main>
        <section className="hero">
          <Globe3D initial={events ?? []} />
          <div className="hero-copy">
            <h1>The internet is full of thieves.<br /><span className="soft">We built them a home.</span></h1>
            <p>All day and all night, someone is trying to break in. Everyone who tries ends up here, talking to a ghost, while we write down every move.</p>
            <div className="ctas"><a className="btn white" href="/feed">Watch it live</a><a className="btn ghost" href="/traps">See the traps</a></div>
            <div className="liveline"><span className="dot" />{stats ? <>{n(stats.last_24h.sessions)} attacks from {n(stats.last_24h.attackers)} sources in the last 24 hours</> : 'Listening for the first attack'}</div>
          </div>
        </section>

        <section className="statement wrap">
          <WordReveal accent={['decoy', 'everything']} text="Day and night, something on the internet is knocking. It wants your passwords, your wallets, your servers. What it finds is a decoy that remembers everything and runs nothing." />
        </section>

        {replay && (
          <section className="wrap anatomy">
            <div className="sec-head">
              <span className="kicker">Anatomy of an attack</span>
              <h2>They thought they owned the server. <span className="soft">They were performing for an audience.</span></h2>
              <p>A real session, pulled straight from the log. The attacker thought they were in. The whole time, they were talking to us.</p>
            </div>
            <AttackReplay session={replay} timeline={replay.timeline.slice(0, 14)} />
          </section>
        )}

        <section className="wrap twosides">
          <div className="sec-head">
            <span className="kicker">The traps</span>
            <h2>Every keystroke. Every lie. <span className="soft">Every mistake. Recorded.</span></h2>
            <p>Each trap plays its part down to the last banner. Pick one and look at both sides of the glass.</p>
          </div>
          <TrapViews events={trapEvents} />
        </section>

        <section className="wrap last24">
          <div className="sec-head">
            <span className="kicker">The last 24 hours</span>
            <h2>This is what the internet does <span className="soft">when it thinks nobody is watching.</span></h2>
            <LiveStatus initial={stats?.live} />
          </div>
          <dl className="bignums">
            <div><dt>Attacks</dt><dd>{n(stats?.last_24h.sessions)}</dd></div>
            <div><dt>Sources</dt><dd>{n(stats?.last_24h.attackers)}</dd></div>
            <div><dt>High severity</dt><dd className="acc">{n(stats?.last_24h.high)}</dd></div>
            <div><dt>Stolen keys reused</dt><dd>{n(stats?.canaries.reused)}</dd></div>
          </dl>
          <div className="tops">
            <div><h3>Most tried passwords</h3><List rows={stats?.top_passwords_24h} /></div>
            <div><h3>Where they came from</h3><List rows={stats?.top_countries_24h} fmt={countryName} /></div>
            <div><h3>What they tried to do</h3><List rows={stats?.top_ttps_24h} fmt={mitre} /></div>
          </div>
          {corro && corro.attackers > 0 && (
            <div className="corro">
              <div className="corro-head">
                <span className="kicker">Not just our word</span>
                <p className="corro-big"><b className="acc">{corro.pct}%</b> of the {n(corro.attackers)} addresses that hit our traps in the last 24 hours are also on blocklists run by other people&apos;s sensors.</p>
                <p className="fine">{n(corro.listed_by_at_least_one)} addresses matched at least one list. The lists are public and independent of us; we never publish the addresses, only the counts. <a href="/api/corroboration">/api/corroboration</a></p>
              </div>
              <ul className="corro-lists">
                {corro.lists.filter((l) => l.entries > 0).map((l) => (
                  <li key={l.name}><a href={l.source} target="_blank" rel="noreferrer">{l.name} ↗</a><span>{l.about}</span><b>{n(l.matched)}</b></li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <section className="live-sec wrap">
          <div>
            <h2 className="sec-title"><span className="dot" />Happening now. No delay, no edits.</h2>
            <LiveFeed initial={notable.slice(0, 6)} max={6} minSev="low" />
            <a className="more" href="/feed">Open the live feed <span className="arr">→</span></a>
          </div>
          <div className="read">
            <h2 className="sec-title">The analyst&apos;s read.</h2>
            {report ? (
              <>
                <p className="read-h">{report.headline}</p>
                <p className="muted">{report.findings[0]}</p>
                <a className="more" href="/reports">All reports <span className="arr">→</span></a>
              </>
            ) : <p className="muted">The first report is written after the first hour of traffic.</p>}
          </div>
        </section>

        <section className="canary">
          <Rings />
          <div className="canary-copy">
            <h2>Take the bait,<br /><span className="soft">and the bait follows you home.</span></h2>
            <p>Everyone who grabs the bait leaves with a set of keys made just for them. Try one anywhere on the network and it points straight back at you.</p>
            <div className="canary-nums"><div><b>{n(stats?.canaries.issued)}</b><span>keys handed out</span></div><div><b className="acc">{n(stats?.canaries.reused)}</b><span>caught being reused</span></div></div>
            <a className="more" href="/caught">See every stolen key that came back <span className="arr">→</span></a>
            <p className="fine">A key is only counted when an intruder actually takes a bait file (a leaked <code>.env</code>, cloud credentials, a container&apos;s environment). Reuse is rarer still. Both counters come straight from the sensor and start at zero.</p>
          </div>
        </section>

        <section className="token">
          <Tunnel />
          <div className="token-copy">
            <h2>Every new trap is<br /><span className="soft">one less place to hide.</span></h2>
            <p>$SNARE builds the next one: new sensors in new networks, and the analyst that reads them.</p>
            {/* the contract address is set from /admin (state file), so a launch needs no rebuild */}
            <div className="ca">{CA ? <><span>Contract · {CHAIN.name}</span><code>{CA}</code><CopyCA ca={CA} /><a className="btn ghost sm" href={addressUrl(CA)} target="_blank" rel="noreferrer">Explorer ↗</a></> : <><span>Contract</span><code>not launched yet</code></>}</div>
            <p className="fine">A utility token for running the network. Not an investment; no promise of profit.</p>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
