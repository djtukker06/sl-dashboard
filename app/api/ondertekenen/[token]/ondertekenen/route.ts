import { cookies } from 'next/headers';
import { json, leesBody, ontvangerRoute } from '@/lib/ondertekenen/api';
import { cookieNaam, onderteken } from '@/lib/ondertekenen/publiek';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// Openbaar: { naam, akkoord, sha256, handtekening } → ondertekend.
export const POST = ontvangerRoute(async (request, token) => {
  const body = await leesBody(request);
  await onderteken(token, (await cookies()).get(cookieNaam(token))?.value, body, request);
  return json({ ok: true });
});
