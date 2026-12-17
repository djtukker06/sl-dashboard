import 'server-only';
import { randomUUID } from 'node:crypto';
import type { Teamlid } from '@/lib/auth/team';
import { tabelOntbreekt } from '@/lib/db/ontbreekt';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { bewaarBeeld, haalBeeld } from './beelden';
import { leesDoc } from './doc';
import { NIET_INGERICHT_EDITOR, TekenFout } from './fout';
import { dbFout, TABEL } from './gegevens';
import { schoneRegel } from './kern';
import type { Opzet, Sjabloon, SjabloonStand } from './model';
import { leesOpzet } from './repo';
import { origineel, SJABLONEN, STANDAARD } from './sjablonen';

// Sjablonen van E-sign: de originelen uit de code, met daaroverheen wat het team heeft
// aangepast of zelf gemaakt (migratie 0049). Zonder die migratie werken de originelen gewoon.

interface Rij {
  id: string;
  naam: string;
  omschrijving: string;
  inhoud: Opzet;
  aangepast_naam: string | null;
  updated_at: string;
}

const db = (lid: Teamlid) => createServiceRoleClient(lid.bewijs);
const KOLOMMEN = 'id, naam, omschrijving, inhoud, aangepast_naam, updated_at';

const uitCode = (s: Sjabloon): SjabloonStand => ({ ...s, doc: leesDoc(s.doc)!, ingebouwd: true, aangepastOp: null, aangepastDoor: null });

function uitRij(r: Rij): SjabloonStand {
  return {
    id: r.id,
    naam: r.naam,
    omschrijving: r.omschrijving,
    titel: r.inhoud.titel,
    koptekst: r.inhoud.koptekst,
    doc: r.inhoud.doc,
    ingebouwd: origineel(r.id) !== null,
    aangepastOp: r.updated_at,
    aangepastDoor: r.aangepast_naam
  };
}

function fout(e: unknown): TekenFout {
  return tabelOntbreekt(e) ? new TekenFout(503, NIET_INGERICHT_EDITOR, 'niet_ingericht') : dbFout(e);
}

/** Alle sjablonen; het standaardsjabloon altijd eerst, eigen sjablonen op naam erachter. */
export async function sjablonenLijst(lid: Teamlid): Promise<SjabloonStand[]> {
  const { data, error } = await db(lid).from(TABEL.SJABLOON).select(KOLOMMEN).order('naam').limit(200);
  if (error && !tabelOntbreekt(error)) throw dbFout(error);
  const rijen = new Map(((data ?? []) as Rij[]).map((r) => [r.id, uitRij(r)]));
  return [...SJABLONEN.map((s) => rijen.get(s.id) ?? uitCode(s)), ...[...rijen.values()].filter((s) => !s.ingebouwd)];
}

export async function haalSjabloon(lid: Teamlid, id: string): Promise<SjabloonStand> {
  const s = (await sjablonenLijst(lid)).find((x) => x.id === id);
  if (!s) throw new TekenFout(404, 'Dit sjabloon bestaat niet (meer).', 'niet_gevonden');
  return s;
}

/** Een nieuw sjabloon begint altijd als kopie van het standaardsjabloon (of van `van`). */
export async function maakSjabloon(lid: Teamlid, van: string | null): Promise<string> {
  const bron = await haalSjabloon(lid, van ?? STANDAARD);
  const id = `eigen-${randomUUID()}`;
  const { error } = await db(lid)
    .from(TABEL.SJABLOON)
    .insert({
      id,
      naam: 'Nieuw sjabloon',
      omschrijving: '',
      inhoud: { titel: bron.titel, koptekst: bron.koptekst, doc: bron.doc },
      aangepast_door: lid.userId,
      aangepast_naam: lid.naam.slice(0, 200)
    });
  if (error) throw fout(error);
  return id;
}

export async function bewaarSjabloon(lid: Teamlid, id: string, b: Record<string, unknown>): Promise<string> {
  const huidig = await haalSjabloon(lid, id);
  const naam = schoneRegel(b.naam, 120);
  if (!naam) throw new TekenFout(400, 'Geef het sjabloon een naam.');
  // Iemand anders was eerder: niet stil overschrijven.
  if ((typeof b.updatedAt === 'string' ? b.updatedAt : null) !== huidig.aangepastOp) {
    throw new TekenFout(409, 'Dit sjabloon is intussen ergens anders gewijzigd. Ververs de pagina om die versie te zien.', 'gewijzigd');
  }
  const { data, error } = await db(lid)
    .from(TABEL.SJABLOON)
    .upsert({
      id,
      naam,
      omschrijving: schoneRegel(b.omschrijving, 300),
      inhoud: leesOpzet(b),
      aangepast_door: lid.userId,
      aangepast_naam: lid.naam.slice(0, 200)
    })
    .select('updated_at')
    .single();
  if (error) throw fout(error);
  return (data as { updated_at: string }).updated_at;
}

/** Eigen sjabloon: weg. Ingebouwd sjabloon: het origineel geldt weer. */
export async function verwijderSjabloon(lid: Teamlid, id: string): Promise<string> {
  const s = await haalSjabloon(lid, id);
  const { error } = await db(lid).from(TABEL.SJABLOON).delete().eq('id', id);
  if (error) throw fout(error);
  return s.naam;
}

// ---------- afbeeldingen (teamkant) ----------
export const bewaarTeamBeeld = (lid: Teamlid, bytes: Buffer): Promise<string> => bewaarBeeld(db(lid), bytes);
export const haalTeamBeeld = (lid: Teamlid, naam: string): Promise<Buffer> => haalBeeld(db(lid), naam);
