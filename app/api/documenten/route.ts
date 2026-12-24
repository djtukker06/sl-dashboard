import { isUuid, teamlidRoute } from '@/lib/auth/team';
import { json, leesBody, teamFout } from '@/lib/ondertekenen/api';
import { koppelAanMap, mapVoor } from '@/lib/ondertekenen/in-bestanden';
import type { Plek } from '@/lib/ondertekenen/model';
import { maakConcept } from '@/lib/ondertekenen/repo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// E-sign, teamkant (migratie 0048). De lijst en het detail lezen de pagina's zelf op de server.
//   POST /api/documenten  { sjabloon, titel, koptekst, doc, velden, klantId?, plek? } → { id, updatedAt }   (een concept)
// plek = gemaakt in Bestanden: { map } of { klant } of { project } (migratie 0054).
export const POST = teamlidRoute(
  async (request, _ctx, lid) => {
    try {
      const b = await leesBody(request);
      // Eerst de map: bestaat die niet, dan ontstaat er ook geen los document.
      const mapId = b.plek && typeof b.plek === 'object' ? await mapVoor(lid, b.plek as Plek) : null;
      const bewaard = await maakConcept(lid, { ...b, klantId: isUuid(b.klantId) ? b.klantId : null });
      if (mapId) await koppelAanMap(lid, bewaard.id, mapId);
      return json(bewaard, 201);
    } catch (e) {
      return teamFout(e);
    }
  },
  { label: 'documenten' }
);
