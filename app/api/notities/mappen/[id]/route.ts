import { isUuid, teamlidRoute } from '@/lib/auth/team';
import { parseMap } from '@/lib/notities/kern';
import { mapVerwijderen, mapWijzigen } from '@/lib/notities/repo';
import { fout, foutAntwoord, json, leesBody } from '@/lib/notities/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };
const NIET_GEVONDEN = 'Deze map bestaat niet (meer).';

// PATCH  { naam, emoji?, kleur?, ouderId?, klantId?, projectId?, positie? } (alles optioneel) → { map }
// DELETE → de map weg; notities en submappen schuiven door naar de map erboven
export const PATCH = teamlidRoute(
  async (request, ctx: Ctx, lid) => {
    const { id } = await ctx.params;
    if (!isUuid(id)) return fout(404, NIET_GEVONDEN, 'niet_gevonden');
    const body = (await leesBody(request)) as Record<string, unknown> | null;
    if (!body) return fout(400, 'Ongeldige invoer.');
    const p = parseMap(body, false);
    if (!p.ok) return fout(400, p.fout);
    try {
      return json({ map: await mapWijzigen(lid.sb, id, p.waarde) });
    } catch (e) {
      return foutAntwoord(e);
    }
  },
  { label: 'notities' }
);

export const DELETE = teamlidRoute(
  async (_request, ctx: Ctx, lid) => {
    const { id } = await ctx.params;
    if (!isUuid(id)) return fout(404, NIET_GEVONDEN, 'niet_gevonden');
    try {
      await mapVerwijderen(lid.sb, id);
      return json({ ok: true });
    } catch (e) {
      return foutAntwoord(e);
    }
  },
  { label: 'notities' }
);
