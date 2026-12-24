import { VEL } from '@/lib/ondertekenen/indeling';

// Verdeelt een document (.ok-blad) op het scherm over echte A4-vellen, met dezelfde maten en
// regels als de PDF (lib/ondertekenen/pdf-html.ts): marges van 27 en 21 mm, een kop blijft bij
// de tekst eronder, kolommen, beelden en tabelrijen blijven heel en van een alinea staan er
// altijd minstens twee regels bij elkaar.
//
// Eerst wordt gemeten hoe alles zonder vellen onder elkaar staat, daarna volgt per overgang
// hoeveel ruimte erbij moet. Die ruimte komt in de tekst als klasse met --vel (zie VELLEN_CSS);
// het document zelf verandert nooit. Alleen DOM: de editor en Papier.tsx gebruiken dit allebei.

/** Smaller dan dit (een telefoon) loopt de tekst gewoon door, zonder vellen. */
const SMAL = 620;

/** Een vel op het scherm. */
export interface Vel {
  top: number;
  hoogte: number;
  voorblad: boolean;
  /** Na dit vel begint de volgende door een zelf gezet pagina-einde. */
  zelf: boolean;
}

export type Breuk =
  | { soort: 'marge' | 'pagina' | 'rij'; el: HTMLElement; px: number }
  /** Midden in een alinea: vóór dit stuk tekst (of dit element) begint het volgende vel. */
  | { soort: 'regel'; knoop: Node; positie: number; px: number };

interface Stuk {
  soort: 'tekst' | 'vast' | 'pagina' | 'voorblad';
  el: HTMLElement;
  /** Het buitenste element dat met dit stuk begint: dáárvoor komt de overgang. */
  begin: HTMLElement;
  rij: boolean;
  /** Hoort bij het stuk ervoor (dat is een kop). */
  bijVorige: boolean;
}

const KOP = 'h1, h2, h3, .ok-st-kolomkop, .ok-st-kolomkop-groen';
const HULP = '.ok-vel-rij, .ok-vel-regel, .ProseMirror-gapcursor, .ProseMirror-separator, style';

const px = (n: number) => `${Math.round(n * 100) / 100}px
`;
const kinderen = (el: Element) => [...el.children].filter((k): k is HTMLElement => k instanceof HTMLElement && !k.matches(HULP));

function vorige(el: Element): Element | null {
  let v = el.previousElementSibling;
  while (v?.matches(HULP)) v = v.previousElementSibling;
  return v;
}

function verzamel(el: HTMLElement, begin: HTMLElement, rij: boolean, bijVorige: boolean, uit: Stuk[]): void {
  const stuk = (soort: Stuk['soort']) => uit.push({ soort, el, begin, rij, bijVorige });
  const inhoud = (delen: HTMLElement[], alsRij = false) => {
    if (!delen.length) return stuk('vast');
    delen.forEach((k, i) => (i ? verzamel(k, k, alsRij, Boolean(vorige(k)?.matches(KOP)), uit) : verzamel(k, begin, rij, bijVorige, uit)));
  };
  if (el.matches('.ok-vb')) stuk('voorblad');
  else if (el.matches('.ok-pagina')) stuk('pagina');
  else if (el.matches('p, h1, h2, h3')) stuk('tekst');
  else if (el.matches('ul, ol, li, blockquote')) inhoud(kinderen(el));
  else if (el.matches('table, .tableWrapper')) inhoud([...el.querySelectorAll<HTMLElement>('tr:not(.ok-vel-rij)')], true);
  else {
    const opgave = el.matches('.ok-opgave') ? el : el.querySelector<HTMLElement>(':scope > .ok-opgave');
    if (opgave) inhoud(kinderen(opgave));
    else stuk('vast');
  }
}

/** De plekken tussen de regels van een alinea, en waar in de tekst elke regel begint. */
function regelsVan(el: HTMLElement, maat: (r: DOMRect) => { top: number; bottom: number }) {
  const delen: Node[] = [];
  const loper = document.createTreeWalker(el, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, (n) => {
    if (n instanceof Text) return NodeFilter.FILTER_ACCEPT;
    const e = n as Element;
    if (e.matches(HULP)) return NodeFilter.FILTER_REJECT;
    return NodeFilter.FILTER_ACCEPT;
  });
  let n = loper.nextNode();
  while (n) {
    // Een invulveld of label is één geheel: daar kan de overgang alleen voor, niet in.
    const heel = n instanceof Element && n.matches('.node-veld, .ok-pil, br');
    if (n instanceof Text || heel) delen.push(n);
    if (heel) {
      let na = loper.nextSibling();
      while (!na && loper.parentNode() && loper.currentNode !== el) na = loper.nextSibling();
      n = na;
    } else n = loper.nextNode();
  }
  const bereik = document.createRange();
  const vakken = (d: Node): { top: number; bottom: number }[] => {
    if (d instanceof Element) return [...d.getClientRects()].map(maat);
    bereik.selectNodeContents(d);
    return [...bereik.getClientRects()].filter((r) => r.width > 0).map(maat);
  };
  const regels: { top: number; bottom: number }[] = [];
  for (const v of delen.flatMap(vakken).sort((a, b) => a.top + a.bottom - b.top - b.bottom)) {
    const laatste = regels.at(-1);
    const midden = (v.top + v.bottom) / 2;
    if (laatste && midden < laatste.bottom - 1) {
      laatste.top = Math.min(laatste.top, v.top);
      laatste.bottom = Math.max(laatste.bottom, v.bottom);
    } else regels.push({ ...v });
  }
  const grens = (k: number) => (regels[k - 1].bottom + regels[k].top) / 2;
  /** Het eerste stukje tekst onder grens y. */
  const start = (y: number): { knoop: Node; positie: number } | null => {
    for (const d of delen) {
      if (!vakken(d).some((v) => (v.top + v.bottom) / 2 > y)) continue;
      if (!(d instanceof Text)) return { knoop: d, positie: 0 };
      let van = 0;
      let tot = d.length - 1;
      while (van < tot) {
        const m = (van + tot) >> 1;
        bereik.setStart(d, 0);
        bereik.setEnd(d, m + 1);
        if ([...bereik.getClientRects()].some((r) => r.width > 0 && (maat(r).top + maat(r).bottom) / 2 > y)) tot = m;
        else van = m + 1;
      }
      return { knoop: d, positie: van };
    }
    return null;
  };
  return { aantal: regels.length, grens, start };
}

/** Rekent uit waar elk vel begint. `blad` staat op dat moment zonder ruimte ertussen. */
function verdeel(blad: HTMLElement): { breuken: Breuk[]; vellen: Vel[] } {
  const oorsprong = blad.getBoundingClientRect();
  const schaal = oorsprong.width / VEL.breed || 1;
  const maat = (r: DOMRect) => ({ top: (r.top - oorsprong.top) / schaal, bottom: (r.bottom - oorsprong.top) / schaal });
  const vak = (el: Element) => maat(el.getBoundingClientRect());

  const stukken: Stuk[] = [];
  for (const k of kinderen(blad)) verzamel(k, k, false, Boolean(vorige(k)?.matches(KOP)), stukken);

  const breuken: Breuk[] = [];
  const vellen: Vel[] = [{ top: 0, hoogte: VEL.hoog, voorblad: false, zelf: false }];
  let schuif = 0;
  let eerste = 0;
  const vel = () => vellen[vellen.length - 1];
  const grens = () => vel().top + vel().hoogte - VEL.onder;
  const volgende = (zelf: boolean): number => {
    vel().zelf = zelf;
    vellen.push({ top: vel().top + vel().hoogte + VEL.tussen, hoogte: VEL.hoog, voorblad: false, zelf: false });
    return vel().top + VEL.boven;
  };
  /** Zet stuk i bovenaan, `top` = waar het nu (zonder schuif) begint. */
  const naarBoven = (i: number, doel: number, top: number) => {
    const s = stukken[i];
    const extra = doel - (top + schuif);
    if (s.rij) breuken.push({ soort: 'rij', el: s.begin, px: extra });
    else {
      const v = vorige(s.begin);
      breuken.push({ soort: 'marge', el: s.begin, px: extra + (v ? top - vak(v).bottom : 0) });
    }
    schuif += extra;
  };

  let i = 0;
  while (i < stukken.length) {
    const s = stukken[i];
    const { top, bottom } = vak(s.el);
    if (s.soort === 'voorblad') {
      vel().voorblad = true;
      vel().hoogte = Math.max(VEL.hoog, bottom);
      const doel = volgende(false);
      const na = stukken[i + 1];
      eerste = i + 1;
      if (na?.soort === 'pagina') {
        // Een pagina-einde direct na het voorblad geeft geen extra vel, net als in de PDF.
        const p = vak(na.el);
        breuken.push({ soort: 'pagina', el: na.el, px: doel - (p.top + schuif) });
        schuif += doel - (p.bottom + schuif);
        eerste = i + 2;
      } else if (na) naarBoven(i + 1, doel + vak(na.begin).top - bottom, vak(na.begin).top);
      i = eerste;
      continue;
    }
    if (s.soort === 'pagina') {
      const doel = volgende(true);
      breuken.push({ soort: 'pagina', el: s.el, px: doel - (top + schuif) });
      schuif += doel - (bottom + schuif);
      eerste = ++i;
      continue;
    }
    if (bottom + schuif <= grens() + 0.1) {
      i++;
      continue;
    }

    // Past niet. Een alinea mag verder op het volgende vel, vanaf een hele regel.
    let gesplitst = false;
    if (s.soort === 'tekst') {
      const r = regelsVan(s.el, maat);
      let af = 0;
      for (;;) {
        let k = af;
        while (k < r.aantal && (k + 1 === r.aantal ? bottom : r.grens(k + 1)) + schuif <= grens() + 0.1) k++;
        if (k === r.aantal) break;
        const minstens = af ? af + 1 : 2;
        // Twee regels samen op het volgende vel, behalve als er dan hier te weinig blijft staan.
        if (r.aantal - k < 2 && k > minstens) k--;
        if (k < minstens) {
          if (!af && i !== eerste) break;
          k = Math.min(r.aantal - 1, af + 1);
          if (k <= af) break;
        }
        const y = r.grens(k);
        const plek = r.start(y);
        if (!plek) break;
        const px = volgende(false) - (y + schuif);
        breuken.push({ soort: 'regel', ...plek, px });
        schuif += px;
        af = k;
        gesplitst = true;
      }
    }
    if (gesplitst) {
      eerste = i++;
      continue;
    }
    // Anders gaat het hele stuk mee, met de koppen die er direct boven staan.
    let j = i;
    while (stukken[j].bijVorige && j - 1 > eerste) j--;
    if (stukken[j].bijVorige && j - 1 === eerste) j = i;
    if (j === eerste) {
      // Hoger dan een heel vel: dan wordt dit vel hoger, want knippen kan hier niet.
      vel().hoogte = bottom + schuif + VEL.onder - vel().top;
      i++;
      continue;
    }
    naarBoven(j, volgende(false), vak(stukken[j].begin).top);
    eerste = i = j;
  }
  return { breuken, vellen };
}

/** Zet het papier op A4-breedte. Past dat net niet, dan wordt het hele vel kleiner: dezelfde
 *  regels als in de PDF. Geeft false op een telefoon, waar de tekst gewoon doorloopt. */
function zetBreedte(papier: HTMLElement): boolean | null {
  const o = papier.parentElement!;
  const s = getComputedStyle(o);
  const breed = o.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight);
  if (!breed) return null;
  const a4 = breed >= SMAL;
  papier.classList.toggle('is-a4', a4);
  papier.style.setProperty('zoom', a4 && breed < VEL.breed ? String(Math.floor((breed / VEL.breed) * 1000) / 1000) : '');
  return a4;
}

/** Per hoofdkop het nummer van zijn vel. */
export function kopPaginas(blad: HTMLElement, vellen: Vel[]): number[] {
  const o = blad.getBoundingClientRect();
  const schaal = o.width / VEL.breed || 1;
  return [...blad.querySelectorAll('h1')].map((h) => {
    const y = (h.getBoundingClientRect().top - o.top) / schaal;
    return Math.max(1, vellen.filter((v) => v.top <= y).length);
  });
}

/** Alleen de breedte bijhouden, voor een document dat al uit losse vellen bestaat. */
export function volgBreedte(papier: HTMLElement, toon: (a4: boolean) => void): () => void {
  const doe = () => {
    const a4 = zetBreedte(papier);
    if (a4 !== null) toon(a4);
  };
  const kijker = new ResizeObserver(doe);
  kijker.observe(papier.parentElement!);
  return () => kijker.disconnect();
}

/** Houdt de vellen bij: opnieuw meten als de breedte, een lettertype of een beeld verandert.
 *  `plaats` zet de ruimte in de tekst (altijd met de klassen uit VELLEN_CSS), `toon` krijgt de
 *  vellen, of null op een smal scherm. `klaar` volgt als alles op zijn plek staat. */
export function volgVellen(papier: HTMLElement, blad: HTMLElement, plaats: (b: Breuk[], vellen: Vel[] | null) => void, toon: (v: Vel[] | null) => void, klaar?: (v: Vel[]) => void): { meet: () => void; nu: () => void; stop: () => void } {
  let beeld = 0;
  let klok = 0;
  let stil = false;
  let vorigeVellen = '';

  const doe = () => {
    if (stil || !papier.isConnected) return;
    const a4 = zetBreedte(papier);
    if (a4 === null) return;
    if (!a4) {
      papier.classList.remove('is-verdeeld');
      papier.style.removeProperty('--vellen');
      plaats([], null);
      if (vorigeVellen !== '') toon(null);
      vorigeVellen = '';
      return;
    }
    // De hoogte (--vellen) blijft staan tijdens het meten, anders springt de pagina.
    papier.classList.remove('is-verdeeld');
    const { breuken, vellen } = verdeel(blad);
    plaats(breuken, vellen);
    papier.classList.add('is-verdeeld');
    const laatste = vellen[vellen.length - 1];
    papier.style.setProperty('--vellen', px(laatste.top + laatste.hoogte));
    const nu = JSON.stringify(vellen);
    if (nu !== vorigeVellen) toon(vellen);
    vorigeVellen = nu;
    klaar?.(vellen);
  };
  // Vóór de volgende keer tekenen, en nog eens als losse onderdelen (beelden, velden) bij zijn.
  const meet = () => {
    cancelAnimationFrame(beeld);
    beeld = requestAnimationFrame(doe);
    window.clearTimeout(klok);
    klok = window.setTimeout(doe, 150);
  };

  const kijker = new ResizeObserver(meet);
  kijker.observe(papier.parentElement!);
  blad.addEventListener('load', meet, true);
  document.fonts.addEventListener('loadingdone', meet);
  meet();
  return {
    meet,
    nu: doe,
    stop: () => {
      stil = true;
      cancelAnimationFrame(beeld);
      window.clearTimeout(klok);
      kijker.disconnect();
      blad.removeEventListener('load', meet, true);
      document.fonts.removeEventListener('loadingdone', meet);
    }
  };
}

// ---------- ruimte neerzetten ----------

export function maakRegel(hoogte: number): HTMLElement {
  const s = document.createElement('span');
  s.className = 'ok-vel-regel';
  s.style.setProperty('--vel', px(hoogte));
  return s;
}

export function maakRij(rij: HTMLElement, hoogte: number): HTMLElement {
  const tr = document.createElement('tr');
  const td = document.createElement('td');
  tr.className = 'ok-vel-rij';
  td.colSpan = [...(rij as HTMLTableRowElement).cells].reduce((n, c) => n + c.colSpan, 0) || 1;
  td.style.setProperty('--vel', px(hoogte));
  tr.append(td);
  return tr;
}

export function zetRuimte(el: HTMLElement, soort: 'marge' | 'pagina', hoogte: number): void {
  el.classList.add(`ok-vel-${soort}`);
  el.style.setProperty('--vel', px(hoogte));
}

export function wisRuimte(blad: ParentNode): void {
  for (const el of blad.querySelectorAll<HTMLElement>('.ok-vel-marge, .ok-vel-pagina')) {
    el.classList.remove('ok-vel-marge', 'ok-vel-pagina');
    el.style.removeProperty('--vel');
  }
}

/** Voor HTML die niet door een editor wordt beheerd (Papier.tsx). */
export function plaatsInHtml(blad: HTMLElement, breuken: Breuk[]): void {
  wisRuimte(blad);
  // Gesplitste tekst blijft gesplitst: `breuken` verwijst naar die stukken.
  blad.querySelectorAll('.ok-vel-rij, .ok-vel-regel').forEach((el) => el.remove());
  // Van achter naar voren, zodat posities in dezelfde tekst blijven kloppen.
  for (const b of [...breuken].reverse()) {
    if (b.soort === 'regel') {
      const voor = b.knoop instanceof Text && b.positie > 0 ? b.knoop.splitText(b.positie) : b.knoop;
      voor.parentNode!.insertBefore(maakRegel(b.px), voor);
    } else if (b.soort === 'rij') b.el.before(maakRij(b.el, b.px));
    else zetRuimte(b.el, b.soort, b.px);
  }
}

// Bij het meten verdwijnt de ruimte tussen de vellen heel even. overflow-anchor staat daarom uit:
// anders 'corrigeert' de browser de scrollstand met precies die ruimte en springt het beeld.
// .is-a4 = het papier heeft vellen; .is-verdeeld = de ruimte ertussen telt mee (tijdens het
// meten even niet). --vel-tussen is de kleur tussen twee vellen.
export const VELLEN_CSS = `
.ok-vel-regel, .ok-vel-rij { display: none; }
.is-a4 { overflow-anchor: none; position: relative; box-sizing: border-box; width: 210mm !important; max-width: none !important; }
.is-a4 .ok-blad { min-height: var(--vellen, 297mm) !important; --rand: ${VEL.zij}px; padding: 27mm var(--rand) 0; background: none; text-rendering: geometricPrecision; }
.is-a4 .ok-blad.ProseMirror { white-space: pre-wrap; }
.is-a4 .ok-vb { margin-block: -27mm 0; }
.is-a4 .ok-blad .ok-pagina { height: 1px; margin-block: 0; border: 0; background: none; }
.is-a4 .tableWrapper { overflow: visible; }
.is-a4.is-verdeeld .ok-blad .ok-vel-marge { margin-top: var(--vel) !important; }
.is-a4.is-verdeeld .ok-blad .ok-vel-pagina { height: var(--vel); }
.is-a4.is-verdeeld .ok-vel-regel { display: block; height: var(--vel); user-select: none; }
.is-a4.is-verdeeld .ok-vel-rij { display: table-row; }
.is-a4 .ok-blad .ok-vel-rij td { height: var(--vel); padding: 0; border-width: 0; background: none; }
.ok-vellen { position: absolute; inset: 0; z-index: 1; pointer-events: none; user-select: none; }
.ok-vellen > * { position: absolute; left: 0; right: 0; }
.ok-vellen > .ok-vel-kop, .ok-vellen > .ok-vel-voet { background: #fff; }
.ok-vel-tussen { display: grid; place-items: center; height: ${VEL.tussen}px; background: var(--vel-tussen, #ebe7e2); font-size: 11px; color: var(--vel-tekst, transparent); }
.is-a4.is-bladen { overflow: visible; background: none; }
.is-bladen .ok-vel { overflow: clip; border-radius: 2px; }
.is-bladen .ok-vel + .ok-vel { margin-top: ${VEL.tussen}px; }
.is-a4.is-bladen .ok-blad { min-height: 0 !important; padding: 0; }
.is-a4.is-bladen .ok-vb { margin: 0; }
`;
