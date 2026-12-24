import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { bucketOntbreekt, tabelOntbreekt } from '@/lib/db/ontbreekt';
import { logFout } from '@/lib/log';
import { GEEN_SLEUTEL, NIET_INGERICHT, TekenFout } from './fout';
import { canoniek } from './kern';
import { sleutelsOfNull } from './kluis';
import { ontsleutelBytes, sha256, type Sleutels } from './kluis-kern';
import type { DocumentStatus, GebeurtenisSoort, Inhoud, Waarden } from './model';

// Wat de teamkant (repo.ts) en de ontvangerkant (publiek.ts) delen: de databaserijen, het
// logboek en het openen van de versleutelde PDF. Dit bestand maakt zelf GEEN databaseclient:
// wie het gebruikt, heeft de toegang al gecontroleerd.

export const BUCKET = 'ondertekend';
const DOC = 'onderteken_documenten';
const TOEGANG = 'onderteken_toegang';
const LOG = 'onderteken_gebeurtenissen';
const SJABLOON = 'onderteken_sjablonen';
const BESTAND = 'document_bestanden';
export const TABEL = { DOC, TOEGANG, LOG, SJABLOON, BESTAND } as const;

export interface DocRij {
  id: string;
  sjabloon: string;
  titel: string;
  status: DocumentStatus;
  client_id: string | null;
  ontvanger_naam: string;
  ontvanger_email: string;
  velden: Waarden;
  inhoud: Inhoud | null;
  inhoud_sha256: string | null;
  code_vereist: boolean;
  verzonden_op: string | null;
  verloopt_op: string | null;
  bekeken_op: string | null;
  ondertekend_op: string | null;
  ingetrokken_op: string | null;
  handtekening_enc: string | null;
  bewijs_enc: string | null;
  sleutel_id: string | null;
  pdf_pad: string | null;
  pdf_sha256: string | null;
  aangemaakt_door: string | null;
  aangemaakt_op: string;
  updated_at: string;
}

export interface ToegangRij {
  document_id: string;
  token_hash: string;
  token_enc: string;
  mailbox_id: string | null;
  code_hash: string | null;
  code_verloopt_op: string | null;
  code_verzonden_op: string | null;
  code_pogingen: number;
  code_fouten: number;
}

export function dbFout(e: unknown): TekenFout {
  if (tabelOntbreekt(e)) return new TekenFout(503, NIET_INGERICHT, 'niet_ingericht');
  logFout('[ondertekenen] database', e);
  return new TekenFout(500, 'Er ging iets mis. Probeer het opnieuw.');
}

export function vereisSleutels(): Sleutels {
  const s = sleutelsOfNull();
  if (!s) throw new TekenFout(503, GEEN_SLEUTEL, 'geen_sleutel');
  return s;
}

export function inhoudHash(inhoud: Inhoud): string {
  return sha256(canoniek(inhoud));
}

/** Een regel in het logboek van het document. Best effort: het logboek blokkeert nooit de actie. */
export async function leg(
  sb: SupabaseClient,
  documentId: string,
  soort: GebeurtenisSoort,
  door: { id: string; naam: string } | null = null
): Promise<void> {
  const { error } = await sb.from(LOG).insert({ document_id: documentId, soort, door: door?.id ?? null, door_naam: door?.naam.slice(0, 200) ?? null });
  if (error) logFout(`[ondertekenen] logboek ${soort}`, error);
}

/** Haalt de ondertekende PDF op, ontsleutelt hem en controleert dat hij nog precies klopt. */
export async function openPdf(sb: SupabaseClient, doc: DocRij): Promise<Buffer> {
  if (doc.status !== 'ondertekend' || !doc.pdf_pad || !doc.pdf_sha256) throw new TekenFout(404, 'Dit document is nog niet ondertekend.');
  const sleutels = vereisSleutels();
  const { data, error } = await sb.storage.from(BUCKET).download(doc.pdf_pad);
  if (error || !data) {
    if (!bucketOntbreekt(error)) logFout('[ondertekenen] pdf ophalen', error);
    throw new TekenFout(502, 'De PDF kon niet worden opgehaald. Probeer het zo opnieuw.');
  }
  let pdf: Buffer;
  try {
    pdf = ontsleutelBytes(sleutels, Buffer.from(await data.arrayBuffer()), doc.id, 'pdf');
  } catch (e) {
    logFout('[ondertekenen] pdf ontsleutelen', e);
    throw new TekenFout(500, 'De PDF is niet te ontsleutelen. Is ONDERTEKEN_ENCRYPTION_KEY gewijzigd?');
  }
  if (sha256(pdf) !== doc.pdf_sha256) {
    logFout('[ondertekenen] pdf: controlegetal klopt niet');
    throw new TekenFout(500, 'De PDF komt niet overeen met wat er is ondertekend.');
  }
  return pdf;
}
