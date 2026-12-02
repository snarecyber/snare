// Telnet: a login prompt that takes a few weak passwords, then the pretend shell.
import net from 'node:net';
import { AUTH } from '../lib/classify.mjs';
import { admit, clean, limit, peer, sessionId } from '../lib/guard.mjs';
import { HOST, OS, accepts } from '../lib/persona.mjs';
import { attachShell } from '../lib/shell.mjs';
import { canary, closeSession, openSession, record } from '../lib/store.mjs';

/** Drop telnet negotiation bytes (IAC sequences). */
const strip = (b) => { const out = []; for (let i = 0; i < b.length; i++) { if (b[i] === 255) { i += b[i + 1] >= 251 && b[i + 1] <= 254 ? 2 : 1; continue; } out.push(b[i]); } return Buffer.from(out); };

export function telnet(port) {
  return net.createServer((sock) => {
    const release = admit(sock); if (!release) return;
    const ip = peer(sock), id = sessionId();
    openSession(id, 'telnet', port, ip);
    record(id, 'telnet', ip, 'connect', {}, { sev: 1, tags: ['telnet-probe'], ttps: ['T1046'] });
    const bytes = limit(sock);
    let stage = 'user', user = '', line = '', tries = 0, shell = null;
    sock.write(`${OS}\r\n${HOST} login: `);
    sock.on('data', (raw) => {
      const b = strip(raw);
      if (shell) return shell(b);
      for (const ch of b.toString('latin1')) {
        if (ch !== '\r' && ch !== '\n') { line += ch; continue; }
        if (!line && ch === '\n') continue;
        const v = clean(line, 200); line = '';
        if (stage === 'user') { user = v; stage = 'pass'; sock.write('Password: '); continue; }
        tries++;
        const c = canary(v);
        record(id, 'telnet', ip, 'auth', { user, pass: v, canary: c ? c.issued_to : undefined },
          c ? { sev: 3, tags: ['canary-reuse', ...AUTH.tags], ttps: AUTH.ttps } : AUTH);
        if (accepts(user, v)) {
          record(id, 'telnet', ip, 'login', { user }, { sev: 2, tags: ['shell-access'], ttps: ['T1078'] });
          shell = attachShell({ write: (s) => sock.write(s), end: () => sock.end(), onLine: (cmd, l) => record(id, 'telnet', ip, 'command', { cmd }, l) });
          return;
        }
        if (tries >= 3) { sock.end('\r\nLogin incorrect\r\n'); return; }
        stage = 'user'; sock.write(`\r\nLogin incorrect\r\n${HOST} login: `);
      }
    });
    sock.on('error', () => {});
    sock.on('close', () => { closeSession(id, bytes()); release(); });
  }).listen(port);
}
