import { deny } from '@/lib/admin';
import { CHAIN } from '@/lib/chain';
import { getStats } from '@/lib/api';
import { tokenCa } from '@/lib/token';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const d = deny(req); if (d) return d;
  const s = await getStats();
  return Response.json({
    ca: (await tokenCa()) || null, chain: CHAIN.name, explorer: CHAIN.explorer,
    sensor: s?.live ?? null, last_24h: s?.last_24h ?? null, all_time: s?.all_time ?? null, canaries: s?.canaries ?? null,
  });
}
