// De agenda "Studio Levant" in iCloud (migratie 0046), zonder netwerk, env of '@/'-imports,
// zodat scripts/test-apple-agenda.mjs het los kan testen:
//   - de verzoeken (MKCALENDAR, PROPFIND met ETags) en het antwoord lezen;
//   - per taak/afspraak één .ics-bestand (zelfde opbouw als de agenda-link, lib/agenda/ics.ts);
//   - het plan: wat moet naar iCloud, wat komt van de iPhone terug, wat moet weg;
//   - een op de iPhone gemaakte of gewijzigde afspraak terugvertalen naar velden.
// De server-kant (database, iCloud-verzoeken) staat in lib/apple-agenda/sl-sync.ts.

import ICAL from 'ical.js';
import { createHash } from 'node:crypto';
import { inAmsterdam, type Dag } from '../agenda/datum';
import type { Herhaling } from '../agenda/herhaling';
import { maakIcs, type FeedAfspraak, type FeedTaak } from '../agenda/ics';
import { leesMultistatus } from './dav-kern';
import { afsprakenUitIcs } from './ics-kern';
import { isBestandsnaam } from './id-kern';

export const SL_NAAM = 'Studio Levant';
export const SL_KLEUR = '#c8a97e';
/** De map van de agenda in je iCloud-agenda-map (altijd dezelfde, zodat we hem terugvinden). */
const SL_MAP = 'studio-levant/';

export function slAgendaUrl(home: string): string {
  return new URL(SL_MAP, home.endsWith('/') ? home : `${home}/`).toString();
}

/** Is dit de agenda "Studio Levant" die het systeem maakte? (Niet tonen als gewone iCloud-agenda.) */
export function isSlAgendaUrl(url: string): boolean {
  try {
    return /\/studio-levant\/?$/.test(new URL(url).pathname);
  } catch {
    return false;
  }
}

export const XML_MKCALENDAR = `<?xml version="1.0" encoding="UTF-8"?>
<c:mkcalendar xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav" xmlns:a="http://apple.com/ns/ical/">
  <d:set>
    <d:prop>
      <d:displayname>${SL_NAAM}</d:displayname>
      <a:calendar-color>${SL_KLEUR.toUpperCase()}FF</a:calendar-color>
      <c:calendar-description>Taken en afspraken uit de backoffice van Studio Levant</c:calendar-description>
      <c:supported-calendar-component-set><c:comp name="VEVENT"/></c:supported-calendar-component-set>
    </d:prop>
  </d:set>
</c:mkcalendar>`;

export const XML_ETAGS = `<?xml version="1.0" encoding="UTF-8"?>
<d:propfind xmlns:d="DAV:"><d:prop><d:getetag/><d:resourcetype/></d:prop></d:propfind>`;

/** De naam van het laatste stuk van een href ("/1/calendars/studio-levant/x.ics" → "x.ics"). */
export function bestandUitHref(href: string): string | null {
  const laatste = href.split('?')[0].replace(/\/+$/, '').split('/').pop() ?? '';
  try {
    const naam = decodeURIComponent(laatste);
    return isBestandsnaam(naam) ? naam : null;
  } catch {
    return null;
  }
}

/** Alle bestanden in de agenda met hun ETag (de map zelf valt af). */
export function etagsUit(xml: string, agendaUrl: string): Map<string, string | null> {
  const uit = new Map<string, string | null>();
  const map = new URL(agendaUrl).pathname.replace(/\/+$/, '');
  for (const a of leesMultistatus(xml)) {
    if (!a.href) continue;
    let pad: string;
    try {
      pad = new URL(a.href, agendaUrl).pathname.replace(/\/+$/, '');
    } catch {
      continue;
    }
    if (pad === map) continue;
    const type = a.props.find((p) => p.naam === '{DAV:}resourcetype');
    if (type?.kinderen.some((k) => k.naam === '{DAV:}collection')) continue;
    const bestand = bestandUitHref(pad);
    if (!bestand) continue;
    const etag = a.props.find((p) => p.naam === '{DAV:}getetag')?.tekst.trim() || null;
    uit.set(bestand, etag);
  }
  return uit;
}

// ---------------------------------------------------------------------------------
// Items en bestanden
// ---------------------------------------------------------------------------------

export type SlSoort = 'taak' | 'afspraak';

export type SlItem = { soort: 'taak'; id: string; taak: FeedTaak } | { soort: 'afspraak'; id: string; afspraak: FeedAfspraak };

export const slSleutel = (soort: SlSoort, id: string) => `${soort}:${id}`;
export const slBestandNaam = (soort: SlSoort, id: string) => `sl-${soort}-${id}.ics`;
/** Zelfde UID als in de agenda-link (lib/agenda/ics.ts). */
export const slStandaardUid = (soort: SlSoort, id: string) => `${soort}-${id}@studio-levant.nl`;

/** Het .ics-bestand van één item. */
export function slIcs(item: SlItem, uid: string, nu: Date = new Date()): string {
  return maakIcs({
    naam: SL_NAAM,
    taken: item.soort === 'taak' ? [{ ...item.taak, uidVol: uid }] : [],
    afspraken: item.soort === 'afspraak' ? [{ ...item.afspraak, uidVol: uid }] : [],
    link: null,
    nu,
    caldav: true
  });
}

/** Vingerafdruk van wat er in iCloud hoort te staan (zonder tijdstempel). */
export function slHash(item: SlItem, uid: string): string {
  return createHash('sha256').update(slIcs(item, uid, new Date(0)), 'utf8').digest('hex').slice(0, 40);
}

// ---------------------------------------------------------------------------------
// Het plan
// ---------------------------------------------------------------------------------

export interface SlKoppeling {
  soort: SlSoort;
  item_id: string;
  bestand: string;
  uid: string;
  hash: string;
  etag: string | null;
}

export type SlActie =
  /** Het item (opnieuw) in iCloud zetten. */
  | { actie: 'zet'; item: SlItem; bestand: string; uid: string }
  /** Op de iPhone gewijzigd: terughalen naar het systeem (en daarna opnieuw neerzetten). */
  | { actie: 'haal'; rij: SlKoppeling; item: SlItem }
  /** Op de iPhone verwijderd: ook in het systeem weghalen. */
  | { actie: 'weg-systeem'; rij: SlKoppeling; item: SlItem }
  /** Niet meer in het systeem (of niet meer van jou): uit iCloud weghalen. */
  | { actie: 'weg-icloud'; bestand: string; rij: SlKoppeling | null }
  /** Alleen de koppeling opruimen (staat nergens meer). */
  | { actie: 'weg-rij'; rij: SlKoppeling }
  /** De ETag overnemen (eerder neergezet zonder ETag in het antwoord). */
  | { actie: 'etag'; rij: SlKoppeling; etag: string | null }
  /** Nieuw op de iPhone gemaakt: als afspraak in het systeem zetten. */
  | { actie: 'nieuw'; bestand: string };

/** Kan een wijziging op de iPhone terug naar het systeem? (Reeksen niet: die wijzig je in het systeem.) */
function terugTeHalen(item: SlItem): boolean {
  return item.soort === 'taak' || !item.afspraak.herhaling;
}

/**
 * Wat er moet gebeuren om het systeem en de agenda in iCloud gelijk te trekken. Bij een
 * wijziging aan beide kanten wint het systeem.
 *
 * @param koppelingen  wat er volgens de database in iCloud staat
 * @param icloud       wat er echt in iCloud staat: bestand → ETag
 * @param items        de taken en afspraken die er volgens het systeem in horen
 * @param behoud       sleutels (slSleutel) van items die nog bestaan maar buiten het venster
 *                     vallen (lang geleden of ver vooruit): laten staan zoals ze staan
 */
export function planSync(koppelingen: SlKoppeling[], icloud: Map<string, string | null>, items: SlItem[], behoud: Set<string> = new Set()): SlActie[] {
  const acties: SlActie[] = [];
  const perSleutel = new Map(items.map((i) => [slSleutel(i.soort, i.id), i]));
  const gekoppeld = new Set<string>();
  const bekendeBestanden = new Set<string>();

  for (const rij of koppelingen) {
    const sleutel = slSleutel(rij.soort, rij.item_id);
    bekendeBestanden.add(rij.bestand);
    const item = perSleutel.get(sleutel);
    const inIcloud = icloud.has(rij.bestand);
    if (!item && behoud.has(sleutel)) continue;
    if (!item) {
      acties.push(inIcloud ? { actie: 'weg-icloud', bestand: rij.bestand, rij } : { actie: 'weg-rij', rij });
      continue;
    }
    gekoppeld.add(sleutel);
    const systeemGewijzigd = slHash(item, rij.uid) !== rij.hash;
    if (!inIcloud) {
      // Op de iPhone weggegooid. Een afspraak gaat ook in het systeem weg (tenzij hij daar net
      // veranderde); een taak rond je af in het systeem, dus die komt gewoon terug.
      if (item.soort === 'afspraak' && !systeemGewijzigd) acties.push({ actie: 'weg-systeem', rij, item });
      else acties.push({ actie: 'zet', item, bestand: rij.bestand, uid: rij.uid });
      continue;
    }
    const etag = icloud.get(rij.bestand) ?? null;
    if (systeemGewijzigd) acties.push({ actie: 'zet', item, bestand: rij.bestand, uid: rij.uid });
    else if (rij.etag === null) {
      if (etag !== null) acties.push({ actie: 'etag', rij, etag });
    } else if (etag !== rij.etag) {
      acties.push(terugTeHalen(item) ? { actie: 'haal', rij, item } : { actie: 'zet', item, bestand: rij.bestand, uid: rij.uid });
    }
  }

  for (const item of items) {
    if (gekoppeld.has(slSleutel(item.soort, item.id))) continue;
    const bestand = slBestandNaam(item.soort, item.id);
    bekendeBestanden.add(bestand);
    acties.push({ actie: 'zet', item, bestand, uid: slStandaardUid(item.soort, item.id) });
  }

  for (const bestand of icloud.keys()) {
    if (bekendeBestanden.has(bestand)) continue;
    // Een eigen bestand zonder koppeling (oud of half gelukt): weg. Al het andere is op de
    // iPhone (of Mac) in deze agenda gezet.
    if (/^sl-(taak|afspraak)-/.test(bestand)) acties.push({ actie: 'weg-icloud', bestand, rij: null });
    else acties.push({ actie: 'nieuw', bestand });
  }
  return acties;
}

// ---------------------------------------------------------------------------------
// Terug van de iPhone
// ---------------------------------------------------------------------------------

export interface SlGelezen {
  uid: string;
  titel: string;
  notitie: string;
  locatie: string;
  /** ISO-momenten (van het eerste voorkomen bij een reeks). */
  start: string;
  eind: string;
  heleDag: boolean;
  herhaling: Herhaling | null;
  herhaalTot: Dag | null;
}

const LEEG_AGENDA = { id: '00000000-0000-4000-8000-000000000000', naam: SL_NAAM, kleur: SL_KLEUR, schrijfbaar: true, email: '' };

function herhalingUit(regel: ICAL.Recur, eersteStart: Date, ics: string): { herhaling: Herhaling | null; herhaalTot: Dag | null } {
  const interval = regel.interval || 1;
  const dagen = (regel.parts?.BYDAY ?? []) as string[];
  let h: Herhaling | null = null;
  if (regel.freq === 'DAILY' && interval === 1) h = 'dagelijks';
  else if (regel.freq === 'WEEKLY') {
    const werkdagen = dagen.length === 5 && ['MO', 'TU', 'WE', 'TH', 'FR'].every((d) => dagen.includes(d));
    if (werkdagen && interval === 1) h = 'werkdagen';
    else if (dagen.length <= 1) h = interval === 1 ? 'wekelijks' : interval === 2 ? 'tweewekelijks' : interval === 4 ? 'vierwekelijks' : null;
  } else if (regel.freq === 'MONTHLY' && interval === 1) h = 'maandelijks';
  else if (regel.freq === 'YEARLY' && interval === 1) h = 'jaarlijks';
  if (!h) return { herhaling: null, herhaalTot: null };

  let tot: Dag | null = null;
  if (regel.until) {
    const u = regel.until;
    tot = u.isDate
      ? `${String(u.year).padStart(4, '0')}-${String(u.month).padStart(2, '0')}-${String(u.day).padStart(2, '0')}`
      : inAmsterdam(u.toJSDate()).dag;
  } else if (regel.count) {
    const lijst = afsprakenUitIcs(ics, 'x.ics', LEEG_AGENDA, eersteStart, new Date(eersteStart.getTime() + 20 * 366 * 86_400_000), Math.min(regel.count, 5000));
    const laatste = lijst[lijst.length - 1];
    if (laatste) tot = inAmsterdam(laatste.start).dag;
  }
  return { herhaling: h, herhaalTot: tot };
}

/** Een op de iPhone gemaakte of gewijzigde afspraak als velden, of null (onleesbaar/afgezegd). */
export function leesSlIcs(ics: string): SlGelezen | null {
  let comp: ICAL.Component;
  try {
    comp = new ICAL.Component(ICAL.parse(ics));
  } catch {
    return null;
  }
  const hoofd = comp.getAllSubcomponents('vevent').find((v) => !v.hasProperty('recurrence-id'));
  if (!hoofd) return null;
  const uid = hoofd.getFirstPropertyValue('uid');
  if (typeof uid !== 'string' || !uid) return null;
  const eerste = afsprakenUitIcs(ics, 'x.ics', LEEG_AGENDA, new Date(Date.UTC(1900, 0, 1)), new Date(Date.UTC(2200, 0, 1)), 1)[0];
  if (!eerste) return null;
  const regel = hoofd.getFirstPropertyValue('rrule');
  const h = regel instanceof ICAL.Recur ? herhalingUit(regel, new Date(eerste.start), ics) : { herhaling: null, herhaalTot: null };
  return {
    uid,
    titel: eerste.titel === '(Geen titel)' ? 'Afspraak' : eerste.titel,
    notitie: eerste.notitie,
    locatie: eerste.locatie,
    start: eerste.start,
    eind: eerste.eind,
    heleDag: eerste.heleDag,
    ...h
  };
}

/** Een taak zoals hij in de agenda staat, terug naar de taakvelden. */
export function taakUitGelezen(g: SlGelezen): { titel: string; notitie: string; datum: Dag; tijd: string | null; duur: number | null } {
  const titel = g.titel.replace(/^✓\s*/, '').replace(/^‼\s*URGENT:\s*/, '').trim() || 'Taak';
  const s = inAmsterdam(g.start);
  if (g.heleDag) return { titel, notitie: g.notitie, datum: s.dag, tijd: null, duur: null };
  const duur = Math.round((Date.parse(g.eind) - Date.parse(g.start)) / 60_000);
  return { titel, notitie: g.notitie, datum: s.dag, tijd: s.tijd, duur: duur >= 5 && duur <= 1440 ? duur : null };
}
