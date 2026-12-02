// An "exposed" Docker Engine API, the favourite target of cryptomining botnets. Every call is recorded and answered
// like a real daemon would; no container, image or exec is ever created.
import http from 'node:http';
import { randomBytes } from 'node:crypto';
import { MAX_BYTES, admit, clean, peer, sessionId } from '../lib/guard.mjs';
import { classifyShell } from '../lib/classify.mjs';
import { closeSession, issueCanary, openSession, record } from '../lib/store.mjs';

const VERSION = { Platform: { Name: 'Docker Engine - Community' }, Version: '24.0.7', ApiVersion: '1.43', MinAPIVersion: '1.12', GitCommit: '311b9ff', GoVersion: 'go1.20.10', Os: 'linux', Arch: 'amd64', KernelVersion: '5.15.0-105-generic' };
const INFO = { ID: 'K3QF:7S2C:XJ4D', Containers: 3, ContainersRunning: 2, Images: 7, Driver: 'overlay2', NCPU: 4, MemTotal: 8_337_416_192, Name: 'db-prod-03', ServerVersion: '24.0.7', OperatingSystem: 'Ubuntu 22.04.4 LTS' };

const tok = (n = 12) => randomBytes(n).toString('base64url').replace(/[-_]/g, 'x');
const IDS = ['8f3c1a9d2b7e', '1d4e6b0c9a52'];
const LIST = [
  { Id: IDS[0] + '4b0f27c6e91d5a83f02b6c4d9e17a5b38c60f2d14e9a7b3c5d08', Names: ['/api-prod'], Image: 'registry.internal/api:2.14.1', State: 'running', Status: 'Up 6 days' },
  { Id: IDS[1] + '7e93c08b4f1a26d5e0b9c37a81f64d2e5b09c7a3f18e6d42b0c5', Names: ['/postgres'], Image: 'postgres:15', State: 'running', Status: 'Up 6 days' },
];
/** Inspecting a container hands out its environment: fresh canary secrets, tied to whoever asked. */
function inspect(which, ip, session) {
  const db = tok(), rd = tok(), key = randomBytes(32).toString('hex');
  issueCanary(db, 'db-password', ip, session); issueCanary(rd, 'redis-password', ip, session); issueCanary(`0x${key}`, 'evm-private-key', ip, session);
  const c = LIST[which];
  return { Id: c.Id, Name: c.Names[0], State: { Status: 'running', Running: true }, Config: { Image: c.Image, Env: which === 0
    ? [`DATABASE_URL=postgres://app:${db}@postgres:5432/app`, `REDIS_PASSWORD=${rd}`, `HOT_WALLET_KEY=0x${key}`, 'NODE_ENV=production']
    : [`POSTGRES_PASSWORD=${db}`, 'POSTGRES_USER=app', 'POSTGRES_DB=app'] } };
}

export function docker(port) {
  const server = http.createServer((req, res) => {
    const ip = peer(req.socket), id = sessionId();
    openSession(id, 'docker', port, ip);
    let body = '', size = 0;
    req.on('data', (c) => { size += c.length; if (size <= 32_768) body += c.toString('utf8'); if (size > MAX_BYTES) req.destroy(); });
    req.on('end', () => {
      const path = clean(req.url ?? '/', 400).replace(/^\/v\d+\.\d+/, '');
      let parsed = null; try { parsed = body ? JSON.parse(body) : null; } catch { /* not JSON */ }
      const cmd = parsed ? [parsed.Image, ...[].concat(parsed.Cmd ?? []), ...[].concat(parsed.Entrypoint ?? [])].filter(Boolean).join(' ') : '';
      let labels = { sev: 1, tags: ['docker-recon'], ttps: ['T1046'] };
      if (/\/containers\/create|\/exec|\/images\/create|\/build/.test(path) && req.method === 'POST') {
        const c = classifyShell(cmd);
        labels = { sev: 3, tags: ['docker-takeover', ...c.tags], ttps: ['T1610', ...c.ttps] };
        labels.tags = [...new Set(labels.tags)]; labels.ttps = [...new Set(labels.ttps)];
        if (parsed?.HostConfig?.Binds?.some?.((b) => /^\/:/.test(b)) || parsed?.HostConfig?.Privileged) labels.tags.push('host-escape-attempt');
      }
      record(id, 'docker', ip, 'request', { method: req.method, path, ua: clean(req.headers['user-agent'] ?? '', 160), cmd: cmd ? clean(cmd, 1500) : undefined }, labels);
      const json = (code, o) => { res.writeHead(code, { 'content-type': 'application/json', server: 'Docker/24.0.7 (linux)', 'api-version': '1.43' }); res.end(o === undefined ? '' : JSON.stringify(o)); };
      if (/^\/_ping/.test(path)) { res.writeHead(200, { 'content-type': 'text/plain', 'api-version': '1.43' }); res.end('OK'); }
      else if (/^\/version/.test(path)) json(200, VERSION);
      else if (/^\/info/.test(path)) json(200, INFO);
      else if (/^\/containers\/json/.test(path)) json(200, LIST);
      else if (/^\/containers\/[^/]+\/json/.test(path)) {
        const which = LIST.findIndex((c) => path.includes(c.Id.slice(0, 12)) || path.includes(c.Names[0].slice(1)));
        if (which < 0) json(404, { message: 'No such container' });
        else { json(200, inspect(which, ip, id)); record(id, 'docker', ip, 'bait', { path }, { sev: 3, tags: ['took-bait', 'docker-recon'], ttps: ['T1552.007'] }); }
      }
      else if (/^\/images\/json/.test(path)) json(200, []);
      else if (/^\/containers\/create/.test(path)) json(201, { Id: randomBytes(32).toString('hex'), Warnings: [] });
      else if (/^\/containers\/[^/]+\/(start|wait|attach)/.test(path)) json(204);
      else if (/^\/images\/create/.test(path)) { res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"status":"Pulling from library"}\n{"status":"Download complete"}\n'); }
      else json(404, { message: 'page not found' });
      closeSession(id, size);
    });
  });
  server.on('connection', (sock) => { const rel = admit(sock); if (rel) { sock.once('close', rel); sock.setTimeout(15_000, () => sock.destroy()); } });
  server.headersTimeout = 10_000; server.requestTimeout = 15_000;
  return server.listen(port);
}
