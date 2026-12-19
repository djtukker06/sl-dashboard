import { json, leesBody, teamDeelRoute } from '@/lib/delen/api';
import { leesNieuweDeling } from '@/lib/delen/kern';
import { maakDeling } from '@/lib/delen/repo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Nieuwe deellink. De browser stuurt alleen versleutelde bytes en hashes
// (lib/delen/sleutel.ts); de inloggegevens, de sleutel uit de link en de code komen hier nooit.
export const POST = teamDeelRoute(async (request, lid) => {
  const id = await maakDeling(lid, leesNieuweDeling(await leesBody(request)));
  return json({ id }, 201);
});
