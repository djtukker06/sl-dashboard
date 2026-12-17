import { cookies } from 'next/headers';
import { json, leesBody, ontvangerRoute } from '@/lib/ondertekenen/api';
import { controleerCode, COOKIE_OPTIES, cookieNaam } from '@/lib/ondertekenen/publiek';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Openbaar: { code } → sessiecookie (HttpOnly, 2 uur, alleen voor dit document).
export const POST = ontvangerRoute(async (request, token) => {
  const waarde = await controleerCode(token, (await leesBody(request)).code);
  (await cookies()).set(cookieNaam(token), waarde, COOKIE_OPTIES);
  return json({ ok: true });
});
