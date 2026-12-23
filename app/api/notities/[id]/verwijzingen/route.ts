import { isUuid, teamlidRoute } from '@/lib/auth/team';
import { notitieVerwijzingen } from '@/lib/notities/repo';
import { fout, foutAntwoord, json } from '@/lib/notities/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

// GET → { notities } waarvan de tekst naar deze notitie verwijst (alleen wat jij mag zien)
export const GET = teamlidRoute(
  async (_request, ctx: Ctx, lid) => {
    const { id } = await ctx.params;
    if (!isUuid(id)) return fout(404, 'Deze notitie bestaat niet (meer).', 'niet_gevonden');
    try {
      return json({ notities: await notitieVerwijzingen(lid.sb, id.toLowerCase()) });
    } catch (e) {
      return foutAntwoord(e);
    }
  },
  { label: 'notities' }
);
