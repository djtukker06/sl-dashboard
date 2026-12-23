import { teamlidRoute } from '@/lib/auth/team';
import { notitiesPrullenbak } from '@/lib/notities/repo';
import { foutAntwoord, json } from '@/lib/notities/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// GET → { notities } die zacht verwijderd zijn (gedeeld of je eigen privé). Terugzetten:
// POST /api/notities/acties { ids, actie: 'herstellen' }. Niets verdwijnt vanzelf.
export const GET = teamlidRoute(
  async (_request, _ctx, lid) => {
    try {
      return json({ notities: await notitiesPrullenbak(lid.sb) });
    } catch (e) {
      return foutAntwoord(e);
    }
  },
  { label: 'notities' }
);
