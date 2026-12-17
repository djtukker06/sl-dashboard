import { logAudit } from '@/lib/audit';
import { isUuid } from '@/lib/auth/team';
import { documentRoute, json, leesBody } from '@/lib/ondertekenen/api';
import { verwijderDocument, wijzigConcept } from '@/lib/ondertekenen/repo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// PATCH  een concept wijzigen   { titel, koptekst, doc, velden, klantId?, updatedAt } → { id, updatedAt }
// DELETE een concept of ingetrokken document verwijderen (een ondertekend document nooit)
export const PATCH = documentRoute(async (request, id, lid) => {
  const b = await leesBody(request);
  return json(await wijzigConcept(lid, id, { ...b, klantId: isUuid(b.klantId) ? b.klantId : null }));
});

export const DELETE = documentRoute(async (request, id, lid) => {
  const naam = await verwijderDocument(lid, id);
  await logAudit('verwijderd_document', { lid, doel: naam, details: { id } }, request);
  return json({ ok: true });
});
