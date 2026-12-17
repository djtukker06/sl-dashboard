import { NextResponse } from 'next/server';
import { teamlidRoute } from '@/lib/auth/team';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { tabelOntbreekt } from '@/lib/db/ontbreekt';
import { isUuid } from '@/lib/boekhouding/api';
import { normaliseerDomein } from '@/lib/domeinen/kern';
import { controleerEnBewaar } from '@/lib/domeinen/check';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

// Domeincheck (migratie 0047), voor elk teamlid.
//   GET              → { domeinen: Domein[] }        (vóór 0047: { domeinen: [], migratie: false })
//   POST { domein }  → { domein }  toevoegen en meteen één keer controleren
//   DELETE ?id=…     → { ok }      niet meer in de gaten houden

const GEEN_CACHE = { 'Cache-Control': 'private, no-store' } as const;
const json = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: GEEN_CACHE });
const VELDEN = 'id, domein, status, detail, gecontroleerd_op, vrij_sinds';
const NA_0047 = 'De domeincheck werkt pas na migratie 0047: voer in Supabase supabase/UITVOEREN_0047.sql uit.';
const MAX = 50;

export const GET = teamlidRoute(async (_request, _ctx, lid) => {
  const { data, error } = await lid.sb.from('domeinen').select(VELDEN).order('domein');
  if (error) {
    if (tabelOntbreekt(error)) return json({ domeinen: [], migratie: false });
    throw error;
  }
  return json({ domeinen: data ?? [] });
}, { label: 'domeinen' });

export const POST = teamlidRoute(async (request, _ctx, lid) => {
  const body = ((await request.json().catch(() => null)) ?? {}) as { domein?: unknown };
  const domein = normaliseerDomein(body.domein);
  if (!domein) return json({ error: 'Dat is geen geldig domein (bv. voorbeeld.nl).' }, 400);
  const { count } = await lid.sb.from('domeinen').select('id', { count: 'exact', head: true });
  if ((count ?? 0) >= MAX) return json({ error: `Je kunt maximaal ${MAX} domeinen volgen.` }, 400);
  const { data, error } = await lid.sb.from('domeinen').insert({ domein, created_by: lid.userId }).select('id').single();
  if (error) {
    if (tabelOntbreekt(error)) return json({ error: NA_0047 }, 503);
    if (error.code === '23505') return json({ error: `${domein} staat al in de lijst.` }, 409);
    throw error;
  }
  // Meteen één keer controleren, zodat je direct ziet of hij bezet is.
  await controleerEnBewaar(createServiceRoleClient(lid.bewijs), [data.id]).catch(() => undefined);
  const { data: rij } = await lid.sb.from('domeinen').select(VELDEN).eq('id', data.id).single();
  return json({ domein: rij });
}, { label: 'domeinen' });

export const DELETE = teamlidRoute(async (request, _ctx, lid) => {
  const id = new URL(request.url).searchParams.get('id');
  if (!isUuid(id)) return json({ error: 'Kies een domein.' }, 400);
  const { error } = await lid.sb.from('domeinen').delete().eq('id', id);
  if (error) {
    if (tabelOntbreekt(error)) return json({ error: NA_0047 }, 503);
    throw error;
  }
  return json({ ok: true });
}, { label: 'domeinen' });
