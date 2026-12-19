// Gedeelde regels van "Wachtwoorden delen" (browser, server en tests; geen imports met
// bijwerkingen). De inhoud zelf ziet de server nooit: die is in de browser versleuteld
// (lib/delen/sleutel.ts). Hier staan het formaat van die inhoud en de controle van wat de
// browser naar de server stuurt.

export const MAX_ITEMS = 10;
export const MAX_POGINGEN = 5;
/** Base64url van de versleutelde inhoud; ruim boven 10 volle items, onder de databasegrens. */
export const MAX_DATA = 60_000;
export const GELDIGHEID = [
  { uren: 1, label: '1 uur' },
  { uren: 24, label: '1 dag' },
  { uren: 72, label: '3 dagen' },
  { uren: 168, label: '7 dagen' },
  { uren: 720, label: '30 dagen' }
] as const;
export const STANDAARD_UREN = 168;

export const VELD_MAX = { label: 80, url: 500, gebruiker: 200, wachtwoord: 500, notitie: 2000, bericht: 2000 } as const;

export interface Item {
  label: string;
  url: string;
  gebruiker: string;
  wachtwoord: string;
  notitie: string;
}

export interface Inhoud {
  v: 1;
  bericht: string;
  items: Item[];
}

const tekst = (v: unknown, max: number): string => (typeof v === 'string' ? v.replace(/\r\n?/g, '\n').slice(0, max) : '');
const regel = (v: unknown, max: number): string => tekst(v, max).replace(/[\u0000-\u001f\u007f]/g, '').trim();

export const leegItem = (): Item => ({ label: '', url: '', gebruiker: '', wachtwoord: '', notitie: '' });
export const itemLeeg = (i: Item): boolean => !i.gebruiker.trim() && !i.wachtwoord && !i.url.trim() && !i.notitie.trim();

/** Opgeschoonde inhoud (zowel vóór het versleutelen als na het openen). */
export function schoneInhoud(ruw: unknown): Inhoud {
  const r = (ruw && typeof ruw === 'object' ? ruw : {}) as Record<string, unknown>;
  const items = (Array.isArray(r.items) ? r.items : [])
    .slice(0, MAX_ITEMS)
    .map((x): Item => {
      const i = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>;
      return {
        label: regel(i.label, VELD_MAX.label),
        url: regel(i.url, VELD_MAX.url),
        gebruiker: regel(i.gebruiker, VELD_MAX.gebruiker),
        // Een wachtwoord blijft precies zoals ingevuld (spaties tellen mee), alleen één regel.
        wachtwoord: tekst(i.wachtwoord, VELD_MAX.wachtwoord).replace(/[\r\n]/g, ''),
        notitie: tekst(i.notitie, VELD_MAX.notitie).trim()
      };
    })
    .filter((i) => !itemLeeg(i));
  return { v: 1, bericht: tekst(r.bericht, VELD_MAX.bericht).trim(), items };
}

/** Alleen http(s)-adressen worden een klikbare link; de rest blijft tekst. */
export function veiligeUrl(url: string): string | null {
  const u = url.trim();
  const metSchema = /^[a-z][a-z0-9+.-]*:/i.test(u) ? u : `https://${u}`;
  try {
    const p = new URL(metSchema);
    return (p.protocol === 'https:' || p.protocol === 'http:') && p.hostname.includes('.') ? p.href : null;
  } catch {
    return null;
  }
}

// ---------- wat de browser naar de server stuurt ----------
export class DeelFout extends Error {
  status: number;
  code: string;
  constructor(status: number, message: string, code = 'fout') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export interface NieuweDeling {
  naam: string;
  uren: number;
  tokenHash: string;
  versie: 1;
  iteraties: number;
  salt: string;
  iv: string;
  data: string;
  toegangHash: string;
}

const HEX64 = /^[0-9a-f]{64}$/;

export function leesNieuweDeling(b: Record<string, unknown>): NieuweDeling {
  const ongeldig = () => new DeelFout(400, 'De gegevens konden niet veilig worden versleuteld. Ververs de pagina en probeer het opnieuw.', 'ongeldig');
  const naam = regel(b.naam, 120);
  if (!naam) throw new DeelFout(400, 'Geef de deellink een naam, zodat je hem terugvindt.', 'naam');
  const uren = b.uren;
  if (typeof uren !== 'number' || !GELDIGHEID.some((g) => g.uren === uren)) throw new DeelFout(400, 'Kies hoe lang de link geldig is.', 'uren');
  const s = (v: unknown) => (typeof v === 'string' ? v : '');
  const tokenHash = s(b.tokenHash);
  const toegangHash = s(b.toegangHash);
  const salt = s(b.salt);
  const iv = s(b.iv);
  const data = s(b.data);
  const iteraties = Number(b.iteraties);
  if (b.versie !== 1 || !HEX64.test(tokenHash) || !HEX64.test(toegangHash) || tokenHash === toegangHash) throw ongeldig();
  if (!/^[A-Za-z0-9_-]{22}$/.test(salt) || !/^[A-Za-z0-9_-]{16}$/.test(iv)) throw ongeldig();
  if (!Number.isInteger(iteraties) || iteraties < 100_000 || iteraties > 5_000_000) throw ongeldig();
  if (data.length > MAX_DATA) throw new DeelFout(413, 'Dit is te veel tekst voor één deellink. Verdeel het over twee links.', 'te_groot');
  if (data.length < 24 || !/^[A-Za-z0-9_-]+$/.test(data)) throw ongeldig();
  return { naam, uren, tokenHash, versie: 1, iteraties, salt, iv, data, toegangHash };
}

// ---------- overzicht ----------
export type DeelStatus = 'open' | 'verlopen' | 'geopend' | 'ingetrokken' | 'geblokkeerd';

export interface DeelRegel {
  id: string;
  naam: string;
  status: DeelStatus;
  pogingen: number;
  verlooptOp: string;
  geopendOp: string | null;
  geslotenOp: string | null;
  aangemaaktOp: string;
  door: string | null;
}

/** Een open link waarvan de tijd om is, telt als verlopen (ook vóór het opruimen). */
export function weergaveStatus(r: { status: DeelStatus; verloopt_op: string }, nu = Date.now()): DeelStatus {
  return r.status === 'open' && Date.parse(r.verloopt_op) <= nu ? 'verlopen' : r.status;
}

export const STATUS_LABEL: Record<DeelStatus, string> = {
  open: 'Klaar om te openen',
  verlopen: 'Verlopen',
  geopend: 'Geopend',
  ingetrokken: 'Ingetrokken',
  geblokkeerd: 'Geblokkeerd'
};
