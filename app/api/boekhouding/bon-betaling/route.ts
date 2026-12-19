import { bkRoute, fout, isUuid, json } from '@/lib/boekhouding/api';
import { bonBetaling, type BonOverride } from '@/lib/boekhouding/bon-betaling';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// GET /api/boekhouding/bon-betaling?uitgave=<id>[&totaal=12.50&datum=YYYY-MM-DD&leverancier=…&betaaldVia=…&factuurnummer=…]
//   → { betaling: { teltNiet, concept, viaBank, open, gekoppeld[], suggesties[], kandidaten[], dubbel[] } }
//   Staat dit bonnetje al als bankregel in de boekhouding (dan koppelen in plaats van dubbel
//   boeken)? De optionele velden zijn de nog niet opgeslagen waarden uit het formulier.
//   Zonder vinkje Boekhouding: 403 (het bonnetjespaneel laat het blok dan weg).
export const GET = bkRoute(async (request, _ctx, { repo }) => {
  const sp = new URL(request.url).searchParams;
  const id = sp.get('uitgave');
  if (!isUuid(id)) return fout(400, 'Onbekend bonnetje.');
  const override: BonOverride = {};
  for (const k of ['totaal', 'datum', 'leverancier', 'betaaldVia', 'factuurnummer'] as const) {
    const v = sp.get(k);
    if (v !== null) override[k] = v.slice(0, 200);
  }
  const betaling = await bonBetaling(repo, id, override);
  if (!betaling) return fout(404, 'Dit bonnetje bestaat niet (meer).');
  return json({ betaling });
});
