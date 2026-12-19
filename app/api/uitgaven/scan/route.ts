import { json, uitgavenRoute } from '@/lib/uitgaven/api';
import { maakScan } from '@/lib/uitgaven/scan-team';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// POST /api/uitgaven/scan → { id, url, verlooptOp }
//   Een eenmalige link (15 min) om met de telefoon een bonnetje te fotograferen; de laptop toont
//   hem als QR-code en vraagt daarna GET /api/uitgaven/scan/<id> tot de foto er is.
export const POST = uitgavenRoute(async (request, _ctx, sb, lid) => json(await maakScan(sb, lid.userId, request.url), 201));
