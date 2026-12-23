import { teamlidRoute } from '@/lib/auth/team';
import { parseBulk } from '@/lib/notities/kern';
import { notitiesActie } from '@/lib/notities/repo';
import { fout, foutAntwoord, json, leesBody } from '@/lib/notities/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Eén actie op meerdere notities (max. 200); RLS beslist per notitie.
//   POST { ids, actie: 'map', mapId | null }          { ids, actie: 'kleur', kleur | null }
//        { ids, actie: 'tagErbij' | 'tagEraf', tagId }  { ids, actie: 'vastgepind', aan }
//        { ids, actie: 'verwijderen' | 'herstellen' }
//   → { notities } zoals ze daarna zijn
export const POST = teamlidRoute(
  async (request, _ctx, lid) => {
    const body = (await leesBody(request)) as Record<string, unknown> | null;
    if (!body) return fout(400, 'Ongeldige invoer.');
    const p = parseBulk(body);
    if (!p.ok) return fout(400, p.fout);
    try {
      return json({ notities: await notitiesActie(lid.sb, p.waarde.ids, p.waarde.actie) });
    } catch (e) {
      return foutAntwoord(e);
    }
  },
  { label: 'notities' }
);
