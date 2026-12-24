import { documentRoute, json } from '@/lib/ondertekenen/api';
import { zetInBestanden } from '@/lib/ondertekenen/in-bestanden';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// POST: de PDF van een document dat in Bestanden is gemaakt (bij)werken in Google Drive.
// Is de PDF al bij, dan gebeurt er niets.
export const POST = documentRoute(async (_request, id, lid) => json(await zetInBestanden(lid, id)));
