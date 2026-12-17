import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { bucketOntbreekt } from '@/lib/db/ontbreekt';
import { logFout } from '@/lib/log';
import { BEELDNAAM } from './doc';
import { NIET_INGERICHT_EDITOR, TekenFout } from './fout';
import { sha256 } from './kluis-kern';

// De afbeeldingen in documenten (migratie 0049), in de privé-bucket "documentbeelden". Een
// bestand heet naar de sha256 van zijn bytes. Zo ligt bij versturen ook het beeld vast: een
// ander plaatje heeft een andere naam, en bij het ophalen wordt het controlegetal nagerekend.
// Wie ophaalt, heeft de toegang al gecontroleerd (teamroute, of het token van de ontvanger).

export const BEELD_BUCKET = 'documentbeelden';
export const BEELD_MAX = 3 * 1024 * 1024;
/** Samen in één document: de PDF moet nog per e-mail weg kunnen. */
const TOTAAL_MAX = 10 * 1024 * 1024;

const SOORT = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' } as const;

function soortVan(b: Buffer): keyof typeof SOORT | null {
  if (b.length > 12 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (b.length > 24 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (b.length > 16 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  return null;
}

export const beeldSoort = (naam: string): string => SOORT[naam.split('.')[1] as keyof typeof SOORT];

export async function bewaarBeeld(sb: SupabaseClient, bytes: Buffer): Promise<string> {
  if (bytes.length > BEELD_MAX) throw new TekenFout(413, 'Deze afbeelding is te groot (maximaal 3 MB).');
  const soort = soortVan(bytes);
  if (!soort) throw new TekenFout(400, 'Kies een afbeelding (JPG, PNG of WebP).');
  const naam = `${sha256(bytes)}.${soort}`;
  // Bestaat hij al, dan is het per definitie hetzelfde bestand.
  const { error } = await sb.storage.from(BEELD_BUCKET).upload(naam, bytes, { contentType: SOORT[soort], upsert: true });
  if (error) {
    if (bucketOntbreekt(error)) throw new TekenFout(503, NIET_INGERICHT_EDITOR, 'niet_ingericht');
    logFout('[ondertekenen] beeld opslaan', error);
    throw new TekenFout(502, 'De afbeelding kon niet worden opgeslagen. Probeer het opnieuw.');
  }
  return naam;
}

export async function haalBeeld(sb: SupabaseClient, naam: string): Promise<Buffer> {
  if (!BEELDNAAM.test(naam)) throw new TekenFout(404, 'Deze afbeelding bestaat niet.', 'niet_gevonden');
  const { data, error } = await sb.storage.from(BEELD_BUCKET).download(naam);
  if (error || !data) throw new TekenFout(404, 'Deze afbeelding bestaat niet (meer).', 'niet_gevonden');
  const bytes = Buffer.from(await data.arrayBuffer());
  if (sha256(bytes) !== naam.split('.')[0]) {
    logFout('[ondertekenen] beeld: controlegetal klopt niet');
    throw new TekenFout(500, 'Een afbeelding in dit document is beschadigd.', 'integriteit');
  }
  return bytes;
}

/** Alle afbeeldingen van een document als data-URI, voor de PDF. */
export async function beeldenVoorPdf(sb: SupabaseClient, namen: string[]): Promise<Map<string, string>> {
  const uit = new Map<string, string>();
  let totaal = 0;
  for (let i = 0; i < namen.length; i += 6) {
    const deel = await Promise.all(namen.slice(i, i + 6).map(async (n) => [n, await haalBeeld(sb, n)] as const));
    for (const [naam, b] of deel) {
      totaal += b.length;
      if (totaal > TOTAAL_MAX) throw new TekenFout(413, 'De afbeeldingen in dit document zijn samen te groot (maximaal 10 MB). Haal er een paar weg of gebruik kleinere.');
      uit.set(naam, `data:${beeldSoort(naam)};base64,${b.toString('base64')}`);
    }
  }
  return uit;
}

export function beeldAntwoord(naam: string, b: Buffer): Response {
  return new Response(new Uint8Array(b), {
    headers: {
      'Content-Type': beeldSoort(naam),
      'Content-Length': String(b.length),
      // De naam is het controlegetal van de inhoud: verandert dus nooit.
      'Cache-Control': 'private, max-age=31536000, immutable',
      'Content-Security-Policy': "default-src 'none'",
      'X-Content-Type-Options': 'nosniff'
    }
  });
}
