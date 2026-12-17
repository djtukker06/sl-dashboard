import { documentRoute, json } from '@/lib/ondertekenen/api';
import { ondertekenLink } from '@/lib/ondertekenen/repo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// POST (geen GET: het ophalen komt in het logboek): de persoonlijke link, om zelf te delen.
export const POST = documentRoute(async (_request, id, lid) => json({ url: await ondertekenLink(lid, id) }));
