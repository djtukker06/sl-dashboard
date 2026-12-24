import { hoofdkoppen, KLEUREN, MATEN } from './doc';
import { inVellen, VEL, type Deel } from './indeling';
import { handtekeningSvg } from './kern';
import type { Handtekening, Inhoud, Knoop, Markering } from './model';
import { veldLabel } from './velden';

// Het document als HTML. Eén bron voor het voorbeeld in het dashboard, de ondertekenpagina en
// de PDF, zodat de ontvanger precies ziet wat er in de PDF komt. De editor gebruikt dezelfde
// klassen en DOCUMENT_CSS. Alle tekst gaat door esc(); attributen komen alleen uit de vaste
// lijsten van doc.ts, nooit rechtstreeks uit de database of de browser.

export function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export function handtekeningHtml(h: Handtekening): string {
  return h.soort === 'getekend' ? handtekeningSvg(h) : `<span class="ok-getypt">${esc(h.tekst)}</span>`;
}

export interface Ondertekening {
  naam: string;
  bedrijfsnaam: string;
  /** Al opgemaakt, bv. "16 december 2026". */
  datum: string;
  handtekening: Handtekening;
}

export interface WeergaveOpties {
  /** Het adres van een afbeelding (een route, of een data-URI in de PDF). */
  beeld: (naam: string) => string;
  ondertekening?: Ondertekening | null;
  /** Paginanummers voor de inhoudsopgave (alleen in de PDF bekend). */
  paginas?: ReadonlyMap<string, number> | null;
  /** Lege velden en screenshotvakken tonen: alleen in een concept. */
  concept?: boolean;
  /** Opbouwen als losse A4-vellen, volgens de indeling van de editor (als die er is). */
  vel?: { koptekst: string; voet: string; beeldmerk: string };
}

const getal = (v: unknown, anders: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : anders);
const klas = (...k: (string | false | null | undefined)[]): string => {
  const s = k.filter(Boolean).join(' ');
  return s ? ` class="${s}"` : '';
};
const lijn = (a: Knoop['attrs']): string => (['center', 'right', 'justify'].includes(a?.textAlign as string) ? ` style="text-align:${a!.textAlign}"` : '');

export function documentHtml(inhoud: Inhoud, o: WeergaveOpties): string {
  const tekstVan = (k: Knoop): string => (k.type === 'text' ? (k.text ?? '') : k.type === 'veld' ? (inhoud.waarden[k.attrs!.id as string] ?? '') : ' ');
  const koppen = hoofdkoppen(inhoud.doc, tekstVan);
  const bladen = o.vel && inhoud.indeling ? inVellen(inhoud.doc, inhoud.indeling) : null;
  const deelVan = (k: Knoop): Deel | undefined => bladen?.delen.get(k);
  /** Klassen voor een alinea of lijstpunt dat over twee vellen loopt. */
  const gedeeld = (k: Knoop) => [deelVan(k)?.vervolg && 'ok-vervolg', deelVan(k)?.gaatDoor && 'ok-gaatdoor'];
  const kopId = (k: Knoop) => (deelVan(k)?.vervolg ? undefined : koppen.alle.get(deelVan(k)?.bron ?? k));
  const paginas = bladen ? new Map(bladen.vellen.flatMap((v, i) => v.knopen.flatMap((k) => (kopId(k) ? [[kopId(k)!, i + 1] as const] : [])))) : o.paginas;

  function veld(id: string): string {
    const w = inhoud.waarden[id];
    if (w) return esc(w).replace(/@/g, '@<wbr>');
    return o.concept ? `<span class="ok-leeg">${esc(veldLabel(id))}</span>` : '–';
  }

  function regelHtml(k: Knoop): string {
    let html = k.type === 'text' ? esc(k.text ?? '') : k.type === 'veld' ? veld(k.attrs!.id as string) : k.type === 'hardBreak' ? '<br>' : '';
    for (const m of k.marks ?? []) {
      const a = m.attrs ?? {};
      if (m.type === 'bold') html = `<strong>${html}</strong>`;
      else if (m.type === 'italic') html = `<em>${html}</em>`;
      else if (m.type === 'underline') html = `<u>${html}</u>`;
      else if (m.type === 'strike') html = `<s>${html}</s>`;
      else if (m.type === 'link') html = `<a href="${esc(String(a.href))}" target="_blank" rel="noopener noreferrer nofollow">${html}</a>`;
      else if (m.type === 'kleur' && Object.hasOwn(KLEUREN, String(a.kleur))) html = `<span class="ok-kl-${a.kleur}">${html}</span>`;
      else if (m.type === 'grootte' && MATEN.includes(a.maat as 8)) html = `<span style="font-size:${Number(a.maat) / 10}em">${html}</span>`;
      else if (m.type === 'pil') html = `<span${klas('ok-pil', a.vol === true && 'ok-pil-vol')}>${html}</span>`;
    }
    return html;
  }
  const regels = (k: Knoop): string => (k.content ?? []).map(regelHtml).join('');
  const kinderen = (k: Knoop): string => (k.content ?? []).map(blok).join('');

  function beeld(k: Knoop): string {
    const a = k.attrs ?? {};
    const stijl = ` style="width:${Math.min(100, Math.max(20, getal(a.breedte, 100)))}%"`;
    if (!a.naam) {
      return o.concept
        ? `<figure${klas('ok-beeld', 'ok-beeld-leeg', a.staand === true && 'is-staand')}${stijl}><strong>[Screenshot]</strong><span>${esc(String(a.hint ?? ''))}</span></figure>`
        : '';
    }
    const merken = (Array.isArray(a.markeringen) ? (a.markeringen as Markering[]) : [])
      .map((m, i) => `<span class="ok-merk" style="left:${getal(m.x, 0)}%;top:${getal(m.y, 0)}%;width:${getal(m.w, 0)}%;height:${getal(m.h, 0)}%"><b>${i + 1}</b></span>`)
      .join('');
    return `<figure class="ok-beeld"${stijl}><img src="${esc(o.beeld(String(a.naam)))}" alt="${esc(String(a.alt ?? ''))}">${merken}</figure>`;
  }

  function opgave(k: Knoop): string {
    if (!koppen.opgave.length) return '';
    return `<nav class="ok-opgave">${koppen.opgave
      .slice(...(deelVan(k)?.regels ?? [0]))
      .map(
        (r) =>
          `<a href="#${r.id}"><span class="ok-opgave-nr">${r.nummer ?? ''}</span><span>${esc(r.tekst)}</span>${paginas?.has(r.id) ? `<span class="ok-opgave-pg">${paginas.get(r.id)}</span>` : ''}</a>`
      )
      .join('')}</nav>`;
  }

  function ondertekening(): string {
    const t = o.ondertekening;
    const rij = (label: string, waarde: string) => `<div><dt>${label}</dt><dd>${waarde}</dd></div>`;
    const leeg = '<span class="ok-lijntje"></span>';
    const vet = (w: string | undefined) => (w ? `<strong>${esc(w)}</strong>` : leeg);
    return (
      '<section class="ok-teken"><h2>Ondertekening</h2><p class="ok-st-label">NAMENS OPDRACHTGEVER</p>' +
      `<div class="ok-teken-vak"><dl>${rij('Naam', vet(t?.naam))}${rij('Bedrijfsnaam', vet(t?.bedrijfsnaam ?? inhoud.waarden.bedrijfsnaam))}${rij('Datum', vet(t?.datum))}</dl>` +
      `<div><span class="ok-teken-label">Handtekening</span><div class="ok-inktvak">${t ? handtekeningHtml(t.handtekening) : ''}</div></div></div></section>`
    );
  }

  function blok(k: Knoop): string {
    const a = k.attrs ?? {};
    switch (k.type) {
      case 'paragraph':
        return `<p${klas(['klein', 'label', 'kolomkop', 'kolomkop-groen'].includes(a.stijl as string) && `ok-st-${a.stijl}`, ...gedeeld(k))}${lijn(a)}>${regels(k) || '<br>'}</p>`;
      case 'heading': {
        const n = a.level === 1 || a.level === 3 ? a.level : 2;
        const id = kopId(k);
        return `<h${n}${id ? ` id="${id}"` : ''}${klas(a.nummer === true && !deelVan(k)?.vervolg && 'ok-nr', ...gedeeld(k))}${lijn(a)}>${regels(k)}</h${n}>`;
      }
      case 'bulletList':
        return `<ul>${kinderen(k)}</ul>`;
      case 'orderedList':
        return `<ol${klas(a.stijl === 'markering' && 'ok-merklijst')}${getal(a.start, 1) > 1 ? ` start="${getal(a.start, 1)}" style="counter-reset:punt ${getal(a.start, 1) - 1}"` : ''}>${kinderen(k)}</ol>`;
      case 'listItem':
        return `<li${klas(deelVan(k)?.vervolg && 'ok-vervolg')}>${kinderen(k)}</li>`;
      case 'blockquote':
        return `<blockquote>${kinderen(k)}</blockquote>`;
      case 'horizontalRule':
        return '<hr>';
      case 'table': {
        const maten = (k.content?.[0]?.content ?? []).flatMap((c) => (c.attrs?.colwidth as number[] | null) ?? Array<number>(getal(c.attrs?.colspan, 1)).fill(0));
        const som = maten.reduce((x, y) => x + y, 0);
        // Breedtes als percentage: dezelfde verhouding op het scherm, op de telefoon en op papier.
        const cols = som && maten.every(Boolean) ? `<colgroup>${maten.map((m) => `<col style="width:${Math.round((m / som) * 1000) / 10}%">`).join('')}</colgroup>` : '';
        return `<table${klas(a.kaal === true && 'ok-kaal')}>${cols}<tbody>${kinderen(k)}</tbody></table>`;
      }
      case 'tableRow':
        return `<tr>${kinderen(k)}</tr>`;
      case 'tableCell':
      case 'tableHeader': {
        const t = k.type === 'tableCell' ? 'td' : 'th';
        const span = (['colspan', 'rowspan'] as const).map((n) => (getal(a[n], 1) > 1 ? ` ${n}="${getal(a[n], 1)}"` : '')).join('');
        return `<${t}${span}>${kinderen(k)}</${t}>`;
      }
      case 'kolommen':
        return `<div class="ok-kolommen">${kinderen(k)}</div>`;
      case 'kolom':
        return `<div class="ok-kolom ok-kolom-${['groen', 'kader', 'vlak'].includes(a.soort as string) ? a.soort : 'gewoon'}">${kinderen(k)}</div>`;
      case 'beeld':
        return beeld(k);
      case 'balken':
        return '<div class="ok-balken"><i></i><i></i><i></i><i></i></div>';
      case 'pagina':
        return '<div class="ok-pagina"></div>';
      case 'inhoudsopgave':
        return opgave(k);
      case 'ondertekening':
        return ondertekening();
      case 'voorblad':
        return `<section class="ok-vb">${kinderen(k)}</section>`;
      case 'vbLabel':
        return `<p class="ok-vb-label">${regels(k)}</p>`;
      case 'vbTitel':
        return `<p class="ok-vb-titel">${regels(k)}</p>`;
      case 'vbTekst':
        return `<p class="ok-vb-tekst">${regels(k)}</p>`;
      case 'vbVoet':
        return `<div class="ok-vb-voet">${kinderen(k)}</div>`;
      case 'vbCel':
        return `<span>${regels(k)}</span>`;
      default:
        return '';
    }
  }

  if (bladen) {
    const { koptekst, voet, beeldmerk } = o.vel!;
    return `<article class="ok-blad ok-bladen">${bladen.vellen
      .map(
        (v, i) =>
          `<section${klas('ok-vel', v.auto && 'is-auto', v.lang && 'is-lang', v.voorblad && 'is-voorblad')}><div class="ok-vel-in">${v.knopen.map(blok).join('')}</div>${
            v.voorblad
              ? ''
              : `<div class="ok-vel-kop"><div><img src="${esc(beeldmerk)}" alt=""><span>${esc(koptekst)}</span></div></div><div class="ok-vel-voet"><span>${esc(voet)}</span><span>${i + 1}</span></div>`
          }</section>`
      )
      .join('')}</article>`;
  }
  return `<article class="ok-blad">${kinderen(inhoud.doc)}</article>`;
}

// De opmaak van het papier, overgenomen uit het Word-sjabloon: Manrope 10 punt, marges van 22 mm
// en dezelfde kleuren. Op het scherm staat het blad in een container 'papier' (Papier.tsx, de
// editor), zodat de smalle weergave volgt uit de breedte van het papier, niet van het scherm.
// --rand is de binnenmarge van het blad; in de PDF is die 0 (daar doet @page de marges).
export const DOCUMENT_CSS = `
.ok-blad { --rand: 22mm; position: relative; counter-reset: kop1 kop2; width: 100%; max-width: 210mm; margin: 0 auto; padding: 24mm var(--rand); background: #fff; font-family: 'Manrope', system-ui, sans-serif; color: #1f1f1f; font-size: 10pt; line-height: 1.65; text-align: left; overflow-wrap: break-word; hyphens: manual; font-variant-numeric: lining-nums; font-feature-settings: normal; }
.ok-blad * { box-sizing: border-box; }
.ok-blad :where(h1, h2, h3, p, ul, ol, dl, dd, figure, blockquote, table) { margin: 0; padding: 0; }
.ok-blad p { margin-bottom: .9em; orphans: 2; widows: 2; }
.ok-blad strong { font-weight: 700; }
.ok-blad a { color: inherit; text-decoration: underline; text-underline-offset: .18em; text-decoration-thickness: .06em; }
.ok-blad h1, .ok-blad h2, .ok-blad h3 { color: #1f1f1f; font-weight: 700; break-after: avoid; text-wrap: balance; }
.ok-blad h1 { margin-bottom: .6em; font-size: 1.9em; line-height: 1.25; letter-spacing: -.02em; }
.ok-blad * + h1 { margin-top: 1.1em; }
.ok-blad h2 { margin: 1.5em 0 .5em; font-size: 1.15em; line-height: 1.4; letter-spacing: -.005em; }
.ok-blad h3 { margin: 1.3em 0 .4em; font-size: 1em; line-height: 1.5; }
.ok-blad h1.ok-nr { counter-increment: kop1; counter-reset: kop2; }
.ok-blad h2.ok-nr { counter-increment: kop2; }
.ok-blad h1.ok-nr::before, .ok-blad h2.ok-nr::before { margin-right: .55em; font-weight: 400; color: #8c8981; }
.ok-blad h1.ok-nr::before { content: counter(kop1); }
.ok-blad h2.ok-nr::before { content: counter(kop2); }
.ok-blad ul, .ok-blad ol { list-style: none; margin-bottom: .9em; }
.ok-blad ol { counter-reset: punt; }
.ok-blad li { position: relative; padding-left: 1.7em; }
.ok-blad li p { margin-bottom: .3em; }
.ok-blad li > ul, .ok-blad li > ol { margin: .2em 0 .3em; }
.ok-blad ul > li::before { content: ''; position: absolute; left: .55em; top: .66em; width: .36em; height: .36em; border-radius: 50%; background: #1f1f1f; }
.ok-blad ol > li { counter-increment: punt; }
.ok-blad ol > li::before { content: counter(punt) '.'; position: absolute; left: 0; font-variant-numeric: tabular-nums; }
.ok-blad ol.ok-merklijst > li::before { content: counter(punt); left: 0; top: .2em; display: grid; place-items: center; width: 1.35em; height: 1.35em; border-radius: 50%; background: #e4572e; color: #fff; font-size: .82em; line-height: 1; font-weight: 700; }
.ok-blad blockquote { margin: 1.2em 0; padding: 1em 1.3em; background: #f6f4f0; }
.ok-blad blockquote > :last-child, .ok-kolom > :last-child, .ok-blad td > :last-child, .ok-blad th > :last-child { margin-bottom: 0; }
.ok-blad hr { margin: 1.8em 0; border: 0; border-top: 1px solid #e2dfd8; }
.ok-blad .ok-st-klein { font-size: .88em; line-height: 1.55; color: #55534e; }
.ok-blad .ok-st-label { margin-bottom: 1em; font-size: .75em; line-height: 1.5; font-weight: 700; letter-spacing: .06em; color: #55534e; }
.ok-blad .ok-st-kolomkop, .ok-blad .ok-st-kolomkop-groen { margin-bottom: .95em; padding-bottom: .5em; border-bottom: 1.5pt solid currentColor; font-size: .8em; line-height: 1.5; font-weight: 700; letter-spacing: .07em; color: #1f1f1f; break-after: avoid; }
.ok-blad .ok-st-kolomkop-groen, .ok-kolom-groen .ok-st-kolomkop { color: #2f6b4f; }
.ok-kl-grijs { color: #8c8981; } .ok-kl-groen { color: #2f6b4f; } .ok-kl-oranje { color: #e4572e; } .ok-kl-bruin { color: #8a5f2b; }
.ok-pil { display: inline-block; padding: .45em 1em; font-size: .8em; line-height: 1.4; font-weight: 700; }
.ok-pil-vol { background: #1f1f1f; color: #fff; }
.ok-leeg { padding: 0 .3em; border-radius: .2em; background: #f3ead9; color: #7a5623; }

.ok-kolommen { display: flex; align-items: stretch; gap: 8mm; margin: 1.6em 0; }
.ok-kolommen + .ok-kolommen { margin-top: -.5em; }
.ok-kolom { flex: 1 1 0; min-width: 0; font-size: .92em; line-height: 1.55; break-inside: avoid; }
.ok-kolom ul > li::before { background: #a9a69e; }
.ok-kolom li { padding-left: 1.9em; }
.ok-kolom li p { margin-bottom: .7em; }
.ok-kolom * + .ok-st-kolomkop, .ok-kolom * + .ok-st-kolomkop-groen { margin-top: 2.2em; }
.ok-kolom-groen { color: #1f3d2f; }
.ok-kolom-groen ul > li::before { background: #8fa89a; }
.ok-kolom-kader { padding: 5mm 6mm 6mm; border: 1.25pt solid #1f1f1f; }
.ok-kolom-vlak { padding: 5mm 6mm; border: 1px solid #e2dfd8; background: #f6f4f0; }
.ok-kolom-vlak p { margin-bottom: .45em; }
.ok-kolom-vlak .ok-st-label { margin-bottom: .9em; }
.ok-kolom-vlak .ok-st-klein { margin-top: .9em; }

.ok-beeld { position: relative; margin: 1.4em auto !important; break-inside: avoid; }
.ok-beeld img { display: block; width: 100%; height: auto; border: 1px solid #e2dfd8; }
.ok-kolom .ok-beeld:first-child { margin-top: 0 !important; }
.ok-beeld-leeg { display: grid; align-content: center; justify-items: center; gap: .5em; min-height: 95mm; padding: 8mm; border: 1px solid #e2dfd8; background: #f6f4f0; color: #6f6c65; text-align: center; }
.ok-beeld-leeg span { max-width: 46ch; font-size: .82em; line-height: 1.5; }
.ok-beeld-leeg.is-staand { min-height: 150mm; }
.ok-merk { position: absolute; border: 2pt solid #e4572e; border-radius: 50%; }
.ok-merk b { position: absolute; left: 14.6%; top: 14.6%; display: grid; place-items: center; width: 1.7em; height: 1.7em; border-radius: 50%; background: #e4572e; color: #fff; font-size: 8.5pt; line-height: 1; font-weight: 700; transform: translate(-50%, -50%); }
.ok-balken { display: grid; gap: 2mm; margin: 0 0 1.4em; }
.ok-balken i { display: block; height: 3.2mm; background: #eeebe4; }
.ok-balken i:nth-child(1) { width: 88%; } .ok-balken i:nth-child(2) { width: 70%; }
.ok-balken i:nth-child(3) { width: 78%; background: #e3dfd7; } .ok-balken i:nth-child(4) { width: 52%; background: #e3dfd7; }

.ok-blad table { width: 100%; margin: 1.2em 0 1.6em; border-collapse: collapse; table-layout: fixed; font-size: .95em; }
.ok-blad tr { break-inside: avoid; }
.ok-blad td, .ok-blad th { position: relative; padding: .65em .9em; border: 1px solid #e2dfd8; text-align: left; vertical-align: top; font-weight: 400; }
.ok-blad th { background: #f6f4f0; font-weight: 700; }
.ok-blad table.ok-kaal td, .ok-blad table.ok-kaal th { padding: .4em .9em .4em 0; border-width: 0 0 1px; background: none; }

.ok-opgave { display: grid; margin: .4em 0 1.6em; }
.ok-opgave a { display: grid; grid-template-columns: 9mm minmax(0, 1fr) auto; gap: 0 1em; padding: .62em 0; border-bottom: 1px solid #e2dfd8; text-decoration: none; }
.ok-opgave-nr, .ok-opgave-pg { color: #8c8981; font-variant-numeric: tabular-nums; }

.ok-teken { margin-top: 2.4em; break-inside: avoid; }
.ok-teken-vak { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 2em; padding: 6mm; border: 1px solid #e2dfd8; background: #f6f4f0; }
.ok-teken-vak dl { display: grid; gap: .55em; align-content: start; }
.ok-teken-vak dl > div { display: grid; grid-template-columns: 7.5em minmax(0, 1fr); gap: 1em; align-items: baseline; }
.ok-teken-vak dt, .ok-teken-label { display: block; font-size: .93em; color: #6f6c65; }
.ok-lijntje { display: inline-block; width: 100%; height: 1em; border-bottom: 1.5px dotted #b9b2a9; }
.ok-inktvak { display: flex; align-items: flex-end; height: 6.6em; padding: .3em .2em .5em; border-bottom: 1.5px solid #1f1f1f; }
.ok-inkt { display: block; width: 100%; height: 100%; max-height: 5.8em; }
.ok-getypt { font-family: 'SL Handschrift', cursive; font-size: 2.7em; line-height: 1.15; color: #16223d; overflow: hidden; white-space: nowrap; }

.ok-vb { position: relative; display: flex; flex-direction: column; min-height: 297mm; margin: -24mm calc(var(--rand) * -1) 24mm; padding: 108mm 22mm 14mm; background: #1f1f1f url('/brand/document/voorblad.webp') top center / 100% auto no-repeat; color: #bdb9b0; }
.ok-blad .ok-vb p { margin: 0; }
.ok-blad .ok-vb-label { font-size: .9em; letter-spacing: .06em; color: #a8a49b; }
.ok-blad .ok-vb .ok-vb-titel { margin: 4mm 0 8mm; font-size: 3.8em; line-height: 1.06; font-weight: 700; letter-spacing: -.03em; color: #e6e3dc; text-wrap: balance; }
.ok-blad .ok-vb-tekst { max-width: 126mm; font-size: 1.2em; line-height: 1.55; }
.ok-vb-voet { display: flex; gap: 6mm; margin-top: auto; padding-top: 4mm; border-top: 1px solid #3a3a3a; font-size: .85em; color: #a8a49b; }
.ok-vb-voet > * { flex: 1 1 0; min-width: 0; text-align: center; }
.ok-vb-voet > :first-child { text-align: left; }
.ok-vb-voet > :last-child { text-align: right; }
.ok-vb .ok-leeg { background: #4a3c26; color: #f0d9b1; }
.ok-pagina { height: 0; margin: 14mm calc(var(--rand) * -1); border-top: 1px solid #d8d4cc; }
.ok-blad .ok-pagina + h1, .ok-blad .ok-vb + h1 { margin-top: 0; }

.ok-bladen { --rand: ${VEL.zij}px; max-width: none; padding: 0; background: none; text-rendering: geometricPrecision; }
.ok-vel { position: relative; width: 210mm; height: 297mm; padding: 27mm var(--rand) 0; background: #fff; }
.ok-vel.is-lang { height: auto; min-height: 297mm; padding-bottom: ${VEL.onder}px; }
.ok-vel.is-voorblad { padding: 0; }
.ok-bladen .ok-vb { height: 297mm; margin: 0; }
.ok-vel.is-lang .ok-vb { height: auto; }
.ok-vel.is-auto > .ok-vel-in > :first-child { margin-top: 0 !important; }
.ok-blad .ok-vervolg { margin-top: 0; }
.ok-blad .ok-gaatdoor { text-align-last: auto; }
.ok-blad .ok-gaatdoor[style*='justify'] { text-align-last: justify; }
.ok-blad li.ok-vervolg { counter-increment: none; }
.ok-blad li.ok-vervolg::before { content: none; }
.ok-vel-kop, .ok-vel-voet { font: 400 7.5pt/1.4 'Manrope', system-ui, sans-serif; color: #8c8981; padding: 0 22mm; }
.ok-vel-kop { height: 27mm; }
.ok-vel-kop > div { display: flex; align-items: flex-end; justify-content: space-between; gap: 8mm; height: 19mm; padding-bottom: 2.4mm; border-bottom: .5pt solid #e2dfd8; }
.ok-vel-kop img { display: block; width: 5.86mm; height: 5.92mm; }
.ok-vel-voet { display: flex; align-items: center; justify-content: space-between; height: 21mm; }
.ok-vel > .ok-vel-kop, .ok-vel > .ok-vel-voet { position: absolute; left: 0; right: 0; }
.ok-vel > .ok-vel-kop { top: 0; }
.ok-vel > .ok-vel-voet { bottom: 0; }
@container papier (max-width: 620px) {
  .ok-blad { --rand: 20px; padding-block: 32px; font-size: 15px; }
  .ok-blad h1 { font-size: 1.55em; }
  .ok-kolommen { flex-direction: column; gap: 26px; }
  .ok-kolommen + .ok-kolommen { margin-top: 0; }
  .ok-vb { min-height: min(140cqw, 640px); margin-block: -32px 32px; padding: 44cqw var(--rand) 20px; }
  .ok-blad .ok-vb .ok-vb-titel { font-size: clamp(1.7em, 8.4cqw, 3em); margin: 12px 0 18px; }
  .ok-blad .ok-vb-tekst { font-size: 1.05em; margin-bottom: 32px !important; }
  .ok-vb-voet { gap: 12px; }
  .ok-beeld { width: 100% !important; }
  .ok-beeld-leeg, .ok-beeld-leeg.is-staand { min-height: 220px; }
  .ok-teken-vak { grid-template-columns: minmax(0, 1fr); padding: 20px; }
  .ok-pagina { margin-block: 36px; }
}
`;
