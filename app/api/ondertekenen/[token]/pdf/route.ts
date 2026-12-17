import { cookies } from 'next/headers';
import { pdfHeaders } from '@/lib/invoice/bestandsnaam';
import { ontvangerRoute, pdfAntwoord } from '@/lib/ondertekenen/api';
import { cookieNaam, pdfVoorOntvanger } from '@/lib/ondertekenen/publiek';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Openbaar: het eigen ondertekende exemplaar, tot 30 dagen na ondertekenen.
export const GET = ontvangerRoute(async (_request, token) => {
  const { pdf, naam } = await pdfVoorOntvanger(token, (await cookies()).get(cookieNaam(token))?.value);
  return pdfAntwoord(pdf, pdfHeaders(naam, true));
});
