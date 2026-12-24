// Typen van E-sign (module /documenten en de ondertekenpagina). Zonder imports met '@/',
// zodat scripts/test-ondertekenen.mjs de pure bestanden los kan laden.

// ---------- de tekst van een document ----------
/** Opmaak van een stukje tekst (Tiptap-mark). */
export interface Merk {
  type: string;
  attrs?: Record<string, unknown>;
}

/** Een onderdeel van het document (Tiptap-JSON). Alleen wat lib/ondertekenen/doc.ts toelaat. */
export interface Knoop {
  type: string;
  attrs?: Record<string, unknown>;
  content?: Knoop[];
  marks?: Merk[];
  text?: string;
}

/** Een oranje omcirkeling op een screenshot, in procenten van het beeld. */
export interface Markering {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Wat je bewerkt: in een sjabloon en in een concept. */
export interface Opzet {
  titel: string;
  /** Rechtsboven op elke pagina; met {bedrijfsnaam} en andere velden. */
  koptekst: string;
  doc: Knoop;
}

/** Hier begint vanzelf een nieuw vel: vóór de knoop op pad `p`, of erin na `o` tekens (of regels). */
export interface Breekpunt {
  p: number[];
  o?: number;
}

/** De pagina's zoals de editor ze liet zien (lib/ondertekenen/indeling.ts). */
export interface Indeling {
  breuken: Breekpunt[];
  /** Vellen die hoger zijn dan een A4, geteld vanaf 0. */
  lang?: number[];
}

/** De volledige tekst zoals de ontvanger hem ziet; bij versturen vastgelegd met een sha256. */
export interface Inhoud extends Opzet {
  versie: 2;
  /** Per gebruikt veld de waarde zoals hij in de tekst staat. */
  waarden: Waarden;
  /** Ontbreekt bij oude documenten en als het laatst op een telefoon is bewerkt. */
  indeling?: Indeling;
}

// ---------- velden en sjablonen ----------
export type VeldSoort = 'tekst' | 'email' | 'datum' | 'bedrag' | 'keuze';
export type Waarden = Record<string, string>;

export interface VeldDef {
  id: string;
  label: string;
  soort: VeldSoort;
  /** Altijd nodig (de ontvanger), ook als het niet in de tekst staat. */
  vast?: true;
  /** Moet ingevuld zijn om te versturen, als het in de tekst staat. */
  verplicht: boolean;
  max?: number;
  placeholder?: string;
  opties?: { waarde: string; label: string }[];
  standaard?: string;
  /** Over te nemen uit een klant (tabel clients). */
  klant?: 'naam' | 'contactpersoon' | 'email' | 'website';
}

export interface Sjabloon extends Opzet {
  id: string;
  naam: string;
  omschrijving: string;
}

/** Een sjabloon zoals het team het ziet: het origineel of de aangepaste versie. */
export interface SjabloonStand extends Sjabloon {
  /** Hoort bij het dashboard zelf: niet te verwijderen, wel terug te zetten. */
  ingebouwd: boolean;
  aangepastOp: string | null;
  aangepastDoor: string | null;
}

// ---------- de handtekening ----------
export type Handtekening =
  | { soort: 'getekend'; breedte: number; hoogte: number; lijnen: number[][] }
  | { soort: 'getypt'; tekst: string };

/** Versleuteld bewaard bij het document (bewijs_enc) en afgedrukt op de bewijspagina. */
export interface Bewijs {
  naam: string;
  bedrijfsnaam: string;
  email: string;
  ip: string;
  apparaat: string;
  codeBevestigdOp: string | null;
  bekekenOp: string | null;
  verzondenOp: string | null;
  ondertekendOp: string;
  akkoord: string;
}

// ---------- documenten ----------
export type DocumentStatus = 'concept' | 'verzonden' | 'ondertekend' | 'ingetrokken';
/** Wat het team ziet: 'verzonden' splitst zich in bekeken en verlopen. */
export type Weergavestatus = DocumentStatus | 'bekeken' | 'verlopen';

export const STATUS_LABEL: Record<Weergavestatus, string> = {
  concept: 'Concept',
  verzonden: 'Verstuurd',
  bekeken: 'Bekeken',
  verlopen: 'Verlopen',
  ondertekend: 'Ondertekend',
  ingetrokken: 'Ingetrokken'
};

export function weergavestatus(d: { status: DocumentStatus; verlooptOp: string | null; bekekenOp: string | null }, nu: number): Weergavestatus {
  if (d.status !== 'verzonden') return d.status;
  if (d.verlooptOp && Date.parse(d.verlooptOp) <= nu) return 'verlopen';
  return d.bekekenOp ? 'bekeken' : 'verzonden';
}

export interface DocumentRegel {
  id: string;
  titel: string;
  status: Weergavestatus;
  ontvangerNaam: string;
  ontvangerEmail: string;
  klant: { id: string; naam: string } | null;
  aangemaaktOp: string;
  verzondenOp: string | null;
  verlooptOp: string | null;
  ondertekendOp: string | null;
}

export type GebeurtenisSoort =
  | 'aangemaakt'
  | 'verzonden'
  | 'mail_mislukt'
  | 'herinnerd'
  | 'link_bekeken'
  | 'code_verstuurd'
  | 'code_goed'
  | 'code_fout'
  | 'code_geblokkeerd'
  | 'bekeken'
  | 'ondertekend'
  | 'kopie_gemaild'
  | 'gedownload'
  | 'gedownload_ontvanger'
  | 'ingetrokken';

export const GEBEURTENIS_LABEL: Record<GebeurtenisSoort, string> = {
  aangemaakt: 'Document aangemaakt',
  verzonden: 'Verstuurd ter ondertekening',
  mail_mislukt: 'E-mail versturen mislukt',
  herinnerd: 'Link opnieuw gestuurd',
  link_bekeken: 'Link gekopieerd',
  code_verstuurd: 'Verificatiecode gemaild',
  code_goed: 'E-mailadres bevestigd met code',
  code_fout: 'Onjuiste code ingevuld',
  code_geblokkeerd: 'Geblokkeerd na te veel onjuiste codes',
  bekeken: 'Document bekeken',
  ondertekend: 'Ondertekend',
  kopie_gemaild: 'Ondertekende kopie gemaild',
  gedownload: 'PDF gedownload',
  gedownload_ontvanger: 'PDF gedownload door ontvanger',
  ingetrokken: 'Ingetrokken'
};

export interface Gebeurtenis {
  id: string;
  op: string;
  soort: GebeurtenisSoort;
  doorNaam: string | null;
}

export interface DocumentDetail extends DocumentRegel {
  sjabloon: string;
  velden: Waarden;
  inhoud: Inhoud;
  updatedAt: string;
  /** Alleen bij een concept: wat er nog moet gebeuren voor je kunt versturen. */
  mist: string[];
  openPlekken: number;
  inhoudSha256: string | null;
  codeVereist: boolean;
  bekekenOp: string | null;
  ingetrokkenOp: string | null;
  mailAfzender: boolean;
  gebeurtenissen: Gebeurtenis[];
  /** Alleen bij ondertekend. null = niet te ontsleutelen (andere sleutel). */
  ondertekening: { bewijs: Bewijs; handtekening: Handtekening; pdfSha256: string } | null;
}

export interface Afzender {
  id: string;
  label: string;
  email: string;
}

export interface KlantKeuze {
  id: string;
  naam: string;
  contactpersoon: string;
  email: string;
  website: string;
}

/** Waar in Bestanden een nieuw document komt: een map, of de map van een klant of project. */
export type Plek = { map: string } | { klant: string } | { project: string };
