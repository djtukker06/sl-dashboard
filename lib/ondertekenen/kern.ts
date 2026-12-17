import type { Handtekening, Inhoud, VeldDef, Waarden } from './model';
import { isDatum, normaliseerBedrag } from './tekst';
import { vulKoptekst } from './velden';

// Pure regels van E-sign: velden controleren, de vaste tekst serialiseren (voor de hash) en
// de handtekening controleren en tekenen. Getest in scripts/test-ondertekenen.mjs.

const EMAIL = /^[^\s@<>()[\],;:"\\]+@[^\s@<>()[\],;:"\\]+\.[^\s@<>()[\],;:"\\.]{2,}$/;
export const isEmail = (v: string): boolean => v.length <= 254 && EMAIL.test(v);

/** Eén regel tekst: stuurtekens (ook onzichtbare richtingstekens) eruit, spaties samengevoegd. */
export function schoneRegel(v: unknown, max: number): string {
  if (typeof v !== 'string') return '';
  return v
    .normalize('NFC')
    .replace(/[\p{Cc}\p{Zl}\p{Zp}\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
    .trim();
}

/**
 * Leest de ingevulde velden uit ruwe invoer. Onbekende velden vervallen. Met
 * `volledig` (bij versturen) moet alles wat verplicht is ingevuld zijn; een concept mag gaten
 * hebben, maar wat er staat moet kloppen.
 */
export function leesVelden(velden: readonly VeldDef[], ruw: unknown, volledig: boolean): { waarden: Waarden; fouten: Record<string, string> } {
  const bron = ruw && typeof ruw === 'object' && !Array.isArray(ruw) ? (ruw as Record<string, unknown>) : {};
  const waarden: Waarden = {};
  const fouten: Record<string, string> = {};
  for (const v of velden) {
    let w = schoneRegel(bron[v.id], v.max ?? 200);
    if (!w) {
      if (v.verplicht && volledig) fouten[v.id] = `Vul ${v.label.toLowerCase()} in.`;
      continue;
    }
    if (v.soort === 'email') {
      w = w.toLowerCase();
      if (!isEmail(w)) fouten[v.id] = 'Dit is geen geldig e-mailadres.';
    } else if (v.soort === 'datum') {
      if (!isDatum(w)) fouten[v.id] = 'Dit is geen geldige datum.';
    } else if (v.soort === 'bedrag') {
      const b = normaliseerBedrag(w);
      if (b) w = b;
      else fouten[v.id] = 'Vul een bedrag in, bijvoorbeeld 1.500,00.';
    } else if (v.soort === 'keuze') {
      if (!v.opties?.some((o) => o.waarde === w)) fouten[v.id] = 'Kies een van de opties.';
    }
    if (!fouten[v.id]) waarden[v.id] = w;
  }
  return { waarden, fouten };
}

/** JSON met gesorteerde sleutels: dezelfde inhoud geeft altijd dezelfde hash (jsonb husselt ze). */
export function canoniek(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canoniek).join(',')}]`;
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o)
      .filter((k) => o[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canoniek(o[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(v);
}

/** De koptekst zoals hij boven elke pagina komt. */
export const koptekstVan = (inhoud: Inhoud): string => vulKoptekst(inhoud.koptekst, (id) => inhoud.waarden[id] ?? '');

/** De verklaring bij het vinkje; staat ook op de bewijspagina. */
export function akkoordTekst(titel: string, bedrijfsnaam: string): string {
  return `Ik heb het document “${titel}” gelezen, ga akkoord met de inhoud en ben bevoegd om namens ${bedrijfsnaam || 'Opdrachtgever'} te ondertekenen.`;
}

// ---------- handtekening ----------
const MAX_LIJNEN = 200;
const MAX_GETALLEN = 30_000;

/**
 * Controleert een handtekening uit de browser. Getekend = alleen getallen (lijnen met
 * x,y-punten), nooit een afbeelding of opmaak: de server tekent hem zelf. Getypt = altijd
 * precies de ingevulde naam. null = leeg, te klein of ongeldig.
 */
export function leesHandtekening(ruw: unknown, naam: string): Handtekening | null {
  if (!ruw || typeof ruw !== 'object') return null;
  const r = ruw as Record<string, unknown>;
  if (r.soort === 'getypt') return naam ? { soort: 'getypt', tekst: naam } : null;
  if (r.soort !== 'getekend' || !Array.isArray(r.lijnen)) return null;
  const { breedte, hoogte } = r;
  if (!Number.isInteger(breedte) || !Number.isInteger(hoogte)) return null;
  const b = breedte as number;
  const h = hoogte as number;
  if (b < 100 || b > 2000 || h < 50 || h > 1200) return null;
  if (r.lijnen.length < 1 || r.lijnen.length > MAX_LIJNEN) return null;

  const lijnen: number[][] = [];
  let totaal = 0;
  let inkt = 0;
  let [minX, maxX] = [Infinity, -Infinity];
  for (const l of r.lijnen) {
    if (!Array.isArray(l) || l.length < 2 || l.length % 2) return null;
    totaal += l.length;
    if (totaal > MAX_GETALLEN) return null;
    const uit: number[] = [];
    for (let i = 0; i < l.length; i++) {
      const n = l[i];
      if (typeof n !== 'number' || !Number.isFinite(n)) return null;
      uit.push(Math.round(Math.min(i % 2 ? h : b, Math.max(0, n)) * 10) / 10);
    }
    for (let i = 0; i < uit.length; i += 2) {
      minX = Math.min(minX, uit[i]);
      maxX = Math.max(maxX, uit[i]);
      if (i) inkt += Math.hypot(uit[i] - uit[i - 2], uit[i + 1] - uit[i - 1]);
    }
    lijnen.push(uit);
  }
  // Een punt of een vergeten veeg is geen handtekening.
  if (inkt < 60 || maxX - minX < 20) return null;
  return { soort: 'getekend', breedte: b, hoogte: h, lijnen };
}

/** Vloeiend pad door de punten (kwadratische krommen via de middelpunten). */
export function lijnPad(l: number[]): string {
  const f = (n: number) => String(Math.round(n * 10) / 10);
  if (l.length <= 2) return `M${f(l[0])} ${f(l[1])}l0.1 0`;
  if (l.length === 4) return `M${f(l[0])} ${f(l[1])}L${f(l[2])} ${f(l[3])}`;
  let d = `M${f(l[0])} ${f(l[1])}`;
  for (let i = 2; i < l.length - 2; i += 2) {
    d += `Q${f(l[i])} ${f(l[i + 1])} ${f((l[i] + l[i + 2]) / 2)} ${f((l[i + 1] + l[i + 3]) / 2)}`;
  }
  return `${d}L${f(l[l.length - 2])} ${f(l[l.length - 1])}`;
}

/** De getekende handtekening als SVG, bijgesneden tot de inkt. Alleen getallen, dus veilig als HTML. */
export function handtekeningSvg(h: Extract<Handtekening, { soort: 'getekend' }>): string {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const l of h.lijnen) {
    for (let i = 0; i < l.length; i += 2) {
      x0 = Math.min(x0, l[i]);
      x1 = Math.max(x1, l[i]);
      y0 = Math.min(y0, l[i + 1]);
      y1 = Math.max(y1, l[i + 1]);
    }
  }
  const m = 4;
  const vak = [x0 - m, y0 - m, x1 - x0 + 2 * m, y1 - y0 + 2 * m].map((n) => Math.round(n * 10) / 10).join(' ');
  return (
    `<svg class="ok-inkt" viewBox="${vak}" preserveAspectRatio="xMinYMid meet" fill="none" stroke="#16223d" stroke-width="2.4" ` +
    `stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="Handtekening">${h.lijnen.map((l) => `<path d="${lijnPad(l)}"/>`).join('')}</svg>`
  );
}

/** Korte, leesbare omschrijving van de browser voor de bewijspagina. */
export function apparaatTekst(ua: string | null): string {
  const s = (ua ?? '').slice(0, 400);
  if (!s) return 'Onbekend';
  const systeem = /iPhone/.test(s) ? 'iPhone' : /iPad/.test(s) ? 'iPad' : /Android/.test(s) ? 'Android' : /Windows/.test(s) ? 'Windows' : /Mac OS X|Macintosh/.test(s) ? 'Mac' : /Linux|X11/.test(s) ? 'Linux' : '';
  const browser = /Edg(e|A|iOS)?\//.test(s) ? 'Edge' : /OPR\//.test(s) ? 'Opera' : /SamsungBrowser/.test(s) ? 'Samsung Internet' : /Firefox\/|FxiOS/.test(s) ? 'Firefox' : /Chrome\/|CriOS/.test(s) ? 'Chrome' : /Safari\//.test(s) ? 'Safari' : '';
  return [browser, systeem].filter(Boolean).join(' op ') || 'Onbekend';
}
