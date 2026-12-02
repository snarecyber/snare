import type { Metadata } from 'next';
import AdminPanel from '@/components/AdminPanel';
import Nav from '@/components/Nav';

export const metadata: Metadata = { title: 'Admin', robots: { index: false, follow: false } };

export default function Page() {
  return (<><Nav /><main className="wrap page-body adm"><AdminPanel /></main></>);
}
