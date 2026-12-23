import { teamlidRoute } from '@/lib/auth/team';
import { organisatieOphalen } from '@/lib/notities/repo';
import { foutAntwoord, json } from '@/lib/notities/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// GET → { organisatie: { mappen, tags } | null } (null = migratie 0052 nog niet uitgevoerd)
export const GET = teamlidRoute(
  async (_request, _ctx, lid) => {
    try {
      return json({ organisatie: await organisatieOphalen(lid.sb) });
    } catch (e) {
      return foutAntwoord(e);
    }
  },
  { label: 'notities' }
);
