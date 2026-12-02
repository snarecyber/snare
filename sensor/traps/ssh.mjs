// SSH: real protocol (ssh2), every password and key offered is recorded; a few weak passwords open the pretend shell.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash, generateKeyPairSync } from 'node:crypto';
import ssh2 from 'ssh2';
import { AUTH } from '../lib/classify.mjs';
import { MAX_MS, admit, clean, peer, sessionId } from '../lib/guard.mjs';
import { accepts } from '../lib/persona.mjs';
import { attachShell, runOnce } from '../lib/shell.mjs';
import { canary, closeSession, openSession, record } from '../lib/store.mjs';
import { classifyShell } from '../lib/classify.mjs';

const KEY = new URL('../../data/ssh_host_ed25519', import.meta.url).pathname;
if (!existsSync(KEY)) {
  // ssh-keygen when present; otherwise (slim containers) an RSA key from Node, which ssh2 reads as PEM
  try { execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-f', KEY]); }
  catch { writeFileSync(KEY, generateKeyPairSync('rsa', { modulusLength: 3072 }).privateKey.export({ type: 'pkcs1', format: 'pem' }), { mode: 0o600 }); }
}

export function ssh(port) {
  const server = new ssh2.Server({ hostKeys: [readFileSync(KEY)], ident: 'OpenSSH_8.9p1 Ubuntu-3ubuntu0.10' }, (client, info) => {
    const ip = String(info.ip).replace(/^::ffff:/, ''), id = sessionId();
    openSession(id, 'ssh', port, ip);
    record(id, 'ssh', ip, 'connect', { client: clean(info.header?.identRaw ?? '', 200) }, { sev: 1, tags: ['ssh-probe'], ttps: ['T1046'] });
    const t = setTimeout(() => client.end(), MAX_MS);
    let tries = 0;
    client.on('authentication', (ctx) => {
      if (ctx.method === 'password') {
        tries++;
        const c = canary(ctx.password);
        record(id, 'ssh', ip, 'auth', { user: clean(ctx.username, 100), pass: clean(ctx.password, 200), canary: c ? c.issued_to : undefined },
          c ? { sev: 3, tags: ['canary-reuse', ...AUTH.tags], ttps: AUTH.ttps } : AUTH);
        if (accepts(ctx.username, ctx.password)) { record(id, 'ssh', ip, 'login', { user: ctx.username }, { sev: 2, tags: ['shell-access'], ttps: ['T1078'] }); return ctx.accept(); }
        return tries >= 6 ? client.end() : ctx.reject(['password', 'publickey']);
      }
      if (ctx.method === 'publickey') {
        const fp = createHash('sha256').update(ctx.key.data).digest('base64').replace(/=+$/, '');
        record(id, 'ssh', ip, 'pubkey', { user: clean(ctx.username, 100), algo: ctx.key.algo, fp: `SHA256:${fp}` }, { sev: 1, tags: ['ssh-key-probe'], ttps: ['T1110'] });
      }
      ctx.reject(['password', 'publickey']);
    });
    client.on('ready', () => {
      client.on('session', (accept) => {
        const s = accept();
        s.on('pty', (ok) => ok?.());
        s.on('env', (ok) => ok?.());
        s.on('shell', (ok) => {
          const st = ok();
          const feed = attachShell({ write: (x) => st.write(x), end: () => { st.exit(0); st.end(); }, onLine: (cmd, l) => record(id, 'ssh', ip, 'command', { cmd }, l) });
          st.on('data', feed);
        });
        s.on('exec', (ok, _r, x) => {
          const st = ok(); const cmd = clean(x.command, 1000);
          record(id, 'ssh', ip, 'command', { cmd, exec: true }, classifyShell(cmd));
          const out = runOnce(cmd); if (out) st.write(out + '\n');
          st.exit(0); st.end();
        });
        s.on('sftp', (_ok, reject) => reject?.());
      });
      // no port forwarding of any kind: the trap must never relay traffic
      client.on('request', (_ok, reject, name) => { record(id, 'ssh', ip, 'forward-attempt', { name }, { sev: 2, tags: ['tunnel-attempt'], ttps: ['T1572'] }); reject?.(); });
      client.on('tcpip', (_a, reject) => { record(id, 'ssh', ip, 'forward-attempt', { name: 'direct-tcpip' }, { sev: 2, tags: ['tunnel-attempt'], ttps: ['T1572'] }); reject(); });
    });
    client.on('error', () => {});
    client.on('close', () => { clearTimeout(t); closeSession(id, 0); });
  });
  // apply the per-IP / total limits before the SSH handshake starts (ssh2 keeps its net.Server in _srv)
  server._srv.prependListener('connection', (sock) => { const rel = admit(sock); if (rel) sock.once('close', rel); });
  return server.listen(port);
}
