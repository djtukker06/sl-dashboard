import { cookies } from 'next/headers';
import { json, ontvangerRoute } from '@/lib/ondertekenen/api';
import { cookieNaam, markeerBekeken } from '@/lib/ondertekenen/publiek';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Openbaar: het document staat echt op het scherm. Een POST vanuit de pagina, zodat een
// mailscanner die de link alvast opent niet als "bekeken" telt.
export const POST = ontvangerRoute(async (_request, token) => {
  await markeerBekeken(token, (await cookies()).get(cookieNaam(token))?.value);
  return json({ ok: true });
});
