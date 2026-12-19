import { json, leesJson } from '@/lib/uitgaven/api';
import { scanUploadDoel } from '@/lib/uitgaven/scan-publiek';
import { scanRoute } from '@/lib/uitgaven/scan-route';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Openbaar (telefoon, zonder account; proxy.ts laat dit exacte pad door). Het token is de toegang.
// POST /api/bon-scan/<token>/upload-url  { naam, type, grootte } → { pad, signedUrl }
export const POST = scanRoute(async (request, token) => json(await scanUploadDoel(token, await leesJson(request))));
