import 'server-only';
import { createHash } from 'node:crypto';
import { clientIp, hashKort } from '@/lib/auth/hash';
import { controleerLimieten, registreerPoging } from '@/lib/auth/inlogpogingen';
import { tabelOntbreekt } from '@/lib/db/ontbreekt';
import { systeemClient } from '@/lib/supabase/systeem';
import { DeelFout, MAX_POGINGEN } from './kern';

// De klantkant van Wachtwoorden delen (/veilig/<token>, /api/veilig/<token>/openen). Geen
// account: het token uit de link is de toegang, en openen vraagt daarnaast de "toegang" die de
// browser uit de sleutel (achter de #) en de code afleidt. Dit is het ENIGE bestand met
// systeemClient('delen'), en het leest alleen op de SHA-256 van het token.

export const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
const db = () => systeemClient('delen');

/** Foute codes per IP-adres per uur, over alle links samen. */
const FOUT_PER_IP = 20;

export type VeiligStand =
  | { soort: 'onbekend' | 'geopend' | 'verlopen' | 'ingetrokken' | 'geblokkeerd' | 'storing' }
  | { soort: 'open'; salt: string; iteraties: number; verlooptOp: string; pogingenOver: number };

export async function veiligStand(token: string): Promise<VeiligStand> {
  if (!TOKEN.test(token)) return { soort: 'onbekend' };
  const { data, error } = await db()
    .from('deel_links')
    .select('id, status, pogingen, verloopt_op, geheim:deel_geheimen(salt, iteraties)')
    .eq('token_hash', sha256(token))
    .maybeSingle();
  if (error) {
    if (tabelOntbreekt(error)) return { soort: 'onbekend' };
    throw error;
  }
  if (!data) return { soort: 'onbekend' };
  const r = data as unknown as { status: string; pogingen: number; verloopt_op: string; geheim: { salt: string; iteraties: number } | null };
  if (r.status === 'open' && Date.parse(r.verloopt_op) <= Date.now()) return { soort: 'verlopen' };
  if (r.status !== 'open') return { soort: r.status as 'geopend' | 'verlopen' | 'ingetrokken' | 'geblokkeerd' };
  if (!r.geheim) return { soort: 'geblokkeerd' };
  return { soort: 'open', salt: r.geheim.salt, iteraties: r.geheim.iteraties, verlooptOp: r.verloopt_op, pogingenOver: MAX_POGINGEN - r.pogingen };
}

const GESLOTEN: Record<string, DeelFout> = {
  onbekend: new DeelFout(404, 'Deze link is niet geldig.', 'onbekend'),
  geopend: new DeelFout(410, 'Deze link is al geopend. De gegevens zijn daarna meteen verwijderd.', 'geopend'),
  verlopen: new DeelFout(410, 'Deze link is verlopen. De gegevens zijn verwijderd.', 'verlopen'),
  ingetrokken: new DeelFout(410, 'Deze link is ingetrokken door Studio Levant.', 'ingetrokken'),
  geblokkeerd: new DeelFout(423, 'Er is te vaak een onjuiste code ingevuld. De gegevens zijn verwijderd; vraag Studio Levant om een nieuwe link.', 'geblokkeerd')
};

/** Controleert de toegang en geeft één keer de versleutelde inhoud. */
export async function openen(token: string, invoer: unknown, headers: Headers): Promise<{ iv: string; data: string }> {
  if (!TOKEN.test(token)) throw GESLOTEN.onbekend;
  const toegang = typeof invoer === 'string' ? invoer : '';
  if (!TOKEN.test(toegang)) throw new DeelFout(400, 'Vul de code in.', 'code');

  const limiet = { sleutel: `v:${hashKort('ip', clientIp(headers))}`, max: FOUT_PER_IP, vensterMs: 60 * 60_000 };
  if ((await controleerLimieten([limiet])).geblokkeerd) {
    throw new DeelFout(429, 'Er zijn te veel onjuiste codes ingevuld. Probeer het over een uur opnieuw.', 'te_vaak');
  }

  const { data, error } = await db().rpc('deel_openen', { p_token_hash: sha256(token), p_toegang_hash: sha256(toegang) });
  if (error) {
    if (tabelOntbreekt(error)) throw GESLOTEN.onbekend;
    throw error;
  }
  const u = data as { uitkomst: string; over?: number; iv?: string; data?: string };
  if (u.uitkomst === 'goed' && u.iv && u.data) return { iv: u.iv, data: u.data };
  if (u.uitkomst === 'fout') {
    await registreerPoging([limiet.sleutel], false);
    const over = u.over ?? 0;
    throw new DeelFout(400, `Deze code klopt niet. Je kunt het nog ${over} keer proberen; daarna worden de gegevens verwijderd.`, 'code_fout');
  }
  if (u.uitkomst === 'geblokkeerd') await registreerPoging([limiet.sleutel], false);
  throw GESLOTEN[u.uitkomst] ?? GESLOTEN.onbekend;
}
