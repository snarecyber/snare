import { randomBytes } from 'node:crypto';
// The wide net: one listener per commonly-scanned port. It answers with a believable greeting where the protocol
// starts with one (FTP), then records the first bytes the scanner sends and what they reveal. Nothing is run.
import net from 'node:net';
import { classifyShell } from '../lib/classify.mjs';
import { AUTH } from '../lib/classify.mjs';
import { admit, clean, limit, peer, sessionId } from '../lib/guard.mjs';
import { closeSession, openSession, record } from '../lib/store.mjs';
import { authLabels } from '../lib/store.mjs';

function mysqlGreeting() {
  const ver = Buffer.from('8.0.36-0ubuntu0.22.04.1\0'), salt1 = randomBytes(8), salt2 = randomBytes(12);
  const body = Buffer.concat([Buffer.from([10]), ver, Buffer.from([0x2a, 0, 0, 0]), salt1, Buffer.from([0]), Buffer.from([0xff, 0xff]), Buffer.from([0xff]),
    Buffer.from([0x02, 0x00]), Buffer.from([0xff, 0xdf]), Buffer.from([21]), Buffer.alloc(10), salt2, Buffer.from([0]), Buffer.from('caching_sha2_password\0')]);
  return Buffer.concat([Buffer.from([body.length & 0xff, (body.length >> 8) & 0xff, 0, 0]), body]);
}

export const WIDE = {3306:'mysql',5432:'postgres',9200:'elasticsearch',
  21: 'ftp', 445: 'smb', 1433: 'mssql', 1883: 'mqtt', 2376: 'docker-tls', 3389: 'rdp', 5555: 'adb', 6443: 'kube-api', 7547: 'tr069',
  10250: 'kubelet', 11211: 'memcached', 27017: 'mongodb', 37215: 'huawei-hg',
};

const printable = (b) => clean(b.toString('latin1').replace(/[^\x20-\x7e\r\n\t]+/g, '·'), 600);

/** Server name from a TLS ClientHello, if the scanner sent one. */
function sni(b) {
  try {
    if (b[0] !== 0x16 || b[5] !== 0x01) return null;
    let i = 43; i += 1 + b[i]; i += 2 + b.readUInt16BE(i); i += 1 + b[i];
    const end = i + 2 + b.readUInt16BE(i); i += 2;
    while (i + 4 <= end) {
      const type = b.readUInt16BE(i), len = b.readUInt16BE(i + 2); i += 4;
      if (type === 0 && len > 5) { const n = b.readUInt16BE(i + 3); return b.subarray(i + 5, i + 5 + n).toString('latin1').replace(/[^\x20-\x7e]/g, ''); }
      i += len;
    }
  } catch { /* truncated */ }
  return null;
}

function read(name, b) {
  // a TLS handshake is encrypted noise to us: label it as one and never run text rules on it
  if (b[0] === 0x16 && b[1] === 0x03) {
    const host = sni(b);
    return { out: { tls: true, sni: host ?? undefined, preview: host ? `TLS handshake for ${host}` : 'TLS handshake' }, labels: { sev: 1, tags: [`${name}-probe`, 'tls-scan'], ttps: ['T1046'] } };
  }
  const t = printable(b);
  // text rules only make sense on mostly printable payloads
  const textual = b.length > 0 && [...b.subarray(0, 512)].filter((c) => (c >= 0x20 && c < 0x7f) || c === 10 || c === 13 || c === 9).length / Math.min(b.length, 512) > 0.85;
  const out = { preview: t.slice(0, 300) };
  const labels = { sev: 1, tags: [`${name}-probe`], ttps: ['T1046'] };
  const more = (sev, tags, ttps) => { labels.sev = Math.max(labels.sev, sev); labels.tags.push(...tags); labels.ttps.push(...ttps); };
  const m = t.match(/mstshash=([^\r\n·]{1,64})/); if (m) { out.user = m[1]; more(2, ['rdp-login-attempt'], ['T1110']); }
  const sh = t.match(/shell:([^\x00·]{1,400})/); if (sh) { out.cmd = sh[1]; const c = classifyShell(sh[1]); more(Math.max(2, c.sev), ['adb-shell', ...c.tags], c.ttps); }
  if (textual && /DeviceUpgrade|NewStatusURL|\$\([a-z]|`[a-z]/i.test(t)) more(3, ['router-exploit'], ['T1190']);
  if (textual && /(wget|curl|tftp)\s+\S+/i.test(t)) { const c = classifyShell(t); more(3, ['dropper', ...c.tags], ['T1105', ...c.ttps]); }
  if (!textual && labels.tags.length === 1) labels.tags.push('binary-probe');
  if (name === 'memcached' && /^(stats|set|get|flush_all)/m.test(t)) more(1, ['memcached-recon'], ['T1046']);
  if (name === 'mongodb' && /listDatabases|isMaster|hello|buildinfo/i.test(t)) more(1, ['mongo-recon'], ['T1046']);
  labels.tags = [...new Set(labels.tags)]; labels.ttps = [...new Set(labels.ttps)];
  return { out, labels };
}

export function wide(port, name) {
  // ports below 1024 need privileges the container does not have: listen 10000 higher, Docker maps the public port
  const listenOn = port < 1024 ? port + 10000 : port;
  return net.createServer((sock) => {
    const release = admit(sock); if (!release) return;
    const ip = peer(sock), id = sessionId();
    openSession(id, name, port, ip);
    const bytes = limit(sock);
    let got = Buffer.alloc(0), done = false, ftpUser = '';
    const finish = () => {
      if (done) return; done = true;
      if (got.length) { const { out, labels } = read(name, got); record(id, name, ip, 'probe', { port, ...out }, labels); }
      else record(id, name, ip, 'connect', { port }, { sev: 1, tags: [`${name}-probe`], ttps: ['T1046'] });
    };
    let pgUser = '', pgPhase = 0;
    /** Returns true when the bytes were a PostgreSQL message we answered. */
    const pgStep = (b) => {
      if (b.length >= 8 && b.readUInt32BE(0) === 8 && b.readUInt32BE(4) === 80877103) { sock.write('N'); return true; } // SSLRequest: no TLS
      if (pgPhase === 0 && b.length >= 8 && b.readUInt32BE(4) === 196608) {
        const kv = b.subarray(8).toString('latin1').split('\0'); const i = kv.indexOf('user'); pgUser = clean(i >= 0 ? kv[i + 1] ?? '' : '', 100);
        pgPhase = 1; sock.write(Buffer.from([0x52, 0, 0, 0, 8, 0, 0, 0, 3])); return true; // AuthenticationCleartextPassword
      }
      if (pgPhase === 1 && b[0] === 0x70) {
        const pass = clean(b.subarray(5).toString('latin1').replace(/\0.*$/s, ''), 200); pgPhase = 2; done = true;
        const { c, labels } = authLabels(pass, AUTH); record(id, name, ip, 'auth', { user: pgUser, pass, canary: c ? c.issued_to : undefined }, labels);
        const msg = `SFATAL\0VFATAL\0C28P01\0Mpassword authentication failed for user "${pgUser}"\0\0`;
        const e = Buffer.alloc(5 + Buffer.byteLength(msg)); e[0] = 0x45; e.writeUInt32BE(4 + Buffer.byteLength(msg), 1); e.write(msg, 5, 'latin1');
        sock.end(e); return true;
      }
      return false;
    };
    if (name === 'ftp') sock.write('220 (vsFTPd 3.0.5)\r\n');
    // MySQL talks first: a real-looking 8.0 greeting makes brute-forcers send their login packet (user name inside)
    if (name === 'mysql') sock.write(mysqlGreeting());
    sock.on('data', (b) => {
      if (name === 'ftp') {
        for (const line of b.toString('latin1').split(/\r?\n/).filter(Boolean)) {
          const [verb, ...rest] = line.split(' '); const arg = clean(rest.join(' '), 120);
          if (/^USER$/i.test(verb)) { ftpUser = arg; sock.write('331 Please specify the password.\r\n'); }
          else if (/^PASS$/i.test(verb)) { const { c, labels } = authLabels(arg, AUTH); record(id, name, ip, 'auth', { user: ftpUser, pass: arg, canary: c ? c.issued_to : undefined }, labels); sock.write('530 Login incorrect.\r\n'); }
          else if (/^QUIT$/i.test(verb)) { sock.end('221 Goodbye.\r\n'); }
          else sock.write('530 Please login with USER and PASS.\r\n');
        }
        done = true; return;
      }
      // PostgreSQL: answer the startup like a real server asking for a cleartext password, so the password arrives
      if (name === 'postgres' && pgStep(b)) return;
      if (got.length < 4096) got = Buffer.concat([got, b]).subarray(0, 4096);
      // most scanners send one request and wait; record it after a short pause, then hang up
      setTimeout(() => { finish(); sock.destroy(); }, 1500);
    });
    sock.on('error', () => {});
    sock.on('close', () => { finish(); closeSession(id, bytes()); release(); });
  }).listen(listenOn);
}
