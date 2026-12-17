import { logAudit } from '@/lib/audit';
import { documentRoute, json, leesBody, leesVerstuur } from '@/lib/ondertekenen/api';
import { herinnerDocument, verstuurDocument } from '@/lib/ondertekenen/repo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// POST /api/documenten/:id/versturen  { mailboxId, mailen, bericht, dagen, code, opnieuw? }
//   → { url, mailFout }. Legt de tekst vast en stuurt de link; opnieuw: true = dezelfde link
//   nog eens sturen (nieuwe geldigheid, blokkade door foute codes vervalt).
export const POST = documentRoute(async (request, id, lid) => {
  const b = await leesBody(request);
  const opnieuw = b.opnieuw === true;
  const resultaat = await (opnieuw ? herinnerDocument : verstuurDocument)(lid, id, leesVerstuur(b));
  await logAudit(opnieuw ? 'document_herinnerd' : 'document_verstuurd', { lid, details: { id, status: resultaat.mailFout ? 'mail_mislukt' : 'ok' } }, request);
  return json(resultaat);
});
