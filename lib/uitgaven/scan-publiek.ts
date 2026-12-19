import 'server-only';
import { createHash, randomUUID } from 'node:crypto';
import { systeemClient } from '@/lib/supabase/systeem';
import { tabelOntbreekt } from '@/lib/db/ontbreekt';
import { logFout } from '@/lib/log';
import { UitgavenFout } from './api';
import { isBestandsType, MAX_BESTAND_BYTES, schoon, typeUitNaam } from './model';
import { BUCKET, isPadVan, nieuwPad } from './opslag';
import { heeftSoortKolom, kolomOntbreekt } from './repo';
import { MAX_SCAN_FOTOS, MAX_SCAN_POGINGEN, SCAN_TOKEN } from './scan-kern';

// De telefoonkant van "bonnetje fotograferen met de telefoon" (/bon/<token> en
// /api/bon-scan/<token>/*). Geen account: het geheime token uit de QR-code (256 bits, 15 min
// geldig, één keer te gebruiken) is de toegang. Dit is het ENIGE bestand met
// systeemClient('bonscan'); elke functie begint met zoek(token) en doet zonder geldig token niets.
// De telefoon kan alleen foto's toevoegen aan het ene nieuwe bonnetje van die scan; lezen kan hij
// niets.

const db = () => systeemClient('bonscan');
const hash = (token: string) => createHash('sha256').update(token, 'utf8').digest('hex');

interface ScanRij {
  id: string;
  created_by: string;
  expense_id: string | null;
  status: string;
  file_count: number;
  expires_at: string;
}

export type ScanStand = { soort: 'open'; fotos: number } | { soort: 'klaar' } | { soort: 'ongeldig' };

/** De scan bij dit token, alleen als hij nog wacht, niet verlopen is en het teamlid actief is. */
async function zoek(token: string): Promise<ScanRij | null> {
  if (!SCAN_TOKEN.test(token)) return null;
  const { data, error } = await db()
    .from('expense_scans')
    .select('id, created_by, expense_id, status, file_count, expires_at')
    .eq('token_hash', hash(token))
    .maybeSingle();
  if (error) {
    if (tabelOntbreekt(error)) return null;
    throw error;
  }
  const scan = data as ScanRij | null;
  if (!scan) return null;
  if (scan.status === 'klaar') return scan;
  if (scan.status !== 'wacht' || Date.parse(scan.expires_at) <= Date.now()) return null;
  const { data: lid, error: lidFout } = await db().from('team_members').select('actief').eq('user_id', scan.created_by).maybeSingle();
  if (lidFout) throw lidFout;
  return (lid as { actief?: boolean } | null)?.actief ? scan : null;
}

async function moetOpen(token: string): Promise<ScanRij> {
  const scan = await zoek(token);
  if (!scan) throw new UitgavenFout(404, 'Deze link is verlopen of al gebruikt. Maak op de laptop een nieuwe QR-code.', 'ongeldig');
  if (scan.status === 'klaar') throw new UitgavenFout(409, 'Deze foto is al verstuurd. Ga verder op je laptop.', 'klaar');
  return scan;
}

/** Wat de telefoonpagina laat zien (zonder iets prijs te geven over het bonnetje). */
export async function scanStand(token: string): Promise<ScanStand> {
  const scan = await zoek(token);
  if (!scan) return { soort: 'ongeldig' };
  return scan.status === 'klaar' ? { soort: 'klaar' } : { soort: 'open', fotos: scan.file_count };
}

/**
 * Stap 1 per foto: een signed upload-URL in de map van het (nog te maken) bonnetje. Het id van
 * het bonnetje ligt vast bij de eerste foto; na MAX_SCAN_POGINGEN houdt het op (versturen
 * neemt er maximaal MAX_SCAN_FOTOS mee).
 */
export async function scanUploadDoel(token: string, b: { naam?: unknown; type?: unknown; grootte?: unknown }): Promise<{ pad: string; signedUrl: string }> {
  const scan = await moetOpen(token);
  const type = String(b.type || '');
  if (!isBestandsType(type) || type === 'application/pdf') throw new UitgavenFout(400, 'Alleen foto’s (jpg, png, webp, heic).');
  const grootte = Number(b.grootte);
  if (Number.isFinite(grootte) && grootte > MAX_BESTAND_BYTES) throw new UitgavenFout(400, 'Deze foto is te groot (max. 25 MB).');
  if (scan.file_count >= MAX_SCAN_POGINGEN) throw new UitgavenFout(400, 'Te veel pogingen met deze link. Maak op de laptop een nieuwe QR-code.');

  // Teller ophogen met een voorwaarde op de oude waarde (twee gelijktijdige verzoeken: één wint).
  const expenseId = scan.expense_id ?? randomUUID();
  const { data, error } = await db()
    .from('expense_scans')
    .update({ file_count: scan.file_count + 1, expense_id: expenseId })
    .eq('id', scan.id)
    .eq('status', 'wacht')
    .eq('file_count', scan.file_count)
    .select('id');
  if (error) throw error;
  if (!data?.length) throw new UitgavenFout(409, 'Even geduld: de vorige foto wordt nog verwerkt. Probeer het opnieuw.');

  const pad = nieuwPad(expenseId, String(b.naam || 'bonnetje'), type);
  const { data: url, error: urlFout } = await db().storage.from(BUCKET).createSignedUploadUrl(pad);
  if (urlFout || !url?.signedUrl) {
    logFout('[bon-scan] upload-url', urlFout);
    throw new UitgavenFout(500, 'Kon de upload niet voorbereiden.');
  }
  return { pad, signedUrl: url.signedUrl };
}

async function grootteVan(pad: string): Promise<number | null> {
  const map = pad.slice(0, pad.lastIndexOf('/'));
  const naam = pad.slice(pad.lastIndexOf('/') + 1);
  const { data, error } = await db().storage.from(BUCKET).list(map, { search: naam, limit: 10 });
  if (error) throw error;
  const hit = (data ?? []).find((o) => o.name === naam);
  if (!hit) return null;
  const size = (hit.metadata as { size?: number } | null)?.size;
  return typeof size === 'number' ? size : 0;
}

/**
 * Stap 2: "Versturen". Maakt het bonnetje (concept, van wie de QR-code maakte) met de geüploade
 * foto's en zet de scan op klaar; daarna werkt de link niet meer. Het uitlezen doet de laptop.
 */
export async function scanAfronden(token: string, bestanden: unknown): Promise<void> {
  const scan = await moetOpen(token);
  const id = scan.expense_id;
  const lijst = Array.isArray(bestanden) ? bestanden.slice(0, MAX_SCAN_FOTOS) : [];
  if (!id || !lijst.length) throw new UitgavenFout(400, 'Maak eerst een foto.');

  const rijen: { expense_id: string; storage_path: string; file_name: string; mime_type: string; size_bytes: number }[] = [];
  for (const x of lijst) {
    const b = (x ?? {}) as { pad?: unknown; naam?: unknown };
    if (!isPadVan(id, b.pad)) throw new UitgavenFout(400, 'Ongeldig bestand.');
    const type = typeUitNaam(b.pad);
    if (!type || type === 'application/pdf') throw new UitgavenFout(400, 'Ongeldig bestand.');
    const bytes = await grootteVan(b.pad);
    if (bytes === null) throw new UitgavenFout(400, 'Een foto is niet (volledig) geüpload. Probeer het opnieuw.');
    if (bytes > MAX_BESTAND_BYTES) throw new UitgavenFout(400, 'Deze foto is te groot (max. 25 MB).');
    rijen.push({ expense_id: id, storage_path: b.pad, file_name: schoon(b.naam, 200) || b.pad.split('/').pop() || 'bonnetje', mime_type: type, size_bytes: bytes });
  }

  // Eerst de scan "claimen" (wacht → klaar), zodat twee keer versturen maar één bonnetje geeft.
  const { data: geclaimd, error: claimFout } = await db()
    .from('expense_scans')
    .update({ status: 'klaar', done_at: new Date().toISOString() })
    .eq('id', scan.id)
    .eq('status', 'wacht')
    .select('id');
  if (claimFout) throw claimFout;
  if (!geclaimd?.length) throw new UitgavenFout(409, 'Deze foto is al verstuurd. Ga verder op je laptop.', 'klaar');

  try {
    const basis: Record<string, unknown> = { id, source: 'upload', created_by: scan.created_by };
    let nieuw = await db()
      .from('expenses')
      .upsert(heeftSoortKolom() ? { ...basis, soort: 'bonnetje' } : basis, { onConflict: 'id', ignoreDuplicates: true });
    if (nieuw.error && kolomOntbreekt(nieuw.error)) nieuw = await db().from('expenses').upsert(basis, { onConflict: 'id', ignoreDuplicates: true });
    if (nieuw.error) throw nieuw.error;
    const { error } = await db().from('expense_files').upsert(rijen, { onConflict: 'storage_path', ignoreDuplicates: true });
    if (error) throw error;
  } catch (e) {
    // Terug naar "wacht", zodat de telefoon het opnieuw kan proberen.
    await db().from('expense_scans').update({ status: 'wacht', done_at: null }).eq('id', scan.id);
    throw e;
  }
}
