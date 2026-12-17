import type { Knoop, Markering, Merk } from './model';
import { isVeldId } from './velden';

// De opbouw van een bewerkbaar document: Tiptap-JSON met alleen de knopen en opmaak die hier
// staan. leesDoc() bouwt wat de browser stuurt helemaal opnieuw op uit die lijst; wat er niet in
// staat, valt weg. De weergave (weergave.ts) kent precies dezelfde knopen. Puur, zodat
// scripts/test-ondertekenen.mjs het kan testen.

export const KLEUREN = { grijs: '#8c8981', groen: '#2f6b4f', oranje: '#e4572e', bruin: '#8a5f2b' } as const;
/** Lettergrootten in punten (de gewone tekst is 10). */
export const MATEN = [8, 9, 11, 12.5, 14, 18, 24] as const;
export const ALINEA_STIJLEN = ['klein', 'label', 'kolomkop', 'kolomkop-groen'] as const;
export const KOLOM_SOORTEN = ['gewoon', 'groen', 'kader', 'vlak'] as const;
/** Een afbeelding heet naar de sha256 van zijn bytes: het controlegetal van de tekst dekt zo ook het beeld. */
export const BEELDNAAM = /^[0-9a-f]{64}\.(jpg|png|webp)$/;

const MAX_KNOPEN = 8000;
const MAX_DIEPTE = 14;
const MAX_MARKERINGEN = 20;

// ---------- attributen ----------
type Lezer = (v: unknown) => unknown;
const uit =
  <T>(lijst: readonly T[], anders: T | null = null): Lezer =>
  (v) =>
    lijst.includes(v as T) ? v : anders;
const ja: Lezer = (v) => v === true;
const geheel =
  (min: number, max: number, anders: number | null): Lezer =>
  (v) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : anders;
const regel =
  (max: number): Lezer =>
  (v) =>
    typeof v === 'string' ? schoneTekst(v).replace(/\s+/g, ' ').trim().slice(0, max) : '';

/** Onzichtbare stuur- en richtingstekens eruit (die kunnen tekst anders laten lijken dan hij is). */
export function schoneTekst(t: string): string {
  return t.normalize('NFC').replace(/[\p{Cc}\p{Zl}\p{Zp}\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]+/gu, ' ');
}

/** Alleen web-, mail- en telefoonlinks. */
export function veiligeUrl(v: unknown): string | null {
  if (typeof v !== 'string' || v.length > 2000) return null;
  const t = v.trim();
  if (!/^(https?:\/\/|mailto:|tel:)/i.test(t) || /[\s<>"'\\]/.test(t)) return null;
  try {
    return new URL(t).href;
  } catch {
    return null;
  }
}

const markeringen: Lezer = (v) => {
  if (!Array.isArray(v)) return [];
  const pct = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) ? Math.round(Math.min(100, Math.max(0, n)) * 10) / 10 : null);
  const goed: Markering[] = [];
  for (const m of v.slice(0, MAX_MARKERINGEN)) {
    const r = (m ?? {}) as Record<string, unknown>;
    const [x, y, w, h] = [pct(r.x), pct(r.y), pct(r.w), pct(r.h)];
    if (x === null || y === null || !w || !h) continue;
    goed.push({ x, y, w: Math.min(w, 100 - x), h: Math.min(h, 100 - y) });
  }
  return goed;
};

const kolombreedtes: Lezer = (v) => (Array.isArray(v) && v.length <= 20 && v.every((n) => Number.isInteger(n) && n > 0 && n < 3000) ? v : null);
const UITLIJNEN = { textAlign: uit(['left', 'center', 'right', 'justify']) };
const CEL = { colspan: geheel(1, 20, 1), rowspan: geheel(1, 100, 1), colwidth: kolombreedtes };

// ---------- knopen ----------
const BLOK = [
  'paragraph', 'heading', 'bulletList', 'orderedList', 'blockquote', 'horizontalRule', 'table', 'kolommen', 'beeld', 'balken', 'pagina', 'inhoudsopgave', 'ondertekening'
];
const REGEL = ['text', 'hardBreak', 'veld'];
/** In kolommen, cellen en lijsten: geen kolommen in kolommen, geen pagina-einde of ondertekening. */
const BINNEN = ['paragraph', 'heading', 'bulletList', 'orderedList', 'blockquote', 'horizontalRule', 'table', 'beeld', 'balken'];

interface Regel {
  binnen: string[];
  attrs?: Record<string, Lezer>;
  /** Zonder inhoud moet er minstens een lege alinea in. */
  minstens?: 'paragraph';
  /** Zonder kinderen vervalt de knoop zelf. */
  nietLeeg?: true;
}

const KNOPEN: Record<string, Regel> = {
  doc: { binnen: ['voorblad', ...BLOK], minstens: 'paragraph' },
  paragraph: { binnen: REGEL, attrs: { ...UITLIJNEN, stijl: uit(ALINEA_STIJLEN) } },
  heading: { binnen: REGEL, attrs: { ...UITLIJNEN, level: uit([1, 2, 3], 2), nummer: ja } },
  bulletList: { binnen: ['listItem'], nietLeeg: true },
  orderedList: { binnen: ['listItem'], nietLeeg: true, attrs: { start: geheel(1, 999, 1), stijl: uit(['markering']) } },
  listItem: { binnen: ['paragraph', 'bulletList', 'orderedList'], minstens: 'paragraph' },
  blockquote: { binnen: ['paragraph', 'bulletList', 'orderedList'], minstens: 'paragraph' },
  horizontalRule: { binnen: [] },
  hardBreak: { binnen: [] },
  table: { binnen: ['tableRow'], nietLeeg: true, attrs: { kaal: ja } },
  tableRow: { binnen: ['tableCell', 'tableHeader'], nietLeeg: true },
  tableCell: { binnen: BINNEN.filter((b) => b !== 'table'), minstens: 'paragraph', attrs: CEL },
  tableHeader: { binnen: BINNEN.filter((b) => b !== 'table'), minstens: 'paragraph', attrs: CEL },
  kolommen: { binnen: ['kolom'], nietLeeg: true },
  kolom: { binnen: BINNEN, minstens: 'paragraph', attrs: { soort: uit(KOLOM_SOORTEN, 'gewoon') } },
  beeld: {
    binnen: [],
    attrs: {
      naam: (v) => (typeof v === 'string' && BEELDNAAM.test(v) ? v : null),
      alt: regel(300),
      hint: regel(300),
      breedte: geheel(20, 100, 100),
      staand: ja,
      markeringen
    }
  },
  balken: { binnen: [] },
  pagina: { binnen: [] },
  inhoudsopgave: { binnen: [] },
  ondertekening: { binnen: [] },
  veld: { binnen: [], attrs: { id: (v) => (isVeldId(v) ? v : null) } },
  voorblad: { binnen: ['vbLabel', 'vbTitel', 'vbTekst', 'vbVoet'] },
  vbLabel: { binnen: REGEL },
  vbTitel: { binnen: REGEL },
  vbTekst: { binnen: REGEL },
  vbVoet: { binnen: ['vbCel'] },
  vbCel: { binnen: REGEL }
};
const VOORBLAD_DELEN = ['vbLabel', 'vbTitel', 'vbTekst', 'vbVoet'];

// ---------- opmaak ----------
const MERKEN: Record<string, (a: Record<string, unknown>) => Merk | null> = {
  bold: () => ({ type: 'bold' }),
  italic: () => ({ type: 'italic' }),
  underline: () => ({ type: 'underline' }),
  strike: () => ({ type: 'strike' }),
  link: (a) => {
    const href = veiligeUrl(a.href);
    return href ? { type: 'link', attrs: { href } } : null;
  },
  kleur: (a) => (typeof a.kleur === 'string' && Object.hasOwn(KLEUREN, a.kleur) ? { type: 'kleur', attrs: { kleur: a.kleur } } : null),
  grootte: (a) => (MATEN.includes(a.maat as (typeof MATEN)[number]) ? { type: 'grootte', attrs: { maat: a.maat } } : null),
  pil: (a) => ({ type: 'pil', attrs: { vol: a.vol === true } })
};

function leesMerken(ruw: unknown): Merk[] {
  if (!Array.isArray(ruw)) return [];
  const goed: Merk[] = [];
  for (const m of ruw.slice(0, 12)) {
    const type = (m as Knoop | null)?.type;
    if (typeof type !== 'string' || !Object.hasOwn(MERKEN, type) || goed.some((g) => g.type === type)) continue;
    const merk = MERKEN[type](((m as Merk).attrs ?? {}) as Record<string, unknown>);
    if (merk) goed.push(merk);
  }
  return goed;
}

/** Leest het document uit ruwe invoer; null = geen document, of veel te groot. */
export function leesDoc(ruw: unknown): Knoop | null {
  let aantal = 0;
  let teVeel = false;

  function lees(k: unknown, mag: readonly string[], diepte: number): Knoop | null {
    if (!k || typeof k !== 'object' || teVeel) return null;
    const { type, text, marks, attrs, content } = k as Record<string, unknown>;
    if (typeof type !== 'string' || !mag.includes(type)) return null;
    if (++aantal > MAX_KNOPEN || diepte > MAX_DIEPTE) {
      teVeel = true;
      return null;
    }
    const merken = REGEL.includes(type) ? leesMerken(marks) : [];
    if (type === 'text') {
      const t = typeof text === 'string' ? schoneTekst(text).slice(0, 20_000) : '';
      return t ? { type, text: t, ...(merken.length ? { marks: merken } : {}) } : null;
    }
    const regelVan = KNOPEN[type];
    const knoop: Knoop = { type };
    if (regelVan.attrs) {
      const bron = (attrs && typeof attrs === 'object' ? attrs : {}) as Record<string, unknown>;
      knoop.attrs = Object.fromEntries(Object.entries(regelVan.attrs).map(([n, lezer]) => [n, lezer(bron[n])]));
    }
    if (type === 'veld' && !knoop.attrs!.id) return null;
    if (merken.length) knoop.marks = merken;
    let kinderen = Array.isArray(content) ? content.map((c) => lees(c, regelVan.binnen, diepte + 1)).filter((c) => c !== null) : [];
    if (type === 'voorblad') kinderen = VOORBLAD_DELEN.map((d) => kinderen.find((c) => c.type === d) ?? leegDeel(d));
    if (type === 'vbVoet') kinderen = [0, 1, 2].map((i) => kinderen[i] ?? { type: 'vbCel' });
    if (type === 'kolommen') kinderen = kinderen.slice(0, 4);
    if (type === 'doc') kinderen = kinderen.filter((c, i) => c.type !== 'voorblad' || i === 0);
    // Een lijstpunt begint altijd met een alinea.
    if (type === 'listItem' && kinderen[0]?.type !== 'paragraph') kinderen.unshift({ type: 'paragraph' });
    if (!kinderen.some((c) => c.type !== 'voorblad') && regelVan.minstens) kinderen.push({ type: regelVan.minstens });
    if (!kinderen.length && regelVan.nietLeeg) return null;
    if (kinderen.length) knoop.content = kinderen;
    return knoop;
  }

  const doc = lees(ruw, ['doc'], 0);
  return teVeel ? null : doc;
}

const leegDeel = (type: string): Knoop => (type === 'vbVoet' ? { type, content: [{ type: 'vbCel' }, { type: 'vbCel' }, { type: 'vbCel' }] } : { type });

// ---------- vragen over een document ----------
export function* alleKnopen(k: Knoop): Generator<Knoop> {
  yield k;
  for (const c of k.content ?? []) yield* alleKnopen(c);
}

export const beeldenIn = (doc: Knoop): string[] => [...new Set([...alleKnopen(doc)].filter((k) => k.type === 'beeld' && k.attrs?.naam).map((k) => k.attrs!.naam as string))];
export const heeftOndertekening = (doc: Knoop): boolean => [...alleKnopen(doc)].some((k) => k.type === 'ondertekening');

/** Invultekst tussen [haken], zoals in de sjablonen. */
export const HAKEN = /\[[^[\]\n]{1,400}\]/g;

/** Hoeveel plekken nog de voorbeeldtekst of een lege screenshot hebben. */
export function openPlekken(doc: Knoop): number {
  let n = 0;
  for (const k of alleKnopen(doc)) {
    if (k.type === 'beeld' && !k.attrs?.naam) n++;
    if (k.content?.some((c) => c.type === 'text')) n += (k.content.map((c) => c.text ?? '\ufffc').join('').match(HAKEN) ?? []).length;
  }
  return n;
}

/** Lege screenshotvakken eruit: die hoort de ontvanger nooit te zien. */
export function zonderLegeBeelden(k: Knoop): Knoop {
  if (!k.content) return k;
  const content = k.content.filter((c) => c.type !== 'beeld' || c.attrs?.naam).map(zonderLegeBeelden);
  return { ...k, content: content.length || !KNOPEN[k.type]?.minstens ? content : [{ type: 'paragraph' }] };
}

export interface Kopregel {
  id: string;
  nummer: number | null;
  tekst: string;
}

/** De hoofdkoppen na de inhoudsopgave. `tekstVan` maakt van de inhoud van een kop leesbare tekst. */
export function hoofdkoppen(doc: Knoop, tekstVan: (k: Knoop) => string): { alle: Map<Knoop, string>; opgave: Kopregel[] } {
  const alle = new Map<Knoop, string>();
  const opgave: Kopregel[] = [];
  let nummer = 0;
  let na = false;
  for (const k of alleKnopen(doc)) {
    if (k.type === 'inhoudsopgave') na = true;
    if (k.type !== 'heading' || k.attrs?.level !== 1) continue;
    const id = `kop-${alle.size + 1}`;
    alle.set(k, id);
    if (k.attrs.nummer) nummer++;
    if (na) opgave.push({ id, nummer: k.attrs.nummer ? nummer : null, tekst: (k.content ?? []).map(tekstVan).join('').trim() });
  }
  return { alle, opgave };
}
