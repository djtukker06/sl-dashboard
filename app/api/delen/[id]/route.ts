import { deelLinkRoute, json } from '@/lib/delen/api';
import { intrekken, verwijder } from '@/lib/delen/repo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Intrekken: de link gaat dicht en de versleutelde inhoud is meteen weg.
export const PATCH = deelLinkRoute(async (_request, id, lid) => {
  await intrekken(lid, id);
  return json({ ok: true });
});

// Uit het overzicht halen (een open link gaat daarbij ook dicht).
export const DELETE = deelLinkRoute(async (_request, id, lid) => {
  await verwijder(lid, id);
  return json({ ok: true });
});
