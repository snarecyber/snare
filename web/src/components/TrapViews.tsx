'use client';
import { useState } from 'react';
import type { TrapEvent } from '@/lib/api';
import { ago, describe } from '@/lib/describe';

const VIEWS = [
  { key: 'ssh', name: 'SSH', sees: "SSH-2.0-OpenSSH_8.9p1 Ubuntu-3ubuntu0.10\nroot@db-prod-03's password: ••••••\nWelcome to Ubuntu 22.04.4 LTS (GNU/Linux 5.15.0-105-generic x86_64)\nLast login: from 10.0.3.14\nroot@db-prod-03:~# ▍" },
  { key: 'telnet', name: 'Telnet', sees: 'Ubuntu 22.04.4 LTS\ndb-prod-03 login: admin\nPassword:\nroot@db-prod-03:~# /bin/busybox ECCHI\nECCHI: applet not found\nroot@db-prod-03:~# ▍' },
  { key: 'redis', name: 'Redis', sees: '127.0.0.1:6379> INFO\n# Server\nredis_version:7.0.15\nrole:master\ndb0:keys=1842\n127.0.0.1:6379> CONFIG SET dir /root/.ssh\nOK\n127.0.0.1:6379> ▍' },
  { key: 'rpc', name: 'Ethereum RPC', sees: '> eth_accounts\n["0x9b1f…b052", "0x3e7a…c39f"]\n> eth_getBalance("0x9b1f…b052")\n12.438 ETH\n> personal_unlockAccount(…, "••••")\nerror: could not decrypt key with given password' },
  { key: 'docker', name: 'Docker API', sees: '$ curl http://db-prod-03:2375/version\n{"Version":"24.0.7","ApiVersion":"1.43","Os":"linux"}\n$ curl -X POST …/containers/create -d \'{"Image":"alpine",…}\'\n{"Id":"744d5b19…","Warnings":[]}\n(no container was ever created)' },
  { key: 'web', name: 'Web bait', sees: 'GET /.env  →  200 OK\n\nDATABASE_URL=postgres://app:••••••@127.0.0.1/app_prod\nDEPLOY_PASSWORD=••••••••••\nTREASURY_PRIVATE_KEY=0x••••••••••••\n\n(every visitor gets a different set)' },
];

/** Pick a trap: on the left what the attacker is shown, on the right what we actually recorded from it. */
export default function TrapViews({ events }: { events: TrapEvent[] }) {
  const [k, setK] = useState('ssh');
  const v = VIEWS.find((x) => x.key === k)!;
  const rec = events.filter((e) => e.trap === k && e.kind !== 'connect').slice(0, 7);
  return (
    <div className="views">
      <div className="view-tabs" role="tablist" aria-label="Traps">
        {VIEWS.map((x) => <button key={x.key} role="tab" aria-selected={x.key === k} onClick={() => setK(x.key)}>{x.name}</button>)}
      </div>
      <div className="view-pair" role="tabpanel">
        <div className="view">
          <div className="view-label">What they see</div>
          <pre className="screen">{v.sees}</pre>
        </div>
        <div className="view">
          <div className="view-label"><span className="dot" />What we record</div>
          {rec.length ? (
            <ul className="rec">{rec.map((e) => (
              <li key={e.id} className={`sev-${e.sev}`}><code>{describe(e)}</code><span>{e.geo?.cc ? `${e.geo.cc} · ` : ''}{e.from} · <span suppressHydrationWarning>{ago(e.ts)}</span></span></li>
            ))}</ul>
          ) : <p className="rec-empty">No one has tried this trap in the recent window yet.</p>}
        </div>
      </div>
    </div>
  );
}
