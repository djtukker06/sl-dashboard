// Strokenplanning (migratie 0053): vormen, datumrekenen, invoer controleren en alles wat het
// scherm uitrekent (banen, dubbel geboekt, dichte weken, latere stroken meeschuiven, weken in
// woorden). Puur en zonder imports, zodat scripts/test-planning.mjs dit bestand direct laadt en
// het op de server en in de browser werkt.
//
// Datums zijn kalenderdagen 'YYYY-MM-DD'; van én tot tellen mee. Rekenen gaat met dagnummers
// (dagen sinds 1970, UTC), zodat zomertijd nooit een dag verschuift.

export type PlanKleur = 'groen' | 'turkoois' | 'blauw' | 'paars' | 'roze' | 'rood' | 'oranje' | 'geel' | 'bruin' | 'grijs';
export const PLAN_KLEUREN: PlanKleur[] = ['groen', 'turkoois', 'blauw', 'paars', 'roze', 'rood', 'oranje', 'geel', 'bruin', 'grijs'];

export type StrookSoort = 'strook' | 'mijlpaal';

export interface Rij {
  id: string;
  projectId: string | null;
  /** Klant van een rij zonder project (hint bij het koppelen); met project geldt de klant dáárvan. */
  klantId: string | null;
  naam: string;
  /** De naam is zelf gekozen (of geïmporteerd): die staat dan op het bord, niet de klant of het project. */
  eigenNaam: boolean;
  kleur: PlanKleur;
  positie: number;
}

export interface Strook {
  id: string;
  rijId: string;
  soort: StrookSoort;
  titel: string;
  van: string;
  tot: string;
  voorlopig: boolean;
  klaar: boolean;
  /** Voor wie (user-id's); leeg = nog niemand. */
  personen: string[];
  notitie: string;
}

/** Periode dat we dicht zijn (vakantie, bouwvak). */
export interface Dicht {
  id: string;
  van: string;
  tot: string;
  reden: string;
}

export interface Planning {
  rijen: Rij[];
  stroken: Strook[];
  dicht: Dicht[];
}

/** Open projecttaak met een datum (stipje op de tijdlijn). */
export interface PlanTaak {
  id: string;
  titel: string;
  datum: string;
  projectId: string;
  toegewezen: string[];
}

// ---------------------------------------------------------------------------------
// Dagen en weken
// ---------------------------------------------------------------------------------
const DAG_MS = 86_400_000;
export const MAAND_KORT = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
export const MAAND_LANG = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];

export function dagNr(dag: string): number {
  const [j, m, d] = dag.split('-').map(Number);
  return Math.round(Date.UTC(j, m - 1, d) / DAG_MS);
}

export function nrDag(nr: number): string {
  return new Date(nr * DAG_MS).toISOString().slice(0, 10);
}

export function isDag(v: unknown): v is string {
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && v >= '2000-01-01' && v <= '2100-12-31' && nrDag(dagNr(v)) === v;
}

/** Dagnummer van de maandag van die week (1 januari 1970 was een donderdag). */
export function maandagNr(nr: number): number {
  return nr - ((((nr + 3) % 7) + 7) % 7);
}

/** 0 = maandag … 6 = zondag. */
export function weekdag(nr: number): number {
  return nr - maandagNr(nr);
}

/** ISO-weeknummer. */
export function weekNr(nr: number): number {
  const donderdag = maandagNr(nr) + 3;
  const jaar = Number(nrDag(donderdag).slice(0, 4));
  return Math.floor((donderdag - dagNr(`${jaar}-01-01`)) / 7) + 1;
}

/** "4 jan" (met jaar als dat niet het jaar van `ref` is). */
export function kortDag(dag: string, ref?: string): string {
  const [j, m, d] = dag.split('-').map(Number);
  return `${d} ${MAAND_KORT[m - 1]}${ref && ref.slice(0, 4) !== String(j) ? ` ${j}` : ''}`;
}

/** "4–17 jan", "28 jan – 3 feb", "28 dec 2026 – 3 jan 2027". */
export function periodeTekst(van: string, tot: string): string {
  if (van === tot) return kortDag(van);
  if (van.slice(0, 7) === tot.slice(0, 7)) return `${Number(van.slice(8))}–${kortDag(tot)}`;
  return van.slice(0, 4) === tot.slice(0, 4) ? `${kortDag(van)} – ${kortDag(tot)}` : `${kortDag(van)} ${van.slice(0, 4)} – ${kortDag(tot)} ${tot.slice(0, 4)}`;
}

/** "wk 1", "wk 1–8". */
export function weekTekst(van: string, tot: string): string {
  const a = weekNr(dagNr(van));
  const b = weekNr(dagNr(tot));
  return maandagNr(dagNr(van)) === maandagNr(dagNr(tot)) ? `wk ${a}` : `wk ${a}–${b}`;
}

/** Lengte in woorden: hele weken als het uitkomt, anders dagen. */
export function lengteTekst(van: string, tot: string): string {
  const n = dagNr(tot) - dagNr(van) + 1;
  // Maandag t/m vrijdag telt ook als een hele week.
  const weken = n % 7 === 0 ? n / 7 : weekdag(dagNr(van)) === 0 && weekdag(dagNr(tot)) === 4 ? (n + 2) / 7 : 0;
  if (weken) return weken === 1 ? '1 week' : `${weken} weken`;
  return n === 1 ? '1 dag' : `${n} dagen`;
}

/** Eerste paasdag (Meeus/Jones/Butcher). */
function pasen(jaar: number): number {
  const a = jaar % 19;
  const b = Math.floor(jaar / 100);
  const c = jaar % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const g = Math.floor((8 * b + 13) / 25);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const maand = Math.floor((h + l - 7 * m + 114) / 31);
  const dag = ((h + l - 7 * m + 114) % 31) + 1;
  return dagNr(`${jaar}-${String(maand).padStart(2, '0')}-${String(dag).padStart(2, '0')}`);
}

/** Nederlandse feestdagen van een jaar: dagnummer → naam. */
export function feestdagen(jaar: number): Map<number, string> {
  const p = pasen(jaar);
  // Valt Koningsdag op zondag, dan is het de zaterdag ervoor.
  const kd = dagNr(`${jaar}-04-27`);
  const uit = new Map<number, string>();
  const zet = (nr: number, naam: string) => uit.set(nr, uit.has(nr) ? `${uit.get(nr)} en ${naam}` : naam);
  zet(dagNr(`${jaar}-01-01`), 'Nieuwjaarsdag');
  zet(p - 2, 'Goede Vrijdag');
  zet(p, 'Eerste paasdag');
  zet(p + 1, 'Tweede paasdag');
  zet(weekdag(kd) === 6 ? kd - 1 : kd, 'Koningsdag');
  zet(dagNr(`${jaar}-05-05`), 'Bevrijdingsdag');
  zet(p + 39, 'Hemelvaartsdag');
  zet(p + 49, 'Eerste pinksterdag');
  zet(p + 50, 'Tweede pinksterdag');
  zet(dagNr(`${jaar}-12-25`), 'Eerste kerstdag');
  zet(dagNr(`${jaar}-12-26`), 'Tweede kerstdag');
  return uit;
}

// ---------------------------------------------------------------------------------
// Rekenen met stroken
// ---------------------------------------------------------------------------------
type Periode = { van: string; tot: string };

export function overlapt(a: Periode, b: Periode): boolean {
  return a.van <= b.tot && b.van <= a.tot;
}

/** Is de hele week (maandagnummer) dicht? Ma t/m vr dicht telt ook. */
export function weekDicht(maandag: number, dicht: Dicht[]): Dicht | null {
  const ma = nrDag(maandag);
  const vr = nrDag(maandag + 4);
  return dicht.find((d) => d.van <= ma && d.tot >= vr) ?? null;
}

/** Aantal weken dat een periode raakt, en hoeveel daarvan we open zijn. */
export function wekenVan(p: Periode, dicht: Dicht[]): { totaal: number; werk: number } {
  let totaal = 0;
  let werk = 0;
  for (let m = maandagNr(dagNr(p.van)); m <= dagNr(p.tot); m += 7) {
    totaal++;
    if (!weekDicht(m, dicht)) werk++;
  }
  return { totaal, werk };
}

export const opBegin = (a: Strook, b: Strook): number =>
  a.van < b.van ? -1 : a.van > b.van ? 1 : a.tot > b.tot ? -1 : a.tot < b.tot ? 1 : a.id < b.id ? -1 : 1;

/**
 * Verdeelt overlappende stroken over banen onder elkaar. `eind(s)` geeft het laatste dagnummer
 * dat een strook inneemt (een mijlpaal met naam ernaast heeft meer ruimte nodig dan zijn ene dag).
 */
export function banen(stroken: Strook[], eind: (s: Strook) => number = (s) => dagNr(s.tot)): { baan: Map<string, number>; aantal: number } {
  const vol: number[] = [];
  const baan = new Map<string, number>();
  for (const s of [...stroken].sort(opBegin)) {
    const van = dagNr(s.van);
    let i = vol.findIndex((e) => e < van);
    if (i < 0) i = vol.length;
    vol[i] = eind(s);
    baan.set(s.id, i);
  }
  return { baan, aantal: Math.max(1, vol.length) };
}

export interface Botsing {
  strook: Strook;
  van: string;
  tot: string;
  personen: string[];
}

const teltMee = (s: Strook) => s.soort === 'strook' && !s.klaar;

/** Stroken waar dezelfde persoon tegelijk op staat. Klaar, mijlpalen en weken dat we dicht zijn tellen niet. */
export function botsingenVan(s: Strook, alle: Strook[], dicht: Dicht[]): Botsing[] {
  if (!teltMee(s) || !s.personen.length) return [];
  const uit: Botsing[] = [];
  for (const x of alle) {
    if (x.id === s.id || !teltMee(x) || !overlapt(x, s)) continue;
    const personen = x.personen.filter((p) => s.personen.includes(p));
    if (!personen.length) continue;
    const van = x.van > s.van ? x.van : s.van;
    const tot = x.tot < s.tot ? x.tot : s.tot;
    if (wekenVan({ van, tot }, dicht).werk) uit.push({ strook: x, van, tot, personen });
  }
  return uit;
}

/** Stroken die na `s` komen op dezelfde rij (voor "latere stroken meeschuiven"). */
export function latere(s: Strook, alle: Strook[]): Strook[] {
  return alle.filter((x) => x.id !== s.id && x.rijId === s.rijId && x.van > s.tot);
}

export function schuif<T extends Periode>(p: T, dagen: number): T {
  return { ...p, van: nrDag(dagNr(p.van) + dagen), tot: nrDag(dagNr(p.tot) + dagen) };
}

/** Namen vergelijken zonder hoofdletters, accenten, spaties en leestekens; "&" is "en" (in SQL: planning_naamsleutel). */
export function naamSleutel(s: string | null | undefined): string {
  return (s ?? '')
    .toLowerCase()
    .replace(/&/g, 'en')
    .normalize('NFD')
    .replace(/[^a-z0-9]/g, '');
}

/** Hoe goed past een project bij een rij zonder project? 0 = niet. */
export function past(rij: { naam: string; klantId: string | null }, p: { naam: string; klantId: string | null; klantNaam: string | null }): number {
  const k = naamSleutel(rij.naam);
  const pn = naamSleutel(p.naam);
  const kn = naamSleutel(p.klantNaam);
  if (!k) return 0;
  if (pn === k) return 4;
  if (kn === k) return 3;
  if (rij.klantId && rij.klantId === p.klantId) return 3;
  const erin = (a: string, b: string) => a.length >= 5 && b.includes(a);
  return erin(k, pn) || erin(k, kn) || erin(pn, k) || erin(kn, k) ? 1 : 0;
}

/**
 * Hoe een rij op het bord heet: de eigen naam, anders de klant (projecten heten vaak gewoon
 * "Website") en zonder klant het project. `sub` is de regel eronder: het project of de klant.
 */
export function rijTitel(rij: { naam: string; eigenNaam: boolean } | null, project: { naam: string; klantNaam: string | null } | null): { naam: string; sub: string } {
  const naam = (rij?.eigenNaam || !project ? rij?.naam : (project.klantNaam ?? project.naam)) ?? '';
  const sub = [project?.naam, project?.klantNaam].find((x) => x && naamSleutel(x) !== naamSleutel(naam)) ?? '';
  return { naam, sub };
}

// ---------------------------------------------------------------------------------
// Fases: in één keer een heel traject inplannen
// ---------------------------------------------------------------------------------
export interface Fase {
  titel: string;
  /** Lengte in weken; 0 = mijlpaal op de laatste dag van de fase ervoor. */
  weken: number;
}
export interface Traject {
  id: string;
  naam: string;
  fases: Fase[];
}

export const TRAJECTEN: Traject[] = [
  {
    id: 'website',
    naam: 'Website',
    fases: [
      { titel: 'Kick-off', weken: 1 },
      { titel: 'Ontwerp', weken: 3 },
      { titel: 'Bouw', weken: 4 },
      { titel: 'Content', weken: 1 },
      { titel: 'Testen', weken: 1 },
      { titel: 'Live', weken: 0 }
    ]
  },
  {
    id: 'huisstijl',
    naam: 'Huisstijl',
    fases: [
      { titel: 'Onderzoek', weken: 1 },
      { titel: 'Concepten', weken: 2 },
      { titel: 'Uitwerking', weken: 2 },
      { titel: 'Oplevering', weken: 0 }
    ]
  },
  {
    id: 'webshop',
    naam: 'Webshop of webapp',
    fases: [
      { titel: 'Kick-off', weken: 1 },
      { titel: 'Ontwerp', weken: 4 },
      { titel: 'Bouw', weken: 8 },
      { titel: 'Testen', weken: 2 },
      { titel: 'Live', weken: 0 },
      { titel: 'Nazorg', weken: 2 }
    ]
  }
];

/** Snelle namen voor een strook. */
export const FASE_NAMEN = ['Kick-off', 'Ontwerp', 'Bouw', 'Content', 'Feedback klant', 'Testen', 'Oplevering', 'Nazorg'];

/** De fases achter elkaar vanaf een maandag. Weken dat we dicht zijn worden overgeslagen. */
export function plaatsTraject(t: Traject, vanaf: string, dicht: Dicht[]): { soort: StrookSoort; titel: string; van: string; tot: string }[] {
  let week = maandagNr(dagNr(vanaf));
  let laatste = week;
  return t.fases.map((f) => {
    if (!f.weken) return { soort: 'mijlpaal', titel: f.titel, van: nrDag(laatste), tot: nrDag(laatste) };
    while (weekDicht(week, dicht)) week += 7;
    const van = week;
    for (let n = f.weken; n > 0; week += 7) if (!weekDicht(week, dicht)) n--;
    laatste = week - 3; // vrijdag van de laatste week
    return { soort: 'strook', titel: f.titel, van: nrDag(van), tot: nrDag(week - 1) };
  });
}

// ---------------------------------------------------------------------------------
// Wijzigingen: het scherm werkt met "oud → nieuw" per ding (ook voor ongedaan maken)
// ---------------------------------------------------------------------------------
export type Tabel = 'rijen' | 'stroken' | 'dicht';
type Ding = Rij | Strook | Dicht;
export interface Stap {
  tabel: Tabel;
  id: string;
  oud: Ding | null;
  nieuw: Ding | null;
}

const KOLOM: Record<string, string> = { projectId: 'project_id', klantId: 'client_id', rijId: 'rij_id', eigenNaam: 'eigen_naam' };
function naarDb(d: object): Record<string, unknown> {
  return Object.fromEntries(Object.entries(d).map(([k, v]) => [KOLOM[k] ?? k, v]));
}

/** Alleen echte verschillen. */
export function echteStappen(stappen: Stap[]): Stap[] {
  return stappen.filter((s) => JSON.stringify(s.oud) !== JSON.stringify(s.nieuw));
}

export const omgekeerd = (stappen: Stap[]): Stap[] => stappen.map((s) => ({ ...s, oud: s.nieuw, nieuw: s.oud }));

export interface Pakket {
  maak: Record<string, unknown>[];
  wijzig: Record<string, unknown>[];
  weg: string[];
}
export type Wijziging = Record<Tabel, Pakket>;

/** Verzoek voor POST /api/planning: bij een wijziging gaan alleen de veranderde velden mee. */
export function naarWijziging(stappen: Stap[]): Wijziging {
  const leeg = (): Pakket => ({ maak: [], wijzig: [], weg: [] });
  const w: Wijziging = { rijen: leeg(), stroken: leeg(), dicht: leeg() };
  for (const s of echteStappen(stappen)) {
    if (!s.nieuw) w[s.tabel].weg.push(s.id);
    else if (!s.oud) w[s.tabel].maak.push(naarDb(s.nieuw));
    else {
      const oud = naarDb(s.oud);
      const nieuw = naarDb(s.nieuw);
      const anders = Object.keys(nieuw).filter((k) => JSON.stringify(nieuw[k]) !== JSON.stringify(oud[k]));
      w[s.tabel].wijzig.push({ id: s.id, ...Object.fromEntries(anders.map((k) => [k, nieuw[k]])) });
    }
  }
  return w;
}

// ---------------------------------------------------------------------------------
// Invoer controleren (server)
// ---------------------------------------------------------------------------------
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v);
/** Meer dan dit in één keer is geen gewone bewerking. */
export const MAX_PER_KEER = 500;

type Controle = (v: unknown) => { waarde: unknown } | string;
const regel = (max: number, verplicht: string | null): Controle => (v) => {
  if (typeof v !== 'string') return 'Ongeldige tekst.';
  const t = v.replace(/\s+/g, ' ').trim().slice(0, max);
  return !t && verplicht ? verplicht : { waarde: t };
};
const vink: Controle = (v) => (typeof v === 'boolean' ? { waarde: v } : 'Ongeldige keuze.');
const dagVeld: Controle = (v) => (isDag(v) ? { waarde: v } : 'Ongeldige datum.');
const idOfNiets: Controle = (v) => (v === null || isUuid(v) ? { waarde: v } : 'Ongeldig project of klant.');

const VELDEN: Record<Tabel, Record<string, { controle: Controle; standaard?: unknown }>> = {
  rijen: {
    project_id: { controle: idOfNiets, standaard: null },
    client_id: { controle: idOfNiets, standaard: null },
    naam: { controle: regel(120, 'Geef de rij een naam.') },
    eigen_naam: { controle: vink, standaard: false },
    kleur: { controle: (v) => (PLAN_KLEUREN.includes(v as PlanKleur) ? { waarde: v } : 'Onbekende kleur.'), standaard: 'groen' },
    positie: { controle: (v) => (typeof v === 'number' && Number.isFinite(v) ? { waarde: v } : 'Ongeldige volgorde.'), standaard: 0 }
  },
  stroken: {
    rij_id: { controle: (v) => (isUuid(v) ? { waarde: v } : 'Ongeldige rij.') },
    soort: { controle: (v) => (v === 'strook' || v === 'mijlpaal' ? { waarde: v } : 'Onbekende soort.'), standaard: 'strook' },
    titel: { controle: regel(120, null), standaard: '' },
    van: { controle: dagVeld },
    tot: { controle: dagVeld },
    voorlopig: { controle: vink, standaard: false },
    klaar: { controle: vink, standaard: false },
    personen: {
      controle: (v) => (Array.isArray(v) && v.length <= 30 && v.every(isUuid) ? { waarde: [...new Set(v)] } : 'Ongeldige personen.'),
      standaard: []
    },
    notitie: { controle: (v) => (typeof v === 'string' ? { waarde: v.replace(/\r\n/g, '\n').trim().slice(0, 2000) } : 'Ongeldige notitie.'), standaard: '' }
  },
  dicht: {
    van: { controle: dagVeld },
    tot: { controle: dagVeld },
    reden: { controle: regel(80, null), standaard: '' }
  }
};

/** Controleert een verzoek en houdt alleen bekende velden over. */
export function parseWijziging(body: unknown): { ok: true; waarde: Wijziging } | { ok: false; fout: string } {
  const nee = (fout: string) => ({ ok: false as const, fout });
  if (!body || typeof body !== 'object') return nee('Ongeldige invoer.');
  const uit = {} as Wijziging;
  let n = 0;
  for (const tabel of ['rijen', 'stroken', 'dicht'] as const) {
    const p = ((body as Record<string, unknown>)[tabel] ?? {}) as Partial<Record<keyof Pakket, unknown>>;
    const lijst = (v: unknown) => (v === undefined ? [] : Array.isArray(v) ? (v as unknown[]) : null);
    const [maak, wijzig, weg] = [lijst(p.maak), lijst(p.wijzig), lijst(p.weg)];
    if (!maak || !wijzig || !weg) return nee('Ongeldige invoer.');
    n += maak.length + wijzig.length + weg.length;
    if (n > MAX_PER_KEER) return nee('Te veel wijzigingen in één keer.');
    if (!weg.every(isUuid)) return nee('Ongeldige invoer.');
    uit[tabel] = { maak: [], wijzig: [], weg: weg as string[] };
    for (const [nieuw, rijen] of [
      [true, maak],
      [false, wijzig]
    ] as const) {
      for (const ruw of rijen) {
        const r = (ruw ?? {}) as Record<string, unknown>;
        if (!isUuid(r.id)) return nee('Ongeldige invoer.');
        const rij: Record<string, unknown> = { id: r.id };
        for (const [veld, { controle, standaard }] of Object.entries(VELDEN[tabel])) {
          if (r[veld] === undefined) {
            if (!nieuw) continue;
            if (standaard === undefined) return nee('Er ontbreekt iets in de invoer.');
            rij[veld] = standaard;
            continue;
          }
          const c = controle(r[veld]);
          if (typeof c === 'string') return nee(c);
          rij[veld] = c.waarde;
        }
        if (typeof rij.van === 'string' && typeof rij.tot === 'string' && rij.tot < rij.van) return nee('De einddatum ligt vóór de begindatum.');
        uit[tabel][nieuw ? 'maak' : 'wijzig'].push(rij);
      }
    }
  }
  return n ? { ok: true, waarde: uit } : nee('Niets om op te slaan.');
}

// ---------------------------------------------------------------------------------
// Kopiëren naar Excel
// ---------------------------------------------------------------------------------
/** Eén cel: geen tabs of regeleinden, en nooit een formule. */
function cel(v: unknown): string {
  const t = String(v ?? '').replace(/[\t\r\n]+/g, ' ');
  return /^[=+@-]/.test(t) ? `'${t}` : t;
}

export interface ExcelRegel {
  klant: string;
  project: string;
  status: string;
  strook: Strook;
  wie: string;
}

export function alsTabel(regels: ExcelRegel[], dicht: Dicht[]): string {
  const kop = ['Klant', 'Project', 'Projectstatus', 'Strook', 'Soort', 'Wie', 'Van week', 'T/m week', 'Van', 'T/m', 'Weken', 'Werkweken', 'Voorlopig', 'Klaar', 'Notitie'];
  const rijen = regels.map(({ klant, project, status, strook: s, wie }) => {
    const w = wekenVan(s, dicht);
    return [klant, project, status, s.titel, s.soort === 'mijlpaal' ? 'Mijlpaal' : 'Strook', wie, weekNr(dagNr(s.van)), weekNr(dagNr(s.tot)), s.van, s.tot, w.totaal, w.werk, s.voorlopig ? 'ja' : 'nee', s.klaar ? 'ja' : 'nee', s.notitie];
  });
  return [kop, ...rijen].map((r) => r.map(cel).join('\t')).join('\n');
}
