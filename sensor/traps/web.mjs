// Web: an admin panel and the files scanners hunt for. Bait files hand out unique canary secrets, so a
// password lifted from /.env and tried later on SSH or Redis is tied back to whoever took it.
import http from 'node:http';
import { randomBytes } from 'node:crypto';
import { AUTH, classifyHttp } from '../lib/classify.mjs';
import { MAX_BYTES, admit, clean, peer, sessionId } from '../lib/guard.mjs';
import { HOST } from '../lib/persona.mjs';
import { authLabels, closeSession, issueCanary, openSession, record } from '../lib/store.mjs';

const tok = (n = 12) => randomBytes(n).toString('base64url').replace(/[-_]/g, 'x');
const A62 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const akia = () => 'AKIA' + Array.from(randomBytes(16), (b) => A62[b % 32]).join('');

/** The address the visitor used to reach us (bare IP or name), so stolen secrets point back at our own traps. */
const there = (host) => { const h = String(host ?? '').replace(/:\d+$/, '').replace(/[^\w.:\[\]-]/g, '').slice(0, 80); return h || `${HOST}.internal`; };
function bait(ip, session, host) {
  const at = there(host);
  const db = tok(), rd = tok(), ssh = tok(), key = randomBytes(32).toString('hex'), aws = akia(), awsSecret = tok(30);
  issueCanary(db, 'db-password', ip, session); issueCanary(rd, 'redis-password', ip, session); issueCanary(ssh, 'ssh-password', ip, session);
  issueCanary(`0x${key}`, 'evm-private-key', ip, session); issueCanary(aws, 'aws-key', ip, session);
  return [
    'APP_ENV=production', 'APP_DEBUG=false', `APP_URL=https://${HOST}.internal`,
    `DATABASE_URL=postgres://app:${db}@${at}:5432/app_prod`,
    `REDIS_URL=redis://:${rd}@${at}:6379/0`,
    `DEPLOY_HOST=${at}`, 'DEPLOY_PORT=2222', `DEPLOY_USER=root`, `DEPLOY_PASSWORD=${ssh}`,
    `AWS_ACCESS_KEY_ID=${aws}`, `AWS_SECRET_ACCESS_KEY=${awsSecret}`, 'AWS_DEFAULT_REGION=ap-southeast-1',
    'RPC_URL=http://127.0.0.1:8545', `TREASURY_PRIVATE_KEY=0x${key}`, '',
  ].join('\n');
}

const page = (title, body) => `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title><style>body{font:14px system-ui;background:#f3f4f6;display:grid;place-items:center;height:100vh;margin:0}form{background:#fff;padding:28px;border-radius:8px;box-shadow:0 2px 12px #0001;width:300px}input{width:100%;padding:8px;margin:6px 0 12px;box-sizing:border-box}button{width:100%;padding:9px;background:#2563eb;color:#fff;border:0;border-radius:4px}</style></head><body>${body}</body></html>`;
const LOGIN = page('Node Console · Sign in', '<!-- ops: nightly dump in /backup/ until the migration is done -->\n<form method="post" action="/login"><h3>Node Console</h3><label>Username<input name="username"></label><label>Password<input name="password" type="password"></label><button>Sign in</button></form>');
const WP = page('Log In ‹ Site — WordPress', '<form method="post" action="/wp-login.php"><h3>WordPress</h3><label>Username<input name="log"></label><label>Password<input name="pwd" type="password"></label><button>Log In</button></form>');
const NF = '<html>\r\n<head><title>404 Not Found</title></head>\r\n<body>\r\n<center><h1>404 Not Found</h1></center>\r\n<hr><center>nginx/1.18.0 (Ubuntu)</center>\r\n</body>\r\n</html>\r\n';


// Breadcrumbs: most scanners only fetch /, robots.txt, sitemap.xml and open folders, so those point at the bait.
const ROBOTS = 'User-agent: *\nDisallow: /backup/\nDisallow: /files/\nDisallow: /.env\nDisallow: /admin/\nSitemap: /sitemap.xml\n';
const SITEMAP = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>/</loc></url><url><loc>/login</loc></url><url><loc>/files/</loc></url><url><loc>/backup/</loc></url></urlset>\n';
const FOLDER = { '/backup/': [['db_backup.sql', '2.1M'], ['.env.bak', '1.2K']], '/files/': [['credentials.txt', '412'], ['.env.bak', '1.2K'], ['deploy.sh', '377']] };
for (const d of ['/pub/', '/downloads/']) FOLDER[d] = FOLDER['/files/'];
const listing = (dir) => `<html>\r\n<head><title>Index of ${dir}</title></head>\r\n<body>\r\n<h1>Index of ${dir}</h1><hr><pre><a href="../">../</a>\r\n${FOLDER[dir].map(([f, sz]) => `<a href="${f}">${f}</a>${' '.repeat(Math.max(1, 51 - f.length))}28-Nov-2026 02:00  ${sz.padStart(6)}`).join('\r\n')}\r\n</pre><hr></body>\r\n</html>\r\n`;
/** A SQL dump whose users table and connection comment carry canary secrets. */
function dump(ip, session, host) {
  const at = there(host);
  const db = tok(), admin = tok(); issueCanary(db, 'db-password', ip, session); issueCanary(admin, 'admin-password', ip, session);
  return `-- PostgreSQL database dump\n-- Dumped from database version 15.4\n-- connection: postgres://app:${db}@${at}:5432/app_prod\n\nCREATE TABLE public.users (id integer, email text, password text, role text);\nCOPY public.users (id, email, password, role) FROM stdin;\n1\tops@node.internal\t${admin}\tadmin\n\\.\n`;
}
function creds(ip, session, host) {
  const at = there(host), ssh = tok(), panel = tok(), ftp = tok();
  issueCanary(ssh, 'ssh-password', ip, session); issueCanary(panel, 'admin-password', ip, session); issueCanary(ftp, 'ftp-password', ip, session);
  return `# temp, move to vault\nssh root@${at} -p 2222   pass: ${ssh}\nconsole http://${at}/login   admin / ${panel}\nftp://deploy@${at}   pass: ${ftp}\n`;
}

/**
 * trustProxy: this listener is bound to 127.0.0.1 only and fed by the host's nginx catch-all (requests that hit the
 * server's bare IP on 80/443). The attacker's address then comes from X-Real-IP, which only nginx can set here.
 */
export function web(port, { trustProxy = false } = {}) {
  const server = http.createServer((req, res) => {
    const fwd = trustProxy ? String(req.headers['x-real-ip'] ?? '').trim() : '';
    const ip = /^[0-9a-f.:]{3,45}$/i.test(fwd) ? fwd.replace(/^::ffff:/, '') : peer(req.socket), id = sessionId();
    openSession(id, 'web', port, ip);
    let body = '', size = 0;
    req.on('data', (c) => { size += c.length; if (size <= 8192) body += c.toString('latin1'); if (size > MAX_BYTES) req.destroy(); });
    req.on('end', () => {
      const path = clean(req.url ?? '/', 600), ua = clean(req.headers['user-agent'] ?? '', 300);
      const labels = classifyHttp(`${path} ${body} ${ua}`);
      const data = { method: req.method, path, ua, host: clean(req.headers.host ?? '', 120), body: body ? clean(body, 2000) : undefined };
      let status = 404, type = 'text/html', out = NF;
      const p = path.split('?')[0].toLowerCase();
      if (p === '/' || p === '/login' && req.method === 'GET') { status = 200; out = LOGIN; labels.sev = Math.max(labels.sev, 1); labels.tags.push('web-probe'); }
      else if ((p === '/login' || p === '/wp-login.php') && req.method === 'POST') {
        const f = new URLSearchParams(body);
        const pass = clean(f.get('password') ?? f.get('pwd') ?? '', 200), { c, labels: al } = authLabels(pass, AUTH);
        record(id, 'web', ip, 'auth', { user: clean(f.get('username') ?? f.get('log') ?? '', 100), pass, path, canary: c ? c.issued_to : undefined }, al);
        status = 200; out = p === '/login' ? LOGIN.replace('<h3>Node Console</h3>', '<h3>Node Console</h3><p style="color:#b91c1c">Invalid credentials</p>') : WP;
      } else if (p === '/wp-login.php') { status = 200; out = WP; }
      else if (p === '/robots.txt') { status = 200; type = 'text/plain'; out = ROBOTS; }
      else if (p === '/sitemap.xml') { status = 200; type = 'application/xml'; out = SITEMAP; }
      else if (FOLDER[p]) { status = 200; out = listing(p); labels.tags.push('dir-listing'); }
      else if (/^\/(backup|files|pub|downloads)\/\.env\.bak$/.test(p)) { status = 200; type = 'text/plain'; out = bait(ip, id, req.headers.host); labels.sev = 3; labels.tags.push('took-bait'); }
      else if (p === '/backup/db_backup.sql') { status = 200; type = 'application/sql'; out = dump(ip, id, req.headers.host); labels.sev = 3; labels.tags.push('took-bait'); }
      else if (/^\/(files|pub|downloads)\/credentials\.txt$/.test(p)) { status = 200; type = 'text/plain'; out = creds(ip, id, req.headers.host); labels.sev = 3; labels.tags.push('took-bait'); }
      else if (/^\/(info|phpinfo|php_info|test)\.php$/.test(p)) {
        status = 200; out = `<html><body><h1>PHP Version 8.1.2</h1><table>${bait(ip, id, req.headers.host).split('\n').filter(Boolean).map((l) => { const [k, v] = l.split(/=(.*)/s); return `<tr><td>$_ENV['${k}']</td><td>${v}</td></tr>`; }).join('')}</table></body></html>`;
        labels.sev = 3; labels.tags.push('took-bait');
      }
      else if (/^\/(\.env(\.[\w.-]+)?|[\w.-]*\/\.env|\.env\.backup|config\/\.env)$/.test(p)) {
        status = 200; type = 'text/plain'; out = bait(ip, id, req.headers.host);
        labels.sev = 3; labels.tags.push('took-bait');
      } else if (/^\/(\.aws\/credentials|\.aws\/config)$/.test(p)) {
        const k = akia(), sec = tok(30); issueCanary(k, 'aws-key', ip, id); issueCanary(sec, 'aws-secret', ip, id);
        status = 200; type = 'text/plain'; out = `[default]\naws_access_key_id = ${k}\naws_secret_access_key = ${sec}\nregion = ap-southeast-1\n`;
        labels.sev = 3; labels.tags.push('took-bait');
      } else if (/^\/(config\.json|config\/config\.json|wp-config\.php\.(bak|old|save|txt)|\.docker\/config\.json|actuator\/env)$/.test(p)) {
        status = 200; type = p.endsWith('.json') || p.endsWith('/env') ? 'application/json' : 'text/plain';
        const env = Object.fromEntries(bait(ip, id, req.headers.host).split('\n').filter(Boolean).map((l) => l.split(/=(.*)/s).slice(0, 2)));
        out = type === 'application/json' ? JSON.stringify({ propertySources: [{ name: 'systemEnvironment', properties: env }] }, null, 2) : Object.entries(env).map(([k, v]) => `define('${k}', '${v}');`).join('\n');
        labels.sev = 3; labels.tags.push('took-bait');
      } else if (p === '/.git/config') {
        const t = tok(); issueCanary(t, 'git-token', ip, id);
        status = 200; type = 'text/plain'; out = `[core]\n\trepositoryformatversion = 0\n\tfilemode = true\n[remote "origin"]\n\turl = https://deploy:${t}@git.internal.${HOST}.net/ops/node.git\n\tfetch = +refs/heads/*:refs/remotes/origin/*\n`;
        labels.sev = 3; labels.tags.push('took-bait');
      }
      record(id, 'web', ip, 'request', { ...data, status }, labels);
      res.writeHead(status, { 'content-type': `${type}; charset=utf-8`, server: 'nginx/1.18.0 (Ubuntu)' });
      res.end(out);
      closeSession(id, size);
    });
  });
  // behind nginx every request shares one socket address, so the per-IP cap would choke it: nginx does the limiting there
  server.on('connection', (sock) => { if (trustProxy) { sock.setTimeout(15_000, () => sock.destroy()); return; } const rel = admit(sock); if (rel) { sock.once('close', rel); sock.setTimeout(15_000, () => sock.destroy()); } });
  server.headersTimeout = 10_000; server.requestTimeout = 15_000;
  return server.listen(port);
}
