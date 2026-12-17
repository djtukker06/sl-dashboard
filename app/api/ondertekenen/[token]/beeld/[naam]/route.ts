import { cookies } from 'next/headers';
import { ontvangerRoute } from '@/lib/ondertekenen/api';
import { beeldAntwoord } from '@/lib/ondertekenen/beelden';
import { beeldVoorOntvanger, cookieNaam } from '@/lib/ondertekenen/publiek';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Openbaar: een screenshot uit het document, met dezelfde toegang als het document zelf.
export const GET = ontvangerRoute(async (request, token) => {
  const naam = decodeURIComponent(new URL(request.url).pathname.split('/').pop() ?? '');
  return beeldAntwoord(naam, await beeldVoorOntvanger(token, (await cookies()).get(cookieNaam(token))?.value, naam));
});
