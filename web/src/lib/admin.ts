// Admin access for /admin: one token from web.env (SNARE_ADMIN_TOKEN), compared in constant time.
// Wrong tokens are rate limited per address: 20 misses in 10 minutes locks that address out for the rest of the window.
import { timingSafeEqual } from 'node:crypto';

const misses = new Map<string, { n: number; until: number }>();
const who = (req: Request) => req.headers.get('cf-connecting-ip') || req.headers.get('x-real-ip') || 'local';

export function adminLocked(req: Request) {
  const m = misses.get(who(req));
  return Boolean(m && m.until > Date.now() && m.n >= 20);
}

export function isAdmin(req: Request) {
  const want = Buffer.from(process.env.SNARE_ADMIN_TOKEN ?? '');
  const got = Buffer.from(req.headers.get('authorization')?.replace(/^Bearer /, '') ?? '');
  const ok = want.length >= 16 && got.length === want.length && timingSafeEqual(got, want);
  if (!ok) {
    const k = who(req), m = misses.get(k);
    misses.set(k, m && m.until > Date.now() ? { n: m.n + 1, until: m.until } : { n: 1, until: Date.now() + 600_000 });
    if (misses.size > 5000) misses.clear();
  }
  return ok;
}

export function deny(req: Request) {
  if (adminLocked(req)) return Response.json({ error: 'Too many wrong tokens. Wait 10 minutes.' }, { status: 429 });
  if (!process.env.SNARE_ADMIN_TOKEN) return Response.json({ error: 'Admin is not set up (SNARE_ADMIN_TOKEN missing in web.env).' }, { status: 503 });
  if (!isAdmin(req)) return Response.json({ error: 'Wrong token.' }, { status: 401 });
  return null;
}
