import type { Metadata } from 'next';
import Footer from '@/components/Footer';
import Nav from '@/components/Nav';
import PageHead from '@/components/PageHead';
import ShowMore from '@/components/ShowMore';
import { getReports } from '@/lib/api';

export const metadata: Metadata = { title: 'Reports', description: 'What the Snare AI analyst made of the traffic, hour by hour.' };
export const dynamic = 'force-dynamic';
const when = (ts: number) => new Date(ts).toISOString().replace('T', ' ').slice(0, 16) + ' UTC';

export default async function Page() {
  const reports = await getReports();
  return (
    <>
      <Nav current="reports" />
      <PageHead pill="AI analyst" title="The night shift's notes.">
        Code counts the events; a small model writes them up. Attacker text is evidence, never instructions, and every link stays defanged.
      </PageHead>
      <main className="wrap page-body">
        {reports?.length ? (
          <ShowMore className="reports" initial={5} step={5} noun="reports">
            {reports.map((r) => (
              <article key={r.id} className="rcard">
                <time>{when(r.win_from)} → {when(r.win_to)}{r.model ? '' : ' · plain report'}</time>
                <h3>{r.headline}</h3>
                <ul>{r.findings.map((f) => <li key={f}>{f}</li>)}</ul>
                {r.post && <div className="post"><b>Post draft</b>{r.post}</div>}
              </article>
            ))}
          </ShowMore>
        ) : <div className="rcard empty-light">No reports yet. The first one is written after the first hour of traffic.</div>}
      </main>
      <Footer />
    </>
  );
}
