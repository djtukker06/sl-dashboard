import { logAudit } from '@/lib/audit';
import { documentRoute, json } from '@/lib/ondertekenen/api';
import { trekIn } from '@/lib/ondertekenen/repo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// POST: de link werkt meteen niet meer. Kan niet meer na ondertekenen.
export const POST = documentRoute(async (request, id, lid) => {
  const naam = await trekIn(lid, id);
  await logAudit('document_ingetrokken', { lid, doel: naam, details: { id } }, request);
  return json({ ok: true });
});
