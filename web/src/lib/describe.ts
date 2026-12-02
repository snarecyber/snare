import type { TrapEvent } from './api';

/** One readable line for an event, built from its recorded fields (already masked and defanged by the API). */
export function describe(e: TrapEvent): string {
  const d = e.data as Record<string, string | undefined>;
  switch (e.kind) {
    case 'auth': return d.method ? `${d.method} with password "${d.pass}"` : `login ${d.user ? `${d.user} / ` : ''}${d.pass ?? ''}`;
    case 'command': return d.cmd ?? '';
    case 'request': return d.cmd ? `${d.method} ${d.path} → ${d.cmd}` : `${d.method} ${d.path}`;
    case 'probe': return d.cmd ? `shell: ${d.cmd}` : d.user ? `login as ${d.user}` : (d.preview ?? '').replace(/·+/g, ' ').trim().slice(0, 120) || `port ${d.port}`;
    case 'rpc': return `${d.method}${d.params && d.params !== '[]' ? ` ${d.params}` : ''}`;
    case 'login': return `got a shell as ${d.user}`;
    case 'pubkey': return `offered key ${d.fp}`;
    case 'connect': return 'connected';
    case 'forward-attempt': return `tried to tunnel (${d.name})`;
    default: return e.kind;
  }
}

export const TRAP_NAMES: Record<string, string> = {
  ssh: 'SSH', telnet: 'Telnet', redis: 'Redis', web: 'Web', rpc: 'RPC', docker: 'Docker', ftp: 'FTP', smb: 'SMB', mssql: 'MSSQL', mqtt: 'MQTT',
  'docker-tls': 'Docker', rdp: 'RDP', adb: 'ADB', 'kube-api': 'Kubernetes', tr069: 'Router', kubelet: 'Kubelet', memcached: 'Memcached', mongodb: 'MongoDB', 'huawei-hg': 'Router', mysql: 'MySQL', postgres: 'PostgreSQL', elasticsearch: 'Elasticsearch',
};

export function ago(ts: number, now = Date.now()) {
  const s = Math.max(0, Math.round((now - ts) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  return `${Math.round(s / 86400)}d ago`;
}
