import { json, klantRoute, leesBody } from '@/lib/delen/api';
import { openen } from '@/lib/delen/publiek';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Openbaar: { toegang } (afgeleid in de browser uit de sleutel achter de # en de code) →
// één keer de versleutelde inhoud. Daarna is die weg (deel_openen, migratie 0051).
export const POST = klantRoute(async (request, token) => {
  const r = await openen(token, (await leesBody(request)).toegang, request.headers);
  return json(r);
});
