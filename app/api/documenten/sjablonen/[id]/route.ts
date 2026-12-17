import { logAudit } from '@/lib/audit';
import { json, leesBody, sjabloonRoute } from '@/lib/ondertekenen/api';
import { bewaarSjabloon, verwijderSjabloon } from '@/lib/ondertekenen/sjabloon-repo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// PATCH  een sjabloon aanpassen   { naam, omschrijving, titel, koptekst, doc, updatedAt } → { updatedAt }
// DELETE een eigen sjabloon verwijderen, of bij een ingebouwd sjabloon het origineel terugzetten
export const PATCH = sjabloonRoute(async (request, id, lid) => json({ updatedAt: await bewaarSjabloon(lid, id, await leesBody(request)) }));

export const DELETE = sjabloonRoute(async (request, id, lid) => {
  const naam = await verwijderSjabloon(lid, id);
  await logAudit('document_sjabloon_verwijderd', { lid, doel: naam, details: { id } }, request);
  return json({ ok: true });
});
