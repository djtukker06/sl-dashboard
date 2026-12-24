import { BEELDMERK, VOORBLAD } from './beeldmerk';
import { VEL } from './indeling';
import { koptekstVan } from './kern';
import type { Bewijs, Handtekening, Inhoud } from './model';
import { momentDatum, momentTekst } from './tekst';
import { DOCUMENT_CSS, documentHtml, esc, handtekeningHtml } from './weergave';

// De PDF: het document en, als het ondertekend is, de handtekening en een bewijspagina. Puur
// (geen env of '@/'), zodat scripts/test-ondertekenen.mjs de inhoud kan controleren.

export interface Getekend {
  documentId: string;
  inhoudSha256: string;
  handtekening: Handtekening;
  bewijs: Bewijs;
}

export interface PdfInvoer {
  inhoud: Inhoud;
  /** Leeg = nog niet ondertekend. */
  getekend: Getekend | null;
  /** Een concept toont lege velden en screenshotvakken. */
  concept?: boolean;
  /** naam → data-URI. */
  beelden: ReadonlyMap<string, string>;
  paginas?: ReadonlyMap<string, number> | null;
  /** De @font-face-regels. */
  letters: string;
}

/** Tekst als CSS-string: alles behalve letters, cijfers en spaties als code, dus nooit opmaak. */
export function cssTekst(t: string): string {
  return `"${t.replace(/[^\p{L}\p{N} ]/gu, (c) => `\\${c.codePointAt(0)!.toString(16)} `)}"`;
}

const css = (koptekst: string, voet: string, vellen: boolean) => `
${vellen ? '@page { size: A4; margin: 0; }' : ''}
@page ${vellen ? 'bewijs' : ''} { size: A4; margin: 27mm 22mm 21mm;
  @top-left { content: image-set(url("${BEELDMERK}") 8.4x); width: 14mm; vertical-align: bottom; padding-bottom: 2.4mm; border-bottom: .5pt solid #e2dfd8; margin-bottom: 8mm; }
  @top-right { content: ${cssTekst(koptekst)}; width: 152mm; text-align: right; vertical-align: bottom; padding-bottom: 2.8mm; border-bottom: .5pt solid #e2dfd8; margin-bottom: 8mm; font: 400 7.5pt 'Manrope'; color: #8c8981; }
  @bottom-left { content: ${cssTekst(voet)}; font: 400 7.5pt 'Manrope'; color: #8c8981; }
  @bottom-right { content: counter(page); font: 400 7.5pt 'Manrope'; color: #8c8981; } }
@page voorblad { margin: 0; @top-left { content: none; border: 0; } @top-right { content: none; border: 0; } @bottom-left { content: none; } @bottom-right { content: none; } }
* { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
html, body { margin: 0; padding: 0; background: #fff; }
.ok-blad { --rand: 0mm; max-width: none; padding: 0; }
.ok-vb { page: voorblad; height: 297mm; min-height: 0; margin: 0; background-image: url("${VOORBLAD}"); break-after: page; overflow: hidden; }
.ok-pagina { margin: 0; border: 0; break-after: page; }
.ok-vb + .ok-pagina { break-after: auto; }
.ok-bladen { --rand: ${VEL.zij}px; }
.ok-vel { break-after: page; break-inside: avoid; }
.ok-vel:last-child { break-after: auto; }
.ok-bladen .ok-vb { page: auto; break-after: auto; }
.bw { ${vellen ? 'page: bewijs;' : ''} break-before: page; font-family: 'Manrope'; font-size: 9.4pt; line-height: 1.55; color: #1f1f1f; }
.bw h1 { margin: 0; font-size: 19pt; line-height: 1.2; font-weight: 700; letter-spacing: -.022em; color: #1f1f1f; }
.bw p { margin: .7em 0 0; max-width: 62ch; color: #55534e; }
.bw h2 { margin: 2.1em 0 .4em; font-size: 10.8pt; font-weight: 700; color: #1f1f1f; break-after: avoid; }
.bw table { width: 100%; border-collapse: collapse; break-inside: avoid; }
.bw td { padding: .55em 0; border-top: 1px solid #e2dfd8; vertical-align: top; overflow-wrap: anywhere; }
.bw tr:last-child td { border-bottom: 1px solid #e2dfd8; }
.bw td:first-child { width: 34%; padding-right: 1.5em; color: #6d6863; }
.bw .code { font-size: 8pt; letter-spacing: .01em; font-variant-numeric: tabular-nums; }
.bw .inkt { display: flex; align-items: center; height: 22mm; width: 72mm; }
.bw .inkt .ok-inkt { max-height: 22mm; }
`;

function tabel(rijen: [string, string][]): string {
  return `<table>${rijen.map(([l, w]) => `<tr><td>${esc(l)}</td><td>${w}</td></tr>`).join('')}</table>`;
}

function bewijsHtml(titel: string, i: Getekend): string {
  const b = i.bewijs;
  const tijd = (iso: string | null, leeg: string) => (iso ? esc(momentTekst(iso, true)) : leeg);
  return (
    '<section class="bw"><h1>Ondertekeningsbewijs</h1>' +
    '<p>Deze pagina hoort bij het voorgaande document en legt vast wie het heeft ondertekend, wanneer en hoe. Alle tijden zijn Nederlandse tijd.</p>' +
    '<h2>Document</h2>' +
    tabel([
      ['Titel', esc(titel)],
      ['Document-ID', `<span class="code">${esc(i.documentId)}</span>`],
      ['SHA-256 van de tekst', `<span class="code">${esc(i.inhoudSha256)}</span>`]
    ]) +
    '<h2>Ondertekenaar</h2>' +
    tabel([
      ['Naam', esc(b.naam)],
      ['Bedrijfsnaam', esc(b.bedrijfsnaam)],
      ['E-mailadres', esc(b.email)],
      ['Handtekening', `<div class="inkt">${handtekeningHtml(i.handtekening)}</div>`],
      ['Soort', i.handtekening.soort === 'getekend' ? 'Getekend op het scherm' : 'Getypte naam als handtekening'],
      ['Verklaring', esc(b.akkoord)]
    ]) +
    '<h2>Verloop</h2>' +
    tabel([
      ['Verstuurd', tijd(b.verzondenOp, 'Niet vastgelegd')],
      ['E-mailadres bevestigd', tijd(b.codeBevestigdOp, 'Geen code gevraagd; toegang via de persoonlijke link')],
      ['Voor het eerst geopend', tijd(b.bekekenOp, 'Niet vastgelegd')],
      ['Ondertekend', tijd(b.ondertekendOp, '')]
    ]) +
    '<h2>Technische gegevens</h2>' +
    tabel([
      ['IP-adres', esc(b.ip || 'Onbekend')],
      ['Apparaat', esc(b.apparaat)]
    ]) +
    '</section>'
  );
}

export function pdfHtml(i: PdfInvoer): string {
  const g = i.getekend;
  const voet = g ? `Studio Levant · Document-ID ${g.documentId}` : 'Studio Levant';
  const koptekst = koptekstVan(i.inhoud);
  return (
    `<!doctype html><html lang="nl"><head><meta charset="utf-8"><title>${esc(i.inhoud.titel)}</title>` +
    `<style>${i.letters}${DOCUMENT_CSS}${css(koptekst, voet, Boolean(i.inhoud.indeling))}</style></head><body>` +
    documentHtml(i.inhoud, {
      beeld: (naam) => i.beelden.get(naam) ?? '',
      concept: i.concept,
      paginas: i.paginas,
      vel: { koptekst, voet, beeldmerk: BEELDMERK },
      ondertekening: g && {
        naam: g.bewijs.naam,
        bedrijfsnaam: g.bewijs.bedrijfsnaam,
        datum: momentDatum(g.bewijs.ondertekendOp),
        handtekening: g.handtekening
      }
    }) +
    (g ? bewijsHtml(i.inhoud.titel, g) : '') +
    '</body></html>'
  );
}
