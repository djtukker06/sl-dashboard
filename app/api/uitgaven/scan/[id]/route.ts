import { fout, isUuid, json, uitgavenRoute } from '@/lib/uitgaven/api';
import { annuleerScan, scanStatusVan } from '@/lib/uitgaven/scan-team';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

// GET /api/uitgaven/scan/<id> → { status: 'wacht'|'klaar'|'geannuleerd'|'verlopen', uitgaveId, fotos }
//   Alleen je eigen scans (RLS). Bij 'klaar' staat het bonnetje er (concept, nog niet uitgelezen).
export const GET = uitgavenRoute(async (_request, ctx: Ctx, sb) => {
  const { id } = await ctx.params;
  if (!isUuid(id)) return fout(404, 'Deze scan bestaat niet (meer).');
  return json(await scanStatusVan(sb, id));
});

// DELETE /api/uitgaven/scan/<id> → { ok }   Venster gesloten: de link werkt niet meer.
export const DELETE = uitgavenRoute(async (_request, ctx: Ctx, sb) => {
  const { id } = await ctx.params;
  if (!isUuid(id)) return fout(404, 'Deze scan bestaat niet (meer).');
  await annuleerScan(sb, id);
  return json({ ok: true });
});
