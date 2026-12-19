import { json, leesJson } from '@/lib/uitgaven/api';
import { scanAfronden } from '@/lib/uitgaven/scan-publiek';
import { scanRoute } from '@/lib/uitgaven/scan-route';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Openbaar (telefoon, zonder account; proxy.ts laat dit exacte pad door). Het token is de toegang.
// POST /api/bon-scan/<token>/klaar  { bestanden: [{ pad, naam }] } → { ok }
//   Maakt het bonnetje; daarna werkt de link niet meer en gaat de laptop verder.
export const POST = scanRoute(async (request, token) => {
  const b = await leesJson(request);
  await scanAfronden(token, b.bestanden);
  return json({ ok: true });
});
