import { json, ontvangerRoute } from '@/lib/ondertekenen/api';
import { stuurCode } from '@/lib/ondertekenen/publiek';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

// Openbaar (token in het pad): mailt een code van 6 cijfers naar de ontvanger.
export const POST = ontvangerRoute(async (_request, token) => {
  await stuurCode(token);
  return json({ ok: true });
});
