import { teamlidRoute } from '@/lib/auth/team';
import { parseTag } from '@/lib/notities/kern';
import { tagMaken } from '@/lib/notities/repo';
import { fout, foutAntwoord, json, leesBody } from '@/lib/notities/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// POST { naam, kleur? } → { tag }
export const POST = teamlidRoute(
  async (request, _ctx, lid) => {
    const body = (await leesBody(request)) as Record<string, unknown> | null;
    if (!body) return fout(400, 'Ongeldige invoer.');
    const p = parseTag(body, true);
    if (!p.ok) return fout(400, p.fout);
    try {
      return json({ tag: await tagMaken(lid.sb, p.waarde) }, 201);
    } catch (e) {
      return foutAntwoord(e);
    }
  },
  { label: 'notities' }
);
