// The $SNARE contract address shown on the site. Set from /admin and kept in a small file on the state volume,
// so a launch needs no rebuild or restart; SNARE_CA in web.env is only the fallback.
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { CHAIN } from './chain';

const DIR = process.env.STATE_DIR || join(process.cwd(), '.state');
const FILE = join(DIR, 'token.json');
let cache: { ca: string; at: number } | null = null;

export async function tokenCa(): Promise<string> {
  if (cache && Date.now() - cache.at < 5_000) return cache.ca;
  let ca = '';
  try { ca = String(JSON.parse(await readFile(FILE, 'utf8')).ca ?? ''); } catch { ca = (process.env.SNARE_CA ?? '').trim(); }
  cache = { ca, at: Date.now() };
  return ca;
}

export async function setTokenCa(ca: string | null) {
  await mkdir(DIR, { recursive: true });
  if (ca) { const tmp = FILE + '.tmp'; await writeFile(tmp, JSON.stringify({ ca, chain: CHAIN.name, at: new Date().toISOString() })); await rename(tmp, FILE); }
  else await rm(FILE, { force: true });
  cache = null;
}

async function rpc<T>(method: string, params: unknown[]): Promise<T> {
  const r = await fetch(CHAIN.rpc, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(8000), cache: 'no-store' });
  const j = await r.json();
  if (j.error) throw new Error(j.error.message ?? 'RPC error');
  return j.result as T;
}

/** ABI-decoded string, or a bytes32 name for old tokens. */
function str(hex: string): string | null {
  const h = hex.replace(/^0x/, '');
  if (!h) return null;
  try {
    if (h.length >= 192) { const len = parseInt(h.slice(64, 128), 16); return Buffer.from(h.slice(128, 128 + len * 2), 'hex').toString('utf8') || null; }
    return Buffer.from(h.slice(0, 64), 'hex').toString('utf8').replace(/\0+$/, '') || null;
  } catch { return null; }
}

export type TokenCheck = { ca: string; chain: string; name: string | null; symbol: string | null; decimals: number | null; supply: string | null };

/** The address must be a deployed contract on the token chain that answers like an ERC-20. */
export async function checkToken(input: string): Promise<TokenCheck> {
  const ca = String(input ?? '').trim();
  if (!/^0x[0-9a-fA-F]{40}$/.test(ca)) throw new Error('That is not an address (0x followed by 40 hex characters).');
  const id = parseInt(await rpc<string>('eth_chainId', []), 16);
  if (id !== CHAIN.id) throw new Error(`The RPC answered for chain ${id}, expected ${CHAIN.id} (${CHAIN.name}). Check TOKEN_RPC.`);
  const code = await rpc<string>('eth_getCode', [ca, 'latest']);
  if (!code || code === '0x') throw new Error(`No contract at that address on ${CHAIN.name}. Check the chain and the address.`);
  const call = (data: string) => rpc<string>('eth_call', [{ to: ca, data }, 'latest']).catch(() => '0x');
  const [n, s, d, t] = await Promise.all([call('0x06fdde03'), call('0x95d89b41'), call('0x313ce567'), call('0x18160ddd')]);
  const symbol = str(s), supply = t && t !== '0x' ? BigInt(t).toString() : null;
  if (symbol === null && supply === null) throw new Error('That contract does not answer like a token (no symbol, no totalSupply).');
  return { ca, chain: CHAIN.name, name: str(n), symbol, decimals: d && d !== '0x' ? Number(BigInt(d)) : null, supply };
}
