import type { Metadata } from 'next';
import Footer from '@/components/Footer';
import LiveFeed from '@/components/LiveFeed';
import Nav from '@/components/Nav';
import PageHead from '@/components/PageHead';
import { getEvents } from '@/lib/api';

export const metadata: Metadata = { title: 'Live feed', description: 'Every attempt on the Snare traps, as it happens. Sources masked, links defanged.' };
export const dynamic = 'force-dynamic';
const LEVELS = [['info', 'Everything'], ['low', 'Skip connects'], ['medium', 'Medium and up'], ['high', 'High only']] as const;

export default async function Page({ searchParams }: { searchParams: Promise<{ min?: string }> }) {
  const q = await searchParams;
  const min = (LEVELS.find(([k]) => k === q.min)?.[0] ?? 'low') as 'info' | 'low' | 'medium' | 'high';
  const events = await getEvents(`limit=60&min=${min}`);
  return (
    <>
      <Nav current="feed" />
      <PageHead pill={<><span className="dot" />Live</>} title="Live. Unedited. Right now.">
        New events arrive on their own. Source addresses are masked to the last block and links are defanged, so nothing here can be clicked into harm.
      </PageHead>
      <main className="wrap page-body">
        <div className="filters">{LEVELS.map(([k, label]) => <a key={k} href={`/feed?min=${k}`} aria-current={k === min}>{label}</a>)}</div>
        <LiveFeed key={min} initial={events ?? []} max={60} minSev={min} />
      </main>
      <Footer />
    </>
  );
}
