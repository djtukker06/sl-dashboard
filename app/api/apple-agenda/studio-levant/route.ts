import { after } from 'next/server';
import { teamlidRoute } from '@/lib/auth/team';
import { leesBody } from '@/lib/agenda/api';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { slStatus, syncSlAgenda, zetSlAan } from '@/lib/apple-agenda/sl-sync';
import { appleFoutAntwoord, fout, json } from '@/lib/apple-agenda/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// De agenda "Studio Levant" in je iCloud (migratie 0046, lib/apple-agenda/sl-sync.ts).
//   GET    → { studioLevant: SlStatus | null }  (null = geen Apple ID gekoppeld of 0046 ontbreekt)
//   POST   → nu bijwerken (wacht erop) → { studioLevant }
//   PATCH  { aan: boolean } → aan- of uitzetten (uit = de agenda gaat ook uit iCloud) → { studioLevant }

export const GET = teamlidRoute(async (_request, _ctx, lid) => {
  return json({ studioLevant: await slStatus(createServiceRoleClient(lid.bewijs), lid.userId) });
}, { label: 'apple-agenda' });

export const POST = teamlidRoute(async (_request, _ctx, lid) => {
  const service = createServiceRoleClient(lid.bewijs);
  try {
    await syncSlAgenda(service, lid.userId);
    return json({ studioLevant: await slStatus(service, lid.userId) });
  } catch (e) {
    return appleFoutAntwoord(e);
  }
}, { label: 'apple-agenda' });

export const PATCH = teamlidRoute(async (request, _ctx, lid) => {
  const body = await leesBody<{ aan?: unknown }>(request);
  if (typeof body?.aan !== 'boolean') return fout(400, 'Ongeldige invoer.');
  const service = createServiceRoleClient(lid.bewijs);
  try {
    await zetSlAan(service, lid.userId, body.aan);
    if (body.aan) after(() => syncSlAgenda(service, lid.userId).then(() => undefined));
    return json({ studioLevant: await slStatus(service, lid.userId) });
  } catch (e) {
    return appleFoutAntwoord(e);
  }
}, { label: 'apple-agenda' });
