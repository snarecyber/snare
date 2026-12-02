// Starts every trap. Ports are high in development; in production Docker maps 22/23/6379/80/8545 onto them.
import { redis } from './traps/redis.mjs';
import { rpc } from './traps/rpc.mjs';
import { ssh } from './traps/ssh.mjs';
import { telnet } from './traps/telnet.mjs';
import { web } from './traps/web.mjs';
import { docker } from './traps/docker.mjs';
import { WIDE, wide } from './traps/wide.mjs';
import { beat } from './lib/store.mjs';

const P = (k, d) => Number(process.env[k] ?? d);
const ports = { ssh: P('PORT_SSH', 2222), telnet: P('PORT_TELNET', 2323), redis: P('PORT_REDIS', 6380), web: P('PORT_WEB', 8088), rpc: P('PORT_RPC', 8545) };
const servers = [ssh(ports.ssh), telnet(ports.telnet), redis(ports.redis), web(ports.web), rpc(ports.rpc)];
// the wider net (production only by default, so local development keeps to the five core traps)
const extra = process.env.TRAP_WIDE === '1';
if (extra) {
  servers.push(docker(P('PORT_DOCKER', 2375)));
  if (process.env.PORT_WEB_PROXY) servers.push(web(P('PORT_WEB_PROXY', 8090), { trustProxy: true }));
  for (const p of (process.env.WEB_EXTRA ?? '81,8000,8081,8888,9000').split(',').map(Number).filter(Boolean)) servers.push(web(p));
  for (const [p, name] of Object.entries(WIDE)) servers.push(wide(Number(p), name));
}
console.log('traps up:', Object.entries(ports).map(([k, v]) => `${k}:${v}`).join(' '), extra ? `+ docker:2375, web extra, ${Object.keys(WIDE).length} wide ports` : '');
process.on('uncaughtException', (e) => console.error('trap error (kept running):', e.message));

// heartbeat: how many trap ports are actually listening right now
const started = Date.now();
const pulse = () => { try { beat(servers.filter((x) => { try { return Boolean(x?.address?.()); } catch { return false; } }).length, started); } catch (e) { console.error('heartbeat:', e.message); } };
setTimeout(pulse, 2000); setInterval(pulse, 30_000);
