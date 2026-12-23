import { teamlidRoute } from '@/lib/auth/team';
import { bronVan, fout, foutAntwoord, json, leesBody } from '@/lib/agenda/api';
import { parseWijziging } from '@/lib/planning/kern';
import { planningScherm, planningWijzigen } from '@/lib/planning/repo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// GET  /api/planning → { planning: { rijen, stroken, dicht }, projecten, taken, klanten }
// POST /api/planning { rijen?, stroken?, dicht? } met per soort { maak?, wijzig?, weg? } → { gemist }
//      Alles of niets (planning_wijzigen, migratie 0053). gemist > 0: iets was net door een ander
//      verwijderd; het scherm haalt de planning dan opnieuw op.
export const GET = teamlidRoute(
  async (_request, _ctx: unknown, lid) => {
    try {
      return json(await planningScherm(bronVan(lid)));
    } catch (e) {
      return foutAntwoord(e);
    }
  },
  { label: 'planning' }
);

export const POST = teamlidRoute(
  async (request, _ctx: unknown, lid) => {
    const p = parseWijziging(await leesBody(request));
    if (!p.ok) return fout(400, p.fout);
    try {
      return json({ gemist: await planningWijzigen(bronVan(lid), p.waarde) });
    } catch (e) {
      return foutAntwoord(e);
    }
  },
  { label: 'planning' }
);
