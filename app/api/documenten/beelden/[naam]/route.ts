import { teamlidRoute } from '@/lib/auth/team';
import { teamFout } from '@/lib/ondertekenen/api';
import { beeldAntwoord } from '@/lib/ondertekenen/beelden';
import { haalTeamBeeld } from '@/lib/ondertekenen/sjabloon-repo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// GET: een screenshot uit een document of sjabloon, voor het team.
export const GET = teamlidRoute<{ params: Promise<{ naam: string }> }>(
  async (_request, ctx, lid) => {
    try {
      const { naam } = await ctx.params;
      return beeldAntwoord(naam, await haalTeamBeeld(lid, naam));
    } catch (e) {
      return teamFout(e);
    }
  },
  { label: 'documentbeelden' }
);
