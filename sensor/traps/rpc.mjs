// An "unprotected" Ethereum JSON-RPC node with unlocked-looking accounts. Thieves try to unlock or send
// from them; every method and password is recorded, and nothing can ever be signed or sent.
import http from 'node:http';
import { AUTH, classifyRpc } from '../lib/classify.mjs';
import { MAX_BYTES, admit, clean, peer, sessionId } from '../lib/guard.mjs';
import { canary, closeSession, openSession, record } from '../lib/store.mjs';

// look-alike accounts: random addresses with no keys behind them
const ACCOUNTS = ['0x9b1f0c2e6d4a8e3f71c5b2a90d6e4f13a7c8b052', '0x3e7a5d91c0b4f286e1d3a9c7b5f20e48d6a1c39f'];
const BALANCE = '0x' + (12_438n * 10n ** 15n).toString(16); // 12.438 ETH
const START = Date.UTC(2026, 0, 1) / 1000;

function answer(m, params) {
  switch (m) {
    case 'web3_clientVersion': return { result: 'Geth/v1.13.14-stable-2bd6bd01/linux-amd64/go1.21.7' };
    case 'eth_chainId': return { result: '0x1' };
    case 'net_version': return { result: '1' };
    case 'net_listening': return { result: true };
    case 'net_peerCount': return { result: '0x19' };
    case 'eth_syncing': return { result: false };
    case 'eth_blockNumber': return { result: '0x' + (21_500_000 + Math.floor((Date.now() / 1000 - START) / 12)).toString(16) };
    case 'eth_gasPrice': return { result: '0x' + (14n * 10n ** 9n).toString(16) };
    case 'eth_accounts': case 'personal_listAccounts': return { result: ACCOUNTS };
    case 'eth_getBalance': return { result: ACCOUNTS.includes(String(params?.[0]).toLowerCase()) ? BALANCE : '0x0' };
    case 'eth_getTransactionCount': return { result: '0x2c' };
    case 'personal_unlockAccount': return { error: { code: -32000, message: 'could not decrypt key with given password' } };
    case 'eth_sendTransaction': case 'eth_signTransaction': case 'eth_sign': case 'personal_sign':
      return { error: { code: -32000, message: 'authentication needed: password or unlock' } };
    default: return { error: { code: -32601, message: `the method ${clean(m, 60)} does not exist/is not available` } };
  }
}

export function rpc(port) {
  const server = http.createServer((req, res) => {
    const ip = peer(req.socket), id = sessionId();
    openSession(id, 'rpc', port, ip);
    let body = '', size = 0;
    req.on('data', (c) => { size += c.length; if (size <= 32_768) body += c.toString('utf8'); if (size > MAX_BYTES) req.destroy(); });
    req.on('end', () => {
      let calls;
      try { const j = JSON.parse(body); calls = Array.isArray(j) ? j.slice(0, 20) : [j]; } catch { calls = null; }
      if (!calls) {
        record(id, 'rpc', ip, 'request', { method: req.method, path: clean(req.url ?? '', 300), ua: clean(req.headers['user-agent'] ?? '', 200) }, { sev: 1, tags: ['rpc-probe'], ttps: ['T1046'] });
        res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"jsonrpc":"2.0","id":null,"error":{"code":-32700,"message":"parse error"}}'); closeSession(id, size); return;
      }
      const out = calls.map((c) => {
        const m = String(c?.method ?? ''), params = Array.isArray(c?.params) ? c.params : [];
        if (m === 'personal_unlockAccount') {
          const pass = String(params[1] ?? ''), k = canary(pass);
          record(id, 'rpc', ip, 'auth', { method: m, account: clean(params[0] ?? '', 60), pass: clean(pass, 200), canary: k ? k.issued_to : undefined },
            { sev: 3, tags: [...(k ? ['canary-reuse'] : []), 'rpc-unlock-bruteforce', ...AUTH.tags], ttps: ['T1110'] });
        } else record(id, 'rpc', ip, 'rpc', { method: clean(m, 80), params: clean(JSON.stringify(params), 1500) }, classifyRpc(m));
        return { jsonrpc: '2.0', id: c?.id ?? null, ...answer(m, params) };
      });
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(Array.isArray(JSON.parse(body)) ? out : out[0]));
      closeSession(id, size);
    });
  });
  server.on('connection', (sock) => { const rel = admit(sock); if (rel) { sock.once('close', rel); sock.setTimeout(15_000, () => sock.destroy()); } });
  server.headersTimeout = 10_000; server.requestTimeout = 15_000;
  return server.listen(port);
}
