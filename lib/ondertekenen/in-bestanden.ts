import 'server-only';
import { isUuid, type Teamlid } from '@/lib/auth/team';
import { tabelOntbreekt } from '@/lib/db/ontbreekt';
import { doelMap } from '@/lib/drive/bestanden';
import { DriveFout } from '@/lib/drive/kern';
import { verbind, type Verbinding } from '@/lib/drive/koppeling';
import { binnen } from '@/lib/drive/mappen';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { NIET_INGERICHT_BESTANDEN, TekenFout } from './fout';
import { dbFout, TABEL } from './gegevens';
import type { Plek } from './model';
import { documentPdf } from './repo';

// Documenten die in Bestanden zijn gemaakt (migratie 0054). De tekst staat bij E-sign, de PDF in
// de gekozen map van Google Drive. De editor bewaart de tekst tijdens het typen; de PDF volgt
// na een rustig moment en bij het sluiten (zetInBestanden), want die maken duurt een paar tellen.

interface Rij {
  document_id: string;
  map_id: string;
  drive_file_id: string | null;
  naam: string;
  versie: string | null;
  bezig_op: string | null;
}

const KOLOMMEN = 'document_id, map_id, drive_file_id, naam, versie, bezig_op';
const db = (lid: Teamlid) => createServiceRoleClient(lid.bewijs);

function fout(e: unknown): TekenFout {
  return tabelOntbreekt(e) ? new TekenFout(503, NIET_INGERICHT_BESTANDEN, 'niet_ingericht_bestanden') : dbFout(e);
}

/** Is migratie 0054 uitgevoerd? */
export async function bestandenKlaar(lid: Teamlid): Promise<boolean> {
  const { error } = await db(lid).from(TABEL.BESTAND).select('document_id').limit(1);
  if (error && !tabelOntbreekt(error)) throw dbFout(error);
  return !error;
}

/** De map waar een nieuw document in komt; die van een klant of project wordt zo nodig gemaakt. */
export async function mapVoor(lid: Teamlid, plek: Plek): Promise<string> {
  if (!(await bestandenKlaar(lid))) throw new TekenFout(503, NIET_INGERICHT_BESTANDEN, 'niet_ingericht_bestanden');
  const { mapId } = await doelMap(await verbind(lid.bewijs), plek, true, isUuid);
  if (!mapId) throw new DriveFout('niet_gevonden', 'Deze map bestaat niet (meer).');
  return mapId;
}

export async function koppelAanMap(lid: Teamlid, documentId: string, mapId: string): Promise<void> {
  const { error } = await db(lid).from(TABEL.BESTAND).insert({ document_id: documentId, map_id: mapId });
  if (error) throw fout(error);
}

/** De map van een document in Bestanden; null = dit is een gewoon E-sign-document. */
export async function mapVan(lid: Teamlid, documentId: string): Promise<string | null> {
  const { data, error } = await db(lid).from(TABEL.BESTAND).select('map_id').eq('document_id', documentId).maybeSingle();
  if (error) {
    if (tabelOntbreekt(error)) return null;
    throw dbFout(error);
  }
  return (data as { map_id: string } | null)?.map_id ?? null;
}

/** Zet de PDF in Drive, of vervangt hem als de tekst sindsdien is gewijzigd. */
export async function zetInBestanden(lid: Teamlid, id: string): Promise<{ bijgewerkt: boolean }> {
  const sb = db(lid);
  const [r, d] = await Promise.all([
    sb.from(TABEL.BESTAND).select(KOLOMMEN).eq('document_id', id).maybeSingle(),
    sb.from(TABEL.DOC).select('status, updated_at, client_id').eq('id', id).maybeSingle()
  ]);
  if (r.error) throw fout(r.error);
  if (d.error) throw dbFout(d.error);
  const rij = r.data as Rij | null;
  const doc = d.data as { status: string; updated_at: string; client_id: string | null } | null;
  if (!rij || !doc) throw new TekenFout(404, 'Dit document staat niet in Bestanden.', 'niet_gevonden');
  // Verstuurd ter ondertekening: de tekst ligt vast en de PDF is al bij.
  if (doc.status !== 'concept' && rij.drive_file_id) return { bijgewerkt: false };

  const v = await verbind(lid.bewijs);
  const huidig = rij.drive_file_id ? await bestaat(v, rij.drive_file_id) : null;
  if (huidig && rij.versie === doc.updated_at) return { bijgewerkt: false };

  // Eén tegelijk: alleen wie `bezig_op` als eerste verzet, mag door. Na een minuut telt een
  // eerdere poging als afgebroken.
  const bezig = new TekenFout(409, 'De PDF wordt al bijgewerkt. Probeer het over een paar tellen opnieuw.', 'bezig');
  if (rij.bezig_op && Date.now() - Date.parse(rij.bezig_op) < 60_000) throw bezig;
  const zet = sb.from(TABEL.BESTAND).update({ bezig_op: new Date().toISOString() }).eq('document_id', id);
  const claim = await (rij.bezig_op ? zet.eq('bezig_op', rij.bezig_op) : zet.is('bezig_op', null)).select('document_id');
  if (claim.error) throw dbFout(claim.error);
  if (!claim.data?.length) throw bezig;

  try {
    const { pdf, naam } = await documentPdf(lid, id);
    // Zelf hernoemd in Bestanden of in Drive? Dan blijft die naam.
    const bestandsnaam = huidig && huidig.naam !== rij.naam ? huidig.naam : naam;
    const inhoud = new Uint8Array(pdf);
    let bestand;
    if (huidig) bestand = await v.client.upload({ id: rij.drive_file_id!, naam: bestandsnaam, mime: 'application/pdf', inhoud });
    else {
      await binnen(v, rij.map_id);
      bestand = await v.client.upload({ ouderId: rij.map_id, naam: bestandsnaam, mime: 'application/pdf', inhoud });
      // Zoals bij uploaden: wie het maakte, voor "door <naam>" in de lijst.
      const { error } = await v.service
        .from('drive_bestanden')
        .upsert({ drive_file_id: bestand.id, naam: bestandsnaam.slice(0, 500), geupload_door: lid.userId, client_id: doc.client_id }, { onConflict: 'drive_file_id' });
      if (error) console.warn('[documenten] maker vastleggen', error.code ?? '', error.message);
    }
    const { error } = await sb.from(TABEL.BESTAND).update({ drive_file_id: bestand.id, naam, versie: doc.updated_at, bezig_op: null }).eq('document_id', id);
    if (error) throw dbFout(error);
    return { bijgewerkt: true };
  } catch (e) {
    await sb.from(TABEL.BESTAND).update({ bezig_op: null }).eq('document_id', id);
    throw e;
  }
}

/** Het bestand in Drive, of null als het weg is of in de prullenbak ligt. */
async function bestaat(v: Verbinding, id: string): Promise<{ naam: string } | null> {
  try {
    const b = await v.client.bestand(id, 'id,name,trashed');
    return b.trashed ? null : { naam: b.name };
  } catch (e) {
    if (e instanceof DriveFout && e.code === 'niet_gevonden') return null;
    throw e;
  }
}
