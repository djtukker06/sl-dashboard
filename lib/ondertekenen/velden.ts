import type { Knoop, VeldDef, Waarden } from './model';
import { datumNL } from './tekst';

// De velden die je in een document kunt zetten (Invoegen → Veld). Een veld vul je één keer in,
// in het zijpaneel of vanuit een klant, en het klopt overal: in de tekst, op het voorblad en in
// de koptekst. `vast` = altijd nodig, want daarmee weten we wie er ondertekent.

export const VELDEN: readonly VeldDef[] = [
  { id: 'bedrijfsnaam', label: 'Bedrijfsnaam', soort: 'tekst', vast: true, verplicht: true, max: 160, klant: 'naam' },
  { id: 'contactpersoon', label: 'Naam contactpersoon', soort: 'tekst', vast: true, verplicht: true, max: 120, klant: 'contactpersoon' },
  { id: 'email', label: 'E-mailadres', soort: 'email', vast: true, verplicht: true, max: 254, klant: 'email' },
  { id: 'website', label: 'Website / domeinnaam', soort: 'tekst', verplicht: true, max: 200, placeholder: 'voorbeeld.nl', klant: 'website' },
  { id: 'datum', label: 'Datum', soort: 'datum', verplicht: true, standaard: 'vandaag' },
  { id: 'vergoeding', label: 'Vergoeding', soort: 'bedrag', verplicht: true, placeholder: '1.500,00' },
  {
    id: 'btw',
    label: 'Btw',
    soort: 'keuze',
    verplicht: true,
    standaard: 'exclusief',
    opties: [
      { waarde: 'exclusief', label: 'Exclusief btw' },
      { waarde: 'inclusief', label: 'Inclusief btw' }
    ]
  },
  { id: 'referentie', label: 'Projectreferentie', soort: 'tekst', verplicht: false, max: 120 }
];

/** Afgeleid: geen eigen invoer, volgt uit een ander veld. */
const AFGELEID: Record<string, { label: string; van: string }> = { maand: { label: 'Maand en jaar', van: 'datum' } };

/** Alles wat je in de tekst kunt zetten. */
export const INVOEGBAAR: readonly { id: string; label: string }[] = [...VELDEN, { id: 'maand', label: AFGELEID.maand.label }];

export const isVeldId = (id: unknown): id is string => typeof id === 'string' && INVOEGBAAR.some((v) => v.id === id);
export const veldLabel = (id: string): string => INVOEGBAAR.find((v) => v.id === id)?.label ?? id;
/** Het invoerveld waar deze waarde vandaan komt. */
export const bronVeld = (id: string): string => (Object.hasOwn(AFGELEID, id) ? AFGELEID[id].van : id);

/** De waarde zoals hij in de tekst komt; '' = nog niet ingevuld. */
export function veldWaarde(id: string, w: Waarden): string {
  switch (id) {
    case 'datum':
      return datumNL(w.datum);
    case 'maand':
      return datumNL(w.datum).replace(/^\d+ /, '');
    case 'vergoeding':
      return w.vergoeding ? `€ ${w.vergoeding}` : '';
    default:
      return isVeldId(id) ? (w[id] ?? '') : '';
  }
}

const TOKEN = /\{([a-z]+)\}/g;

/** De koptekst met {veld} erin, ingevuld. Onbekende haken blijven gewoon tekst. */
export function vulKoptekst(tekst: string, waarde: (id: string) => string): string {
  return tekst
    .replace(TOKEN, (heel, id: string) => (isVeldId(id) ? waarde(id) : heel))
    .replace(/\s+/g, ' ')
    .trim();
}

/** Alle velden die in het document voorkomen (tekst, voorblad en koptekst). */
export function gebruikteVelden(doc: Knoop, koptekst: string): Set<string> {
  const uit = new Set<string>();
  const loop = (k: Knoop) => {
    if (k.type === 'veld' && isVeldId(k.attrs?.id)) uit.add(k.attrs.id);
    k.content?.forEach(loop);
  };
  loop(doc);
  for (const [, id] of koptekst.matchAll(TOKEN)) if (isVeldId(id)) uit.add(id);
  return uit;
}

/** De velden om in te vullen: altijd de ontvanger, plus wat er in het document staat. */
export function invulvelden(doc: Knoop, koptekst: string): VeldDef[] {
  const nodig = new Set([...gebruikteVelden(doc, koptekst)].map(bronVeld));
  return VELDEN.filter((v) => v.vast || nodig.has(v.id));
}
