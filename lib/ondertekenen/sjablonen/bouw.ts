import type { Knoop, Merk } from '../model';

// Korte bouwstenen om een sjabloon in code te schrijven. In tekst:
//   **vet**        vette tekst
//   {bedrijfsnaam} een invulveld (zie velden.ts)
//   [tekst]        voorbeeldtekst: in de editor gemarkeerd, één klik en je typt eroverheen

function regel(t: string): Knoop[] {
  const uit: Knoop[] = [];
  for (const [i, stuk] of t.split('**').entries()) {
    const marks: Merk[] | undefined = i % 2 ? [{ type: 'bold' }] : undefined;
    for (const deel of stuk.split(/(\{[a-z]+\})/)) {
      if (!deel) continue;
      const veld = /^\{([a-z]+)\}$/.exec(deel);
      uit.push(veld ? { type: 'veld', attrs: { id: veld[1] }, ...(marks ? { marks } : {}) } : { type: 'text', text: deel, ...(marks ? { marks } : {}) });
    }
  }
  return uit;
}
const met = (type: string, t: string, attrs?: Record<string, unknown>): Knoop => ({ type, ...(attrs ? { attrs } : {}), ...(t ? { content: regel(t) } : {}) });

export const p = (t: string, stijl: string | null = null): Knoop => met('paragraph', t, stijl ? { stijl } : undefined);
export const h1 = (t: string, nummer = true): Knoop => met('heading', t, { level: 1, nummer });
export const h2 = (t: string, nummer = false): Knoop => met('heading', t, { level: 2, nummer });
const item = (t: string): Knoop => ({ type: 'listItem', content: [p(t)] });
export const punten = (...t: string[]): Knoop => ({ type: 'bulletList', content: t.map(item) });
export const stappen = (...t: string[]): Knoop => ({ type: 'orderedList', content: t.map(item) });
/** Oranje bolletjes die bij de markeringen op de screenshot horen. */
export const markeringen = (...t: string[]): Knoop => ({ type: 'orderedList', attrs: { stijl: 'markering' }, content: t.map(item) });
export const kolom = (soort: string, ...content: Knoop[]): Knoop => ({ type: 'kolom', attrs: { soort }, content });
export const kolommen = (...content: Knoop[]): Knoop => ({ type: 'kolommen', content });
export const beeld = (hint: string, staand = false): Knoop => ({ type: 'beeld', attrs: { naam: null, hint, staand, breedte: 100, markeringen: [] } });
export const los = (type: 'pagina' | 'inhoudsopgave' | 'ondertekening' | 'balken' | 'horizontalRule'): Knoop => ({ type });
export const pillen = (...d: [string, boolean][]): Knoop => ({
  type: 'paragraph',
  content: d.flatMap(([text, vol], i) => [...(i ? [{ type: 'text', text: ' ' }] : []), { type: 'text', text, marks: [{ type: 'pil', attrs: { vol } }] }])
});
export const gekleurd = (t: string, ...marks: Merk[]): Knoop => ({ type: 'paragraph', content: [{ type: 'text', text: t, marks }] });

export function voorblad(label: string, titel: string, tekst: string, voet: [string, string, string]): Knoop {
  return {
    type: 'voorblad',
    content: [met('vbLabel', label), met('vbTitel', titel), met('vbTekst', tekst), { type: 'vbVoet', content: voet.map((v) => met('vbCel', v)) }]
  };
}

// ---------- vaste stukken uit het sjabloon (ook in het menu Invoegen) ----------
const ZIEN = [
  p('WAT ZIEN WE', 'kolomkop'),
  markeringen('[Wat er nu mis is, gekoppeld aan markering 1 op de screenshot.]', '[Tweede punt, markering 2.]'),
  punten('[Algemene observatie zonder markering.]')
];
const BETER = [p('WAT KAN BETER', 'kolomkop'), punten('[Concreet voorstel hoe het beter kan.]', '[Tweede voorstel.]')];
const opleveren = (stijl: string) => [p('WAT LEVERT HET OP', stijl), punten('[Wat het de klant oplevert, bijvoorbeeld meer boekingen of aanvragen.]', '[Tweede opbrengst.]')];

/** De drie kolommen onder een liggende screenshot. */
export const drieKolommen = (): Knoop => kolommen(kolom('gewoon', ...ZIEN), kolom('gewoon', ...BETER), kolom('groen', ...opleveren('kolomkop')));

export const onderdeelLiggend = (titel: string, intro: string, hint: string): Knoop[] => [los('pagina'), h1(titel), p(intro), beeld(hint), drieKolommen()];

export const onderdeelStaand = (titel: string, intro: string): Knoop[] => [
  los('pagina'),
  h1(titel),
  p(intro),
  kolommen(kolom('gewoon', beeld('Staande screenshot, 80 mm breed. Omcirkel de problemen in oranje met genummerde bolletjes.', true)), kolom('gewoon', ...ZIEN, ...BETER, ...opleveren('kolomkop-groen')))
];
