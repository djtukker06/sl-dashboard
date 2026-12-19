// Versleuteling van "Wachtwoorden delen". Draait in de BROWSER (en in de tests onder Node):
// alleen WebCrypto, geen server-imports. De server ziet nooit de inloggegevens, de sleutel
// uit de link of de code; hij bewaart alleen versleutelde bytes en hashes.
//
// Per deellink:
//   token        32 willekeurige bytes, in het pad van de link (/veilig/<token>). De server
//                bewaart alleen SHA-256(token).
//   linkSleutel  32 willekeurige bytes, achter de # van de link. Browsers sturen dat deel
//                nooit mee naar de server (ook niet in logs of link-previews).
//   code         8 tekens, apart door te geven (bv. via WhatsApp).
//   salt         16 willekeurige bytes (staat bij de server, is niet geheim).
//
//   codeBits = PBKDF2-SHA256(code, salt, ITERATIES)
//   basis    = HKDF-SHA256(linkSleutel ‖ codeBits, salt)
//   sleutel  = basis("versleutelen") → AES-256-GCM, met het token-hash als extra gegevens
//   toegang  = basis("toegang")      → de server bewaart SHA-256(toegang) en geeft de
//                                      versleutelde gegevens pas vrij bij de juiste toegang
//
// Wie alleen de database heeft, mist de linkSleutel. Wie alleen de link heeft, moet de code
// raden en krijgt daarvoor 5 pogingen (de server telt), daarna is alles weg.

export const VERSIE = 1;
export const ITERATIES = 310_000;
/** Zonder I, L, O, 0 en 1: niet te verwarren bij overtypen. */
export const CODE_TEKENS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_LENGTE = 8;
export const B64U = /^[A-Za-z0-9_-]+$/;
const B64U_32 = /^[A-Za-z0-9_-]{43}$/;

const enc = new TextEncoder();
const subtle = () => globalThis.crypto.subtle;

export function naarB64u(b: Uint8Array): string {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function vanB64u(s: string): Uint8Array<ArrayBuffer> {
  if (!B64U.test(s)) throw new Error('Ongeldige base64url.');
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4));
  const uit = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) uit[i] = bin.charCodeAt(i);
  return uit;
}

const willekeurig = (n: number) => globalThis.crypto.getRandomValues(new Uint8Array(n));

export async function sha256Hex(waarde: string | Uint8Array<ArrayBuffer>): Promise<string> {
  const bytes = typeof waarde === 'string' ? enc.encode(waarde) : waarde;
  const h = new Uint8Array(await subtle().digest('SHA-256', bytes));
  return Array.from(h, (x) => x.toString(16).padStart(2, '0')).join('');
}

/** 8 willekeurige tekens uit CODE_TEKENS (zonder modulo-scheefheid). */
export function nieuweCode(): string {
  const n = CODE_TEKENS.length;
  const grens = 256 - (256 % n);
  let code = '';
  while (code.length < CODE_LENGTE) {
    for (const b of willekeurig(16)) {
      if (b < grens && code.length < CODE_LENGTE) code += CODE_TEKENS[b % n];
    }
  }
  return code;
}

/** Wat iemand intypt → de code, of null. Hoofdletters, spaties en streepjes maken niet uit. */
export function schoneCode(invoer: string): string | null {
  const c = invoer.toUpperCase().replace(/[\s-]/g, '');
  if (c.length !== CODE_LENGTE) return null;
  for (const t of c) if (!CODE_TEKENS.includes(t)) return null;
  return c;
}

export const toonCode = (code: string): string => `${code.slice(0, 4)}-${code.slice(4)}`;

interface Afgeleid {
  sleutel: CryptoKey;
  toegang: Uint8Array<ArrayBuffer>;
}

async function leidAf(linkSleutel: Uint8Array, code: string, salt: Uint8Array<ArrayBuffer>, iteraties: number): Promise<Afgeleid> {
  const pw = await subtle().importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveBits']);
  const codeBits = new Uint8Array(await subtle().deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iteraties }, pw, 256));
  const ikm = new Uint8Array(64);
  ikm.set(linkSleutel, 0);
  ikm.set(codeBits, 32);
  const basis = await subtle().importKey('raw', ikm, 'HKDF', false, ['deriveKey', 'deriveBits']);
  ikm.fill(0);
  codeBits.fill(0);
  const info = (s: string) => ({ name: 'HKDF', hash: 'SHA-256', salt, info: enc.encode(`sl-delen v${VERSIE} ${s}`) });
  const sleutel = await subtle().deriveKey(info('versleutelen'), basis, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const toegang = new Uint8Array(await subtle().deriveBits(info('toegang'), basis, 256));
  return { sleutel, toegang };
}

const extra = (tokenHash: string) => enc.encode(`sl-delen:${VERSIE}:${tokenHash}`);

/** Wat de server krijgt bij het aanmaken: alleen versleutelde bytes en hashes. */
export interface NaarServer {
  tokenHash: string;
  versie: number;
  iteraties: number;
  salt: string;
  iv: string;
  data: string;
  toegangHash: string;
}

/** Wat alleen de maker te zien krijgt (één keer): de link-onderdelen en de code. */
export interface VoorMaker {
  token: string;
  linkSleutel: string;
  code: string;
}

export async function versleutel(inhoud: unknown, iteraties = ITERATIES): Promise<{ server: NaarServer; maker: VoorMaker }> {
  const token = naarB64u(willekeurig(32));
  const linkSleutel = willekeurig(32);
  const code = nieuweCode();
  const salt = willekeurig(16);
  const iv = willekeurig(12);
  const tokenHash = await sha256Hex(token);
  const { sleutel, toegang } = await leidAf(linkSleutel, code, salt, iteraties);
  const data = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv, additionalData: extra(tokenHash) }, sleutel, enc.encode(JSON.stringify(inhoud))));
  const server: NaarServer = {
    tokenHash,
    versie: VERSIE,
    iteraties,
    salt: naarB64u(salt),
    iv: naarB64u(iv),
    data: naarB64u(data),
    // Dezelfde vorm als bij openen: de server hasht de base64url-tekst die de browser stuurt.
    toegangHash: await sha256Hex(naarB64u(toegang))
  };
  const maker: VoorMaker = { token, linkSleutel: naarB64u(linkSleutel), code };
  linkSleutel.fill(0);
  return { server, maker };
}

/** Stap 1 bij de ontvanger: uit link + code de toegang (voor de server) en de sleutel. */
export async function bereidOpenen(p: { linkSleutel: string; code: string; salt: string; iteraties: number }): Promise<{ toegang: string; sleutel: CryptoKey }> {
  if (!B64U_32.test(p.linkSleutel)) throw new Error('De link is niet compleet.');
  const ls = vanB64u(p.linkSleutel);
  const { sleutel, toegang } = await leidAf(ls, p.code, vanB64u(p.salt), p.iteraties);
  ls.fill(0);
  return { toegang: naarB64u(toegang), sleutel };
}

/** Stap 2: de versleutelde gegevens van de server openen. */
export async function ontsleutel(sleutel: CryptoKey, token: string, iv: string, data: string): Promise<unknown> {
  const platte = await subtle().decrypt({ name: 'AES-GCM', iv: vanB64u(iv), additionalData: extra(await sha256Hex(token)) }, sleutel, vanB64u(data));
  return JSON.parse(new TextDecoder().decode(platte));
}
