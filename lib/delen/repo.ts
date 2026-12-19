import 'server-only';
import type { Teamlid } from '@/lib/auth/team';
import { tabelOntbreekt } from '@/lib/db/ontbreekt';
import { logFout } from '@/lib/log';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { DeelFout, weergaveStatus, type DeelRegel, type DeelStatus, type NieuweDeling } from './kern';

// De teamkant van Wachtwoorden delen: aanmaken, overzicht, intrekken en verwijderen. Alleen na
// de teamlidcontrole (de routes en pagina's). De inhoud is in de browser versleuteld; hier
// komen alleen de versleutelde bytes en hashes langs (lib/delen/sleutel.ts).

export const NIET_INGERICHT = 'Wachtwoorden delen is nog niet ingericht: voer supabase/UITVOEREN_0051.sql uit in de SQL Editor van Supabase.';

const db = (lid: Teamlid) => createServiceRoleClient(lid.bewijs);

function dbFout(error: unknown): Error {
  if (tabelOntbreekt(error)) return new DeelFout(503, NIET_INGERICHT, 'niet_ingericht');
  const e = new Error('Databasefout');
  (e as Error & { cause?: unknown }).cause = error;
  return e;
}

interface LinkRij {
  id: string;
  naam: string;
  status: DeelStatus;
  pogingen: number;
  verloopt_op: string;
  geopend_op: string | null;
  gesloten_op: string | null;
  aangemaakt_op: string;
  aangemaakt_door: string | null;
}

export async function deelLijst(lid: Teamlid): Promise<DeelRegel[]> {
  const sb = db(lid);
  // Verlopen links meteen dichtzetten (en hun inhoud wissen); de nachtelijke taak doet het ook.
  const opruim = await sb.rpc('deel_opruimen');
  if (opruim.error) throw dbFout(opruim.error);
  const { data, error } = await sb
    .from('deel_links')
    .select('id, naam, status, pogingen, verloopt_op, geopend_op, gesloten_op, aangemaakt_op, aangemaakt_door')
    .order('aangemaakt_op', { ascending: false })
    .limit(500);
  if (error) throw dbFout(error);
  const rijen = (data ?? []) as LinkRij[];
  const ids = [...new Set(rijen.map((r) => r.aangemaakt_door).filter((x): x is string => Boolean(x)))];
  const namen = new Map<string, string>();
  if (ids.length) {
    const p = await sb.from('profiles').select('id, naam').in('id', ids);
    if (p.error) logFout('[delen] namen', p.error);
    for (const r of (p.data ?? []) as { id: string; naam: string | null }[]) if (r.naam) namen.set(r.id, r.naam);
  }
  const nu = Date.now();
  return rijen.map((r) => ({
    id: r.id,
    naam: r.naam,
    status: weergaveStatus(r, nu),
    pogingen: r.pogingen,
    verlooptOp: r.verloopt_op,
    geopendOp: r.geopend_op,
    geslotenOp: r.gesloten_op,
    aangemaaktOp: r.aangemaakt_op,
    door: r.aangemaakt_door ? (namen.get(r.aangemaakt_door) ?? null) : null
  }));
}

export async function maakDeling(lid: Teamlid, n: NieuweDeling): Promise<string> {
  const sb = db(lid);
  const nu = Date.now();
  const link = await sb
    .from('deel_links')
    .insert({
      token_hash: n.tokenHash,
      naam: n.naam,
      verloopt_op: new Date(nu + n.uren * 3_600_000).toISOString(),
      aangemaakt_op: new Date(nu).toISOString(),
      aangemaakt_door: lid.userId
    })
    .select('id')
    .single();
  if (link.error) {
    // Twee keer hetzelfde token (dubbel verstuurd formulier): niet stilletjes doorgaan.
    if ((link.error as { code?: string }).code === '23505') throw new DeelFout(409, 'Deze link bestaat al. Maak een nieuwe.', 'dubbel');
    throw dbFout(link.error);
  }
  const id = (link.data as { id: string }).id;
  const geheim = await sb.from('deel_geheimen').insert({
    link_id: id,
    versie: n.versie,
    iteraties: n.iteraties,
    salt: n.salt,
    iv: n.iv,
    data: n.data,
    toegang_hash: n.toegangHash
  });
  if (geheim.error) {
    await sb.from('deel_links').delete().eq('id', id);
    throw dbFout(geheim.error);
  }
  return id;
}

/** Intrekken: de link gaat dicht en de versleutelde inhoud is meteen weg (trigger in 0051). */
export async function intrekken(lid: Teamlid, id: string): Promise<void> {
  const { data, error } = await db(lid)
    .from('deel_links')
    .update({ status: 'ingetrokken', gesloten_op: new Date().toISOString() })
    .eq('id', id)
    .eq('status', 'open')
    .select('id');
  if (error) throw dbFout(error);
  if (!data?.length) throw new DeelFout(409, 'Deze link is al gesloten.', 'gesloten');
}

/** Uit het overzicht halen (een open link wordt daarbij ook ingetrokken: de inhoud gaat mee). */
export async function verwijder(lid: Teamlid, id: string): Promise<void> {
  const { error } = await db(lid).from('deel_links').delete().eq('id', id);
  if (error) throw dbFout(error);
}
