import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes, timingSafeEqual } from 'node:crypto';

// De kern van de versleuteling van E-sign, zonder env of '@/'-imports (zodat
// scripts/test-ondertekenen.mjs dit los kan testen). De server-kant staat in kluis.ts.
//
// Uit de hoofdsleutel (ONDERTEKEN_ENCRYPTION_KEY, 32 bytes) komen met HKDF aparte sleutels
// per doel: gegevens, de e-mailcode en de ondertekensessie. Versleutelen is AES-256-GCM met
// een willekeurige iv per keer en het document + onderdeel als AAD: een ciphertext die naar
// een ander document of veld wordt gekopieerd, is daar onbruikbaar, en elke wijziging valt op.
//
//   tekst:  "v1:<base64(iv ‖ tag ‖ ciphertext)>"   (kolommen *_enc)
//   bytes:  "SLTEKEN1" ‖ iv ‖ tag ‖ ciphertext     (de PDF in Storage)

export interface Sleutels {
  data: Buffer;
  code: Buffer;
  sessie: Buffer;
  /** Herkenning van de gebruikte sleutel (nooit de sleutel zelf). */
  id: string;
}

const IV = 12;
const TAG = 16;
const MAGIE = Buffer.from('SLTEKEN1', 'ascii');

export function leesHoofdsleutel(waarde: string | undefined | null): Buffer | null {
  const s = (waarde ?? '').trim();
  if (!/^[A-Za-z0-9+/_-]+={0,2}$/.test(s)) return null;
  const k = Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
  return k.length === 32 ? k : null;
}

export function leidSleutelsAf(hoofd: Buffer): Sleutels {
  if (hoofd.length !== 32) throw new Error('Ongeldige sleutel.');
  const af = (doel: string) => Buffer.from(hkdfSync('sha256', hoofd, 'studio-levant', `sl-ondertekenen-v1:${doel}`, 32));
  return { data: af('data'), code: af('code'), sessie: af('sessie'), id: af('id').toString('hex').slice(0, 16) };
}

function aad(documentId: string, onderdeel: string): Buffer {
  if (!documentId || !onderdeel) throw new Error('AAD ontbreekt.');
  return Buffer.from(`ondertekenen:${documentId}:${onderdeel}`, 'utf8');
}

function dicht(sleutel: Buffer, inhoud: Buffer, extra: Buffer): Buffer {
  const iv = randomBytes(IV);
  const c = createCipheriv('aes-256-gcm', sleutel, iv);
  c.setAAD(extra);
  const ct = Buffer.concat([c.update(inhoud), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), ct]);
}

function open(sleutel: Buffer, pakket: Buffer, extra: Buffer): Buffer {
  if (pakket.length < IV + TAG) throw new Error('Onbekend formaat.');
  const d = createDecipheriv('aes-256-gcm', sleutel, pakket.subarray(0, IV), { authTagLength: TAG });
  d.setAAD(extra);
  d.setAuthTag(pakket.subarray(IV, IV + TAG));
  return Buffer.concat([d.update(pakket.subarray(IV + TAG)), d.final()]);
}

export function versleutelTekst(s: Sleutels, tekst: string, documentId: string, onderdeel: string): string {
  return `v1:${dicht(s.data, Buffer.from(tekst, 'utf8'), aad(documentId, onderdeel)).toString('base64')}`;
}

/** Gooit bij een ander formaat, een andere sleutel, een ander document/onderdeel of geknoei. */
export function ontsleutelTekst(s: Sleutels, waarde: string, documentId: string, onderdeel: string): string {
  const m = /^v1:([A-Za-z0-9+/]+={0,2})$/.exec(waarde);
  if (!m) throw new Error('Onbekend formaat.');
  return open(s.data, Buffer.from(m[1], 'base64'), aad(documentId, onderdeel)).toString('utf8');
}

export function versleutelBytes(s: Sleutels, inhoud: Buffer, documentId: string, onderdeel: string): Buffer {
  return Buffer.concat([MAGIE, dicht(s.data, inhoud, aad(documentId, onderdeel))]);
}

export function ontsleutelBytes(s: Sleutels, waarde: Buffer, documentId: string, onderdeel: string): Buffer {
  if (!waarde.subarray(0, MAGIE.length).equals(MAGIE)) throw new Error('Onbekend formaat.');
  return open(s.data, waarde.subarray(MAGIE.length), aad(documentId, onderdeel));
}

export function sha256(inhoud: string | Buffer): string {
  return createHash('sha256').update(inhoud).digest('hex');
}

// ---------- de link ----------
export const TOKEN = /^[A-Za-z0-9_-]{43}$/;

/** 256 bits toeval: niet te raden. In de database staat alleen de SHA-256. */
export function nieuwToken(): string {
  return randomBytes(32).toString('base64url');
}

// ---------- de e-mailcode ----------
/** HMAC met een sleutel die niet in de database staat: een gelekte hash is niet terug te rekenen. */
export function codeHash(s: Sleutels, documentId: string, code: string): string {
  return createHmac('sha256', s.code).update(`${documentId}\u0000${code}`).digest('hex');
}

export function gelijk(a: string, b: string): boolean {
  const x = Buffer.from(a, 'utf8');
  const y = Buffer.from(b, 'utf8');
  return x.length === y.length && timingSafeEqual(x, y);
}

// ---------- de ondertekensessie (cookie na de juiste code) ----------
export const SESSIE_MS = 2 * 60 * 60_000;

function sessieMac(s: Sleutels, documentId: string, tokenHash: string, op: number): string {
  return createHmac('sha256', s.sessie).update(`${documentId}\u0000${tokenHash}\u0000${op}`).digest('base64url');
}

/** Gebonden aan dit document én deze link; `op` = het moment waarop de code klopte. */
export function maakSessie(s: Sleutels, documentId: string, tokenHash: string, op: number): string {
  return `${op}.${sessieMac(s, documentId, tokenHash, op)}`;
}

/** Het moment waarop de code klopte (ms), of null bij een ongeldige of verlopen sessie. */
export function leesSessie(s: Sleutels, waarde: string | undefined, documentId: string, tokenHash: string, nu: number): number | null {
  const m = /^(\d{13})\.([A-Za-z0-9_-]{43})$/.exec(waarde ?? '');
  if (!m) return null;
  const op = Number(m[1]);
  if (!gelijk(m[2], sessieMac(s, documentId, tokenHash, op))) return null;
  return op <= nu + 60_000 && nu - op < SESSIE_MS ? op : null;
}
