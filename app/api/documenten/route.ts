import { isUuid, teamlidRoute } from '@/lib/auth/team';
import { json, leesBody, teamFout } from '@/lib/ondertekenen/api';
import { maakConcept } from '@/lib/ondertekenen/repo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// E-sign, teamkant (migratie 0048). De lijst en het detail lezen de pagina's zelf op de server.
//   POST /api/documenten  { sjabloon, titel, koptekst, doc, velden, klantId? } → { id, updatedAt }   (een concept)
export const POST = teamlidRoute(
  async (request, _ctx, lid) => {
    try {
      const b = await leesBody(request);
      return json(await maakConcept(lid, { ...b, klantId: isUuid(b.klantId) ? b.klantId : null }), 201);
    } catch (e) {
      return teamFout(e);
    }
  },
  { label: 'documenten' }
);
