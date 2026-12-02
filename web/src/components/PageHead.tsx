import type { ReactNode } from 'react';

export default function PageHead({ pill, title, children }: { pill: ReactNode; title: string; children: ReactNode }) {
  return (
    <section className="page-head">
      <div className="wrap"><div className="kicker">{pill}</div><h1>{title}</h1><p>{children}</p></div>
    </section>
  );
}
