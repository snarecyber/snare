import { deny } from '@/lib/admin';
import { CHAIN } from '@/lib/chain';
import { checkToken, setTokenCa, tokenCa } from '@/lib/token';

export const dynamic = 'force-dynamic';

/** ?check=0x… verifies an address without saving it; no query returns the current one. */
export async function GET(req: Request) {
  const d = deny(req); if (d) return d;
  const q = new URL(req.url).searchParams.get('check');
  if (!q) return Response.json({ ca: (await tokenCa()) || null, chain: CHAIN.name });
  try { return Response.json(await checkToken(q)); } catch (e) { return Response.json({ error: (e as Error).message }, { status: 400 }); }
}

/** { ca } saves it (checked on chain first); { ca: null } removes it. */
export async function POST(req: Request) {
  const d = deny(req); if (d) return d;
  const body = (await req.json().catch(() => ({}))) as { ca?: string | null };
  if (body.ca === null || body.ca === '') { await setTokenCa(null); return Response.json({ ca: (await tokenCa()) || null, cleared: true }); }
  try { const t = await checkToken(String(body.ca)); await setTokenCa(t.ca); return Response.json({ ...t, saved: true }); }
  catch (e) { return Response.json({ error: (e as Error).message }, { status: 400 }); }
}
