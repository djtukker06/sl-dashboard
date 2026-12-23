// Sjablonen voor een lege notitie in de Scratchpad: een vaste indeling om mee te beginnen. Puur en
// zonder imports (alleen types); scripts/test-notities.mjs controleert dat elk sjabloon ongewijzigd
// door de opschoning komt (dus precies zo wordt opgeslagen).
import type { Kleur, TiptapKnoop } from './kern';

export interface Sjabloon {
  id: string;
  naam: string;
  emoji: string;
  uitleg: string;
  /** Voorstel voor de titel (alleen als die nog leeg is). */
  titel: string;
  inhoud: TiptapKnoop;
}

const tekst = (t: string): TiptapKnoop => ({ type: 'text', text: t });
const p = (t?: string): TiptapKnoop => (t ? { type: 'paragraph', content: [tekst(t)] } : { type: 'paragraph' });
const kop = (t: string): TiptapKnoop => ({ type: 'heading', attrs: { level: 2 }, content: [tekst(t)] });
const punten = (...r: string[]): TiptapKnoop => ({ type: 'bulletList', content: (r.length ? r : ['']).map((t) => ({ type: 'listItem', content: [p(t)] })) });
const taken = (...r: string[]): TiptapKnoop => ({
  type: 'taskList',
  content: (r.length ? r : ['']).map((t) => ({ type: 'taskItem', attrs: { checked: false }, content: [p(t)] }))
});
const uitgelicht = (emoji: string, kleur: Kleur, t: string): TiptapKnoop => ({ type: 'uitgelicht', attrs: { kleur, emoji }, content: [p(t)] });
const uitklap = (titel: string, ...c: TiptapKnoop[]): TiptapKnoop => ({
  type: 'details',
  content: [
    { type: 'detailsSummary', content: [tekst(titel)] },
    { type: 'detailsContent', content: c.length ? c : [p()] }
  ]
});
const cel = (type: 'tableHeader' | 'tableCell', t: string): TiptapKnoop => ({ type, attrs: { colspan: 1, rowspan: 1, colwidth: null }, content: [p(t)] });
const tabel = (koppen: string[], ...rijen: string[][]): TiptapKnoop => ({
  type: 'table',
  content: [
    { type: 'tableRow', content: koppen.map((k) => cel('tableHeader', k)) },
    ...rijen.map((r): TiptapKnoop => ({ type: 'tableRow', content: r.map((c) => cel('tableCell', c)) }))
  ]
});
const doc = (...content: TiptapKnoop[]): TiptapKnoop => ({ type: 'doc', content });

export const SJABLONEN: Sjabloon[] = [
  {
    id: 'klantgesprek',
    naam: 'Klantgesprek',
    emoji: '🤝',
    uitleg: 'Wensen, afspraken en vervolg',
    titel: 'Klantgesprek',
    inhoud: doc(
      uitgelicht('🎯', 'blauw', 'Doel van het gesprek: '),
      kop('Over de klant'),
      punten('Bedrijf en doelgroep: ', 'Huidige website of huisstijl: ', 'Budget en planning: '),
      kop('Wensen'),
      punten(),
      kop('Afspraken'),
      taken('Offerte sturen', 'Volgend gesprek plannen'),
      uitklap('Overige aantekeningen')
    )
  },
  {
    id: 'brainstorm',
    naam: 'Brainstorm',
    emoji: '💡',
    uitleg: 'Van vraag naar beste idee',
    titel: 'Brainstorm',
    inhoud: doc(
      uitgelicht('❓', 'geel', 'De vraag: '),
      kop('Ideeën'),
      punten(),
      kop('Beste drie'),
      { type: 'orderedList', content: ['', '', ''].map(() => ({ type: 'listItem', content: [p()] })) },
      kop('Volgende stap'),
      taken()
    )
  },
  {
    id: 'website',
    naam: 'Websiteplan',
    emoji: '🚀',
    uitleg: 'Pagina’s, inhoud en livegang',
    titel: 'Websiteplan',
    inhoud: doc(
      uitgelicht('🎯', 'groen', 'Doel van de website: '),
      kop('Pagina’s'),
      tabel(['Pagina', 'Inhoud', 'Status'], ['Home', '', ''], ['Over ons', '', ''], ['Contact', '', '']),
      kop('Nodig van de klant'),
      taken('Logo en huisstijl', 'Teksten', 'Foto’s', 'Toegang tot domein en hosting'),
      kop('Livegang'),
      taken('Testen op telefoon en computer', 'Formulieren testen', 'Domein koppelen', 'Klant laten controleren')
    )
  },
  {
    id: 'content',
    naam: 'Contentideeën',
    emoji: '📱',
    uitleg: 'Posts plannen in een tabel',
    titel: 'Contentideeën',
    inhoud: doc(tabel(['Idee', 'Kanaal', 'Wanneer'], ['', '', ''], ['', '', ''], ['', '', '']), kop('Haakjes en captions'), punten())
  },
  {
    id: 'takenlijst',
    naam: 'Takenlijst',
    emoji: '✅',
    uitleg: 'Snel afvinken',
    titel: 'Takenlijst',
    inhoud: doc(kop('Nu'), taken(), kop('Later'), taken())
  }
];
