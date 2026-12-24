import { nooitLeeg } from './doc';
import type { Breekpunt, Indeling, Knoop } from './model';

// De pagina's van een document. De editor meet waar elk vel begint en bewaart dat bij de tekst;
// de PDF en de ondertekenpagina bouwen precies diezelfde vellen op. Zo staat iets nooit op een
// andere pagina dan in de editor, ook niet als een andere browser net iets anders meet.
//
// Een breekpunt is een pad van volgnummers door het document: vóór die knoop begint een nieuw
// vel. Met `o` erbij begint het vel midden in die knoop: na zoveel tekens van een alinea, of na
// zoveel regels van de inhoudsopgave. Zelf gezette pagina-einden en het voorblad staan al in de
// tekst en dus niet hierin. Puur, getest in scripts/test-ondertekenen.mjs.

const MAX = 400;
/** De maten van een vel in CSS-pixels. PAST is wat er in de PDF echt op past, gemeten: Chrome
 *  rondt de marges iets naar beneden af. */
const MM = 96 / 25.4;
const PAST = { breed: 628.03, hoog: 942.01 };
export const VEL = {
  breed: 210 * MM,
  hoog: 297 * MM,
  boven: 27 * MM,
  onder: 297 * MM - 27 * MM - PAST.hoog,
  zij: (210 * MM - PAST.breed) / 2,
  tussen: 24
};

/** Tekens in een alinea; een veld of regeleinde telt als één, net als in de editor. */
const lengte = (k: Knoop): number => (k.content ?? []).reduce((n, c) => n + (c.type === 'text' ? (c.text ?? '').length : 1), 0);
const isTekst = (k: Knoop): boolean => k.type === 'paragraph' || k.type === 'heading';
const SPLITSBAAR = new Set(['doc', 'bulletList', 'orderedList', 'listItem', 'blockquote', 'table']);

/** Kleiner dan 0 als a eerder in het document staat dan b. */
function volgorde(a: Breekpunt, b: Breekpunt): number {
  for (let i = 0; i < Math.max(a.p.length, b.p.length); i++) {
    const d = (a.p[i] ?? -1) - (b.p[i] ?? -1);
    if (d) return d;
  }
  return (a.o ?? 0) - (b.o ?? 0);
}

function geldig(doc: Knoop, b: Breekpunt): boolean {
  let k = doc;
  for (const [i, n] of b.p.entries()) {
    if (!SPLITSBAAR.has(k.type) || !k.content?.[n]) return false;
    // Vóór het eerste kind breken is breken vóór de knoop zelf.
    if (n === 0 && i === b.p.length - 1 && b.o === undefined) return false;
    k = k.content[n];
  }
  if (k.type === 'voorblad' || k.type === 'pagina') return false;
  if (b.o === undefined) return true;
  return b.o > 0 && (k.type === 'inhoudsopgave' || (isTekst(k) && b.o < lengte(k)));
}

/** Leest de indeling uit ruwe invoer. Past hij niet bij de tekst, dan null: de PDF deelt dan zelf in. */
export function leesIndeling(ruw: unknown, doc: Knoop): Indeling | null {
  const r = ruw as { breuken?: unknown; lang?: unknown } | null;
  if (!r || typeof r !== 'object' || !Array.isArray(r.breuken) || r.breuken.length > MAX) return null;
  const getal = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) < 100_000;
  const breuken: Breekpunt[] = [];
  for (const x of r.breuken as { p?: unknown; o?: unknown }[]) {
    if (!x || !Array.isArray(x.p) || !x.p.length || x.p.length > 14 || !x.p.every(getal) || (x.o !== undefined && !getal(x.o))) return null;
    const b: Breekpunt = { p: [...(x.p as number[])], ...(x.o === undefined ? {} : { o: x.o as number }) };
    const vorige = breuken.at(-1);
    if (!geldig(doc, b) || (vorige && volgorde(vorige, b) >= 0)) return null;
    breuken.push(b);
  }
  const lang = Array.isArray(r.lang) ? [...new Set(r.lang.filter(getal))].slice(0, MAX) : [];
  return { breuken, ...(lang.length ? { lang } : {}) };
}

/** Wat er van een gesplitste knoop op dit vel staat. */
export interface Deel {
  bron: Knoop;
  /** Het begin staat op een eerder vel: geen bolletje, nummer of kop-telling meer. */
  vervolg: boolean;
  /** Loopt door op het volgende vel. */
  gaatDoor: boolean;
  /** Inhoudsopgave: welke regels. */
  regels?: [number, number];
}

export interface Vel {
  knopen: Knoop[];
  /** Vanzelf begonnen (niet door een pagina-einde): de ruimte boven het eerste blok vervalt. */
  auto: boolean;
  /** Hoger dan een A4, omdat er iets op staat dat niet te splitsen is. */
  lang: boolean;
  voorblad: boolean;
}

/** Verdeelt het document over de vellen. `delen` zegt van elke gesplitste knoop wat hij is. */
export function inVellen(doc: Knoop, indeling: Indeling): { vellen: Vel[]; delen: Map<Knoop, Deel> } {
  const delen = new Map<Knoop, Deel>();

  function splitsTekst(k: Knoop, punten: number[]): Knoop[][] {
    const stukken: Knoop[][] = [[]];
    let op = 0;
    for (const c of k.content ?? []) {
      if (c.type !== 'text') {
        if (punten.includes(op) && op) stukken.push([]);
        stukken.at(-1)!.push(c);
        op++;
        continue;
      }
      const t = c.text ?? '';
      const grenzen = punten.filter((x) => x >= op && x < op + t.length && x > 0).map((x) => x - op);
      let van = 0;
      for (const g of grenzen) {
        if (g > van) stukken.at(-1)!.push({ ...c, text: t.slice(van, g) });
        stukken.push([]);
        van = g;
      }
      stukken.at(-1)!.push({ ...c, text: t.slice(van) });
      op += t.length;
    }
    return stukken;
  }

  function splits(k: Knoop, breuken: Breekpunt[]): Knoop[] {
    const punten = breuken.filter((b) => !b.p.length).map((b) => b.o!);
    if (k.type === 'inhoudsopgave') {
      const g = [0, ...punten, Infinity];
      return g.slice(1).map((tot, i) => {
        const deel: Knoop = { ...k };
        delen.set(deel, { bron: k, vervolg: i > 0, gaatDoor: tot !== Infinity, regels: [g[i], tot] });
        return deel;
      });
    }
    const stukken = isTekst(k) ? splitsTekst(k, punten) : verdeel(k.content ?? [], breuken);
    let begonnen = 0;
    return stukken.map((content, i) => {
      const deel: Knoop = { ...k, content };
      // Een genummerde lijst telt door; een punt dat al op het vorige vel begon, telt niet mee.
      if (k.type === 'orderedList') {
        if (i) deel.attrs = { ...k.attrs, start: Number(k.attrs?.start ?? 1) + begonnen };
        begonnen += content.filter((c) => !delen.get(c)?.vervolg).length;
      }
      delen.set(deel, { bron: k, vervolg: i > 0, gaatDoor: i < stukken.length - 1 });
      return deel;
    });
  }

  function verdeel(kinderen: Knoop[], breuken: Breekpunt[]): Knoop[][] {
    const stukken: Knoop[][] = [[]];
    kinderen.forEach((k, i) => {
      const hier = breuken.filter((b) => b.p[0] === i);
      if (hier.some((b) => b.p.length === 1 && b.o === undefined)) stukken.push([]);
      const erin = hier.filter((b) => b.p.length > 1 || b.o !== undefined).map((b) => ({ ...b, p: b.p.slice(1) }));
      (erin.length ? splits(k, erin) : [k]).forEach((d, j) => {
        if (j) stukken.push([]);
        stukken.at(-1)!.push(d);
      });
    });
    return stukken;
  }

  const vellen: Vel[] = [];
  const nieuw = (auto: boolean) => vellen.push({ knopen: [], auto, lang: indeling.lang?.includes(vellen.length) ?? false, voorblad: false });
  let naVoorblad = false;
  verdeel(doc.content ?? [], indeling.breuken).forEach((stuk, i) => {
    nieuw(i > 0);
    for (const k of stuk) {
      // Na het voorblad begint altijd een nieuw vel; een pagina-einde daar geeft er geen twee.
      if (k.type === 'pagina' || naVoorblad) nieuw(false);
      naVoorblad = k.type === 'voorblad';
      if (k.type === 'pagina') continue;
      vellen.at(-1)!.knopen.push(k);
      vellen.at(-1)!.voorblad = naVoorblad;
    }
  });
  return { vellen, delen };
}

/** Haalt de lege screenshotvakken weg en laat de pagina's staan zoals ze waren. */
export function zonderLegeBeelden(doc: Knoop, indeling: Indeling | null): { doc: Knoop; indeling: Indeling | null } {
  const uit: Breekpunt[] = [];
  const loop = (k: Knoop, breuken: Breekpunt[], pad: number[]): Knoop => {
    if (!k.content) {
      for (const b of breuken) uit.push({ ...b, p: pad });
      return k;
    }
    for (const b of breuken) if (!b.p.length) uit.push({ ...b, p: pad });
    const content: Knoop[] = [];
    let open = false;
    k.content.forEach((c, i) => {
      const hier = breuken.filter((b) => b.p[0] === i);
      const ervoor = hier.some((b) => b.p.length === 1 && b.o === undefined);
      open ||= ervoor;
      if (c.type === 'beeld' && !c.attrs?.naam) return;
      const nieuwPad = [...pad, content.length];
      if (open && content.length) uit.push({ p: nieuwPad });
      open = false;
      content.push(
        loop(
          c,
          hier.filter((b) => b.p.length > 1 || b.o !== undefined).map((b) => ({ ...b, p: b.p.slice(1) })),
          nieuwPad
        )
      );
    });
    return { ...k, content: content.length || !nooitLeeg(k.type) ? content : [{ type: 'paragraph' }] };
  };
  const nieuw = loop(doc, indeling?.breuken ?? [], []);
  if (!indeling) return { doc: nieuw, indeling: null };
  return { doc: nieuw, indeling: { breuken: uit, ...(indeling.lang && uit.length === indeling.breuken.length ? { lang: indeling.lang } : {}) } };
}
