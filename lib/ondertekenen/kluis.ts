import 'server-only';
import { leesHoofdsleutel, leidSleutelsAf, type Sleutels } from './kluis-kern';

// De sleutel van E-sign uit de server-env:
//   ONDERTEKEN_ENCRYPTION_KEY   32 bytes, base64 — maken met:  openssl rand -base64 32
// Bewust een EIGEN sleutel zonder terugval op MAIL_ENCRYPTION_KEY: die mag je vervangen
// (dan koppel je de inboxen opnieuw), maar zonder deze sleutel zijn ondertekende documenten
// voorgoed onleesbaar. Zonder geldige sleutel werkt de module niet (fail closed).

let cache: { waarde: string; sleutels: Sleutels } | null = null;

export function sleutelsOfNull(): Sleutels | null {
  const waarde = process.env.ONDERTEKEN_ENCRYPTION_KEY ?? '';
  if (cache && cache.waarde === waarde) return cache.sleutels;
  const hoofd = leesHoofdsleutel(waarde);
  if (!hoofd) return null;
  cache = { waarde, sleutels: leidSleutelsAf(hoofd) };
  return cache.sleutels;
}
