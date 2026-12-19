import { bkRoute, fout, isUuid, json } from '@/lib/boekhouding/api';
import { bonBetaling } from '@/lib/boekhouding/bon-betaling';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// GET /api/boekhouding/bon-betaling?uitgave=<id>
//   → { betaling: { teltNiet, viaBank, open, gekoppeld[], suggesties[] } }
//   De bankregels die dit bonnetje betaalden, of de beste kandidaten om te koppelen.
//   Zonder vinkje Boekhouding: 403 (het bonnetjespaneel laat het blok dan weg).
export const GET = bkRoute(async (request, _ctx, { repo }) => {
  const id = new URL(request.url).searchParams.get('uitgave');
  if (!isUuid(id)) return fout(400, 'Onbekend bonnetje.');
  const betaling = await bonBetaling(repo, id);
  if (!betaling) return fout(404, 'Dit bonnetje bestaat niet (meer).');
  return json({ betaling });
});
