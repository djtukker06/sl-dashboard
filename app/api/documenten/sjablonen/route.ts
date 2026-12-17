import { logAudit } from '@/lib/audit';
import { teamlidRoute } from '@/lib/auth/team';
import { json, leesBody, teamFout } from '@/lib/ondertekenen/api';
import { maakSjabloon } from '@/lib/ondertekenen/sjabloon-repo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// POST /api/documenten/sjablonen  { van? } → { id }   een kopie van het standaardsjabloon (of van `van`)
export const POST = teamlidRoute(
  async (request, _ctx, lid) => {
    try {
      const b = await leesBody(request);
      const id = await maakSjabloon(lid, typeof b.van === 'string' ? b.van : null);
      await logAudit('document_sjabloon_gemaakt', { lid, doel: id }, request);
      return json({ id }, 201);
    } catch (e) {
      return teamFout(e);
    }
  },
  { label: 'sjablonen' }
);
