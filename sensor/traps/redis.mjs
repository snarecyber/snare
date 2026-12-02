// Redis: speaks enough RESP to look like an open Redis 7 with no password. Takeover commands are answered
// with plausible replies and recorded; none of them do anything (no file writes, no replication, no modules).
import net from 'node:net';
import { AUTH, classifyRedis } from '../lib/classify.mjs';
import { admit, clean, limit, peer, sessionId } from '../lib/guard.mjs';
import { HOST } from '../lib/persona.mjs';
import { canary, closeSession, openSession, record } from '../lib/store.mjs';

const bulk = (s) => `$${Buffer.byteLength(s)}\r\n${s}\r\n`;
const arr = (xs) => `*${xs.length}\r\n${xs.map(bulk).join('')}`;
const INFO = ['# Server', 'redis_version:7.0.15', 'redis_mode:standalone', 'os:Linux 5.15.0-105-generic x86_64', 'arch_bits:64', 'tcp_port:6379', `uptime_in_days:41`,
  '# Clients', 'connected_clients:3', '# Memory', 'used_memory_human:1.21M', '# Persistence', 'rdb_last_save_time:1764556800', '# Replication', 'role:master', 'connected_slaves:0',
  '# Keyspace', 'db0:keys=1842,expires=210,avg_ttl=0'].join('\r\n');

/** Parse as many complete commands as the buffer holds (RESP arrays or inline). Returns [commands, rest]. */
function parse(buf) {
  const out = []; let i = 0;
  while (i < buf.length) {
    if (buf[i] === 0x2a) { // *N
      const cmd = []; let j = i, ok = true;
      const nl = buf.indexOf('\r\n', j); if (nl < 0) break;
      const n = parseInt(buf.slice(j + 1, nl).toString(), 10); j = nl + 2;
      for (let k = 0; k < n; k++) {
        const nl2 = buf.indexOf('\r\n', j); if (nl2 < 0 || buf[j] !== 0x24) { ok = false; break; }
        const len = parseInt(buf.slice(j + 1, nl2).toString(), 10); j = nl2 + 2;
        if (j + len + 2 > buf.length) { ok = false; break; }
        cmd.push(buf.slice(j, j + len).toString('latin1')); j += len + 2;
      }
      if (!ok) break;
      out.push(cmd); i = j;
    } else {
      const nl = buf.indexOf('\n', i); if (nl < 0) break;
      const line = buf.slice(i, nl).toString('latin1').replace(/\r$/, '').trim(); i = nl + 1;
      if (line) out.push(line.split(/\s+/));
    }
  }
  return [out, buf.slice(i)];
}

function reply(cmd) {
  const c = (cmd[0] ?? '').toUpperCase(), a = (cmd[1] ?? '').toUpperCase();
  switch (c) {
    case 'PING': return '+PONG\r\n';
    case 'INFO': return bulk(INFO);
    case 'CONFIG': return a === 'GET' ? arr([cmd[2] ?? '', cmd[2] === 'dir' ? '/var/lib/redis' : cmd[2] === 'dbfilename' ? 'dump.rdb' : '']) : '+OK\r\n';
    case 'SET': case 'SLAVEOF': case 'REPLICAOF': case 'FLUSHALL': case 'FLUSHDB': case 'SELECT': return '+OK\r\n';
    case 'SAVE': return '+OK\r\n';
    case 'BGSAVE': return '+Background saving started\r\n';
    case 'GET': return '$-1\r\n';
    case 'KEYS': return arr(['session:8f2c', 'user:1042', 'cache:prices']);
    case 'DBSIZE': return ':1842\r\n';
    case 'MODULE': return '-ERR Error loading the extension. Please check the server logs.\r\n';
    case 'EVAL': case 'EVALSHA': return '$-1\r\n';
    case 'CLIENT': return a === 'LIST' ? bulk(`id=3 addr=10.0.3.14:51422 name= age=86400 cmd=ping\n`) : '+OK\r\n';
    case 'COMMAND': return '*0\r\n';
    case 'AUTH': return '-ERR AUTH <password> called without any password configured for the default user. Are you sure your configuration is correct?\r\n';
    case 'HELLO': return `-NOPROTO unsupported protocol version\r\n`;
    case 'ECHO': return bulk(cmd[1] ?? '');
    default: return `-ERR unknown command '${clean(cmd[0] ?? '', 40)}', with args beginning with: \r\n`;
  }
}

export function redis(port) {
  return net.createServer((sock) => {
    const release = admit(sock); if (!release) return;
    const ip = peer(sock), id = sessionId();
    openSession(id, 'redis', port, ip);
    record(id, 'redis', ip, 'connect', {}, { sev: 1, tags: ['redis-probe'], ttps: ['T1046'] });
    const bytes = limit(sock);
    let buf = Buffer.alloc(0);
    sock.on('data', (b) => {
      buf = Buffer.concat([buf, b]);
      const [cmds, rest] = parse(buf); buf = rest;
      for (const cmd of cmds.slice(0, 50)) {
        const text = clean(cmd.join(' '), 1000);
        if ((cmd[0] ?? '').toUpperCase() === 'AUTH') {
          const pass = cmd.at(-1) ?? '', c = canary(pass);
          record(id, 'redis', ip, 'auth', { pass: clean(pass, 200), canary: c ? c.issued_to : undefined }, c ? { sev: 3, tags: ['canary-reuse', ...AUTH.tags], ttps: AUTH.ttps } : AUTH);
        } else record(id, 'redis', ip, 'command', { cmd: text }, classifyRedis(text));
        if ((cmd[0] ?? '').toUpperCase() === 'QUIT') { sock.end('+OK\r\n'); return; }
        sock.write(reply(cmd));
      }
    });
    sock.on('error', () => {});
    sock.on('close', () => { closeSession(id, bytes()); release(); });
  }).listen(port);
}
export const _test = { parse, HOST };
