// Ordenen in de Scratchpad (migratie 0052): de mappenboom, kruimelpad, wat er in een weergave
// hoort, groeperen (lijst en bord), sorteren en de plek na slepen. Puur en zonder imports
// (alleen types), zodat scripts/test-notities.mjs dit bestand direct laadt.
import type { Kleur, NotitieMap, NotitieSamenvatting, NotitieTag } from './kern';

/** Zo diep mogen mappen in elkaar (zelfde grens als de trigger in de database). */
export const MAX_DIEPTE = 6;

// ---------- wat staat er in het hoofdvenster ----------
/** Een vaste weergave, of alles in een map, met een tag, of van een klant of project. */
export type Blik =
  | { soort: 'alles' | 'vast' | 'mijn' | 'prive' | 'los' | 'prullenbak' }
  | { soort: 'map' | 'tag' | 'klant' | 'project'; id: string };
export type VasteBlik = 'alles' | 'vast' | 'mijn' | 'prive' | 'los' | 'prullenbak';
export const VASTE_BLIKKEN: VasteBlik[] = ['alles', 'vast', 'mijn', 'prive', 'los', 'prullenbak'];
export const BLIK_LABEL: Record<VasteBlik, string> = {
  alles: 'Alle notities',
  vast: 'Vastgepind',
  mijn: 'Van mij',
  prive: 'Privé',
  los: 'Zonder map',
  prullenbak: 'Prullenbak'
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const zelfdeBlik = (a: Blik, b: Blik) => a.soort === b.soort && ('id' in a ? a.id : '') === ('id' in b ? b.id : '');

/** De weergave uit de URL: ?map=, ?tag=, ?klant=, ?project= of ?toon=prive|…; anders alles. */
export function blikUit(p: { get(naam: string): string | null }): Blik {
  for (const soort of ['map', 'tag', 'project', 'klant'] as const) {
    const id = p.get(soort);
    if (id && UUID.test(id)) return { soort, id: id.toLowerCase() };
  }
  const toon = p.get('toon') as VasteBlik | null;
  return { soort: toon && VASTE_BLIKKEN.includes(toon) ? toon : 'alles' };
}

/** Het adres van een weergave, eventueel met een geopende notitie. */
export function scratchpadUrl(b: Blik, notitieId?: string | null): string {
  const p = new URLSearchParams();
  if ('id' in b) p.set(b.soort, b.id);
  else if (b.soort !== 'alles') p.set('toon', b.soort);
  if (notitieId) p.set('n', notitieId);
  const t = p.toString();
  return `/scratchpad${t ? `?${t}` : ''}`;
}

// ---------- mappenboom ----------
export interface MapKnoop {
  map: NotitieMap;
  kinderen: MapKnoop[];
  diepte: number;
}

const opPlek = (a: NotitieMap, b: NotitieMap) => a.positie - b.positie || a.naam.localeCompare(b.naam, 'nl') || a.id.localeCompare(b.id);

/** De boom. Een map waarvan de ouder ontbreekt (of die in een kring zit) komt bovenaan te staan. */
export function bouwBoom(mappen: NotitieMap[]): MapKnoop[] {
  const bekend = new Set(mappen.map((m) => m.id));
  const perOuder = new Map<string | null, NotitieMap[]>();
  for (const m of mappen) {
    const o = m.ouderId && bekend.has(m.ouderId) ? m.ouderId : null;
    perOuder.set(o, [...(perOuder.get(o) ?? []), m]);
  }
  const gezien = new Set<string>();
  const maak = (ouder: string | null, diepte: number): MapKnoop[] =>
    (perOuder.get(ouder) ?? [])
      .filter((m) => !gezien.has(m.id))
      .sort(opPlek)
      .map((m) => {
        gezien.add(m.id);
        return { map: m, diepte, kinderen: maak(m.id, diepte + 1) };
      });
  const boom = maak(null, 0);
  for (const m of mappen) if (!gezien.has(m.id)) boom.push({ map: { ...m, ouderId: null }, diepte: 0, kinderen: (gezien.add(m.id), maak(m.id, 1)) });
  return boom;
}

/** De boom plat, van boven naar beneden (voor keuzelijsten). */
export function platteBoom(boom: MapKnoop[]): MapKnoop[] {
  return boom.flatMap((k) => [k, ...platteBoom(k.kinderen)]);
}

/** Van de bovenste map tot en met deze map. */
export function kruimels(mappen: NotitieMap[], id: string | null | undefined): NotitieMap[] {
  const op = new Map(mappen.map((m) => [m.id, m]));
  const uit: NotitieMap[] = [];
  for (let m = id ? op.get(id) : undefined; m && !uit.includes(m); m = m.ouderId ? op.get(m.ouderId) : undefined) uit.unshift(m);
  return uit;
}

/** Deze map en alles eronder. */
export function metSubmappen(mappen: NotitieMap[], id: string): Set<string> {
  const uit = new Set([id]);
  for (let gegroeid = true; gegroeid; ) {
    gegroeid = false;
    for (const m of mappen) {
      if (m.ouderId && uit.has(m.ouderId) && !uit.has(m.id)) {
        uit.add(m.id);
        gegroeid = true;
      }
    }
  }
  return uit;
}

/** Hoeveel lagen er onder (en met) deze map zitten. */
function hoogte(mappen: NotitieMap[], id: string, max = 50): number {
  if (max <= 0) return 0;
  return 1 + Math.max(0, ...mappen.filter((m) => m.ouderId === id).map((m) => hoogte(mappen, m.id, max - 1)));
}

/** Mag deze map in `ouderId` (niet in zichzelf of een submap, en niet te diep)? */
export function magNaar(mappen: NotitieMap[], id: string, ouderId: string | null): boolean {
  if (!ouderId) return true;
  if (metSubmappen(mappen, id).has(ouderId)) return false;
  return kruimels(mappen, ouderId).length + hoogte(mappen, id) <= MAX_DIEPTE;
}

/** Aantal notities per map, inclusief submappen. */
export function tellingen(mappen: NotitieMap[], notities: Pick<NotitieSamenvatting, 'map'>[]): Map<string, number> {
  const eigen = new Map<string, number>();
  for (const n of notities) if (n.map) eigen.set(n.map.id, (eigen.get(n.map.id) ?? 0) + 1);
  const uit = new Map<string, number>();
  for (const m of mappen) {
    let som = 0;
    for (const id of metSubmappen(mappen, m.id)) som += eigen.get(id) ?? 0;
    uit.set(m.id, som);
  }
  return uit;
}

/** `positie` voor een map die vlak vóór of ná `doel` komt te staan, op hetzelfde niveau. */
export function positieNaast(mappen: NotitieMap[], id: string, doel: NotitieMap, kant: 'voor' | 'na'): number {
  const rij = mappen.filter((m) => m.ouderId === doel.ouderId && m.id !== id).sort(opPlek);
  const i = rij.findIndex((m) => m.id === doel.id);
  const vorige = kant === 'voor' ? rij[i - 1] : rij[i];
  const volgende = kant === 'voor' ? rij[i] : rij[i + 1];
  if (!vorige) return volgende.positie - 1;
  if (!volgende) return vorige.positie + 1;
  return (vorige.positie + volgende.positie) / 2;
}

// ---------- welke notities ----------
/** Hoort de notitie in deze weergave? Een map toont alleen wat er direct in staat (submappen apart). */
export function inBlik(n: NotitieSamenvatting, b: Blik, mijnId: string): boolean {
  switch (b.soort) {
    case 'vast':
      return n.vastgepind;
    case 'mijn':
      return n.gemaaktDoor === mijnId;
    case 'prive':
      return n.prive;
    case 'los':
      return !n.map;
    case 'map':
      return n.map?.id === b.id;
    case 'tag':
      return n.tags.some((t) => t.id === b.id);
    case 'klant':
      return n.klant?.id === b.id;
    case 'project':
      return n.project?.id === b.id;
    default:
      return true;
  }
}

/** Alle gekozen tags moeten op de notitie zitten. */
export const metTags = (n: Pick<NotitieSamenvatting, 'tags'>, tagIds: string[]) => tagIds.every((id) => n.tags.some((t) => t.id === id));

export type Sortering = 'bewerkt' | 'gemaakt' | 'titel';
export const SORTERINGEN: Sortering[] = ['bewerkt', 'gemaakt', 'titel'];
export const SORTEER_LABEL: Record<Sortering, string> = { bewerkt: 'Laatst bewerkt', gemaakt: 'Nieuwste eerst', titel: 'Titel (A–Z)' };

/** Vastgepind altijd eerst, daarna de gekozen volgorde. Naamloze notities achteraan bij A–Z. */
export function sorteer<T extends Pick<NotitieSamenvatting, 'id' | 'titel' | 'vastgepind' | 'bewerktOp' | 'gemaaktOp'>>(lijst: T[], hoe: Sortering): T[] {
  const op = (a: T, b: T) => {
    if (hoe === 'titel') return Number(!a.titel.trim()) - Number(!b.titel.trim()) || a.titel.localeCompare(b.titel, 'nl', { numeric: true, sensitivity: 'base' });
    return hoe === 'gemaakt' ? Date.parse(b.gemaaktOp) - Date.parse(a.gemaaktOp) : Date.parse(b.bewerktOp) - Date.parse(a.bewerktOp);
  };
  return [...lijst].sort((a, b) => Number(b.vastgepind) - Number(a.vastgepind) || op(a, b) || a.id.localeCompare(b.id));
}

// ---------- groeperen ----------
export type Groepering = 'geen' | 'tag' | 'map' | 'klant';
export const GROEPERINGEN: Groepering[] = ['geen', 'tag', 'map', 'klant'];
export const GROEP_LABEL: Record<Groepering, string> = { geen: 'Niet groeperen', tag: 'Tag', map: 'Map', klant: 'Klant' };

export interface Groep {
  /** Tag, map of klant; null = de rest ("Zonder tag"). */
  id: string | null;
  naam: string;
  kleur: Kleur | null;
  emoji: string | null;
  notities: NotitieSamenvatting[];
}

/**
 * Verdeelt notities in groepen. Bij tags staat een notitie met twee tags in beide groepen. Het bord
 * toont ook lege tags en mappen (`metLege`), zodat je er iets naartoe kunt slepen.
 */
export function groepeer(lijst: NotitieSamenvatting[], op: Groepering, org: { mappen: NotitieMap[]; tags: NotitieTag[] }, metLege = false): Groep[] {
  if (op === 'geen') return [{ id: null, naam: '', kleur: null, emoji: null, notities: lijst }];
  const groepen: Groep[] =
    op === 'tag'
      ? [...org.tags].sort((a, b) => a.naam.localeCompare(b.naam, 'nl')).map((t) => ({ id: t.id, naam: t.naam, kleur: t.kleur, emoji: null, notities: [] }))
      : op === 'map'
        ? platteBoom(bouwBoom(org.mappen)).map(({ map: m }) => ({
            id: m.id,
            naam: kruimels(org.mappen, m.id).map((k) => k.naam).join(' / '),
            kleur: m.kleur,
            emoji: m.emoji,
            notities: []
          }))
        : [...new Map(lijst.filter((n) => n.klant).map((n) => [n.klant!.id, n.klant!.naam]))]
            .sort((a, b) => a[1].localeCompare(b[1], 'nl'))
            .map(([id, naam]) => ({ id, naam, kleur: null, emoji: null, notities: [] }));
  const bij = new Map(groepen.map((g) => [g.id, g]));
  const rest: Groep = { id: null, naam: op === 'tag' ? 'Zonder tag' : op === 'map' ? 'Zonder map' : 'Zonder klant', kleur: null, emoji: null, notities: [] };
  for (const n of lijst) {
    const ids = op === 'tag' ? n.tags.map((t) => t.id) : [op === 'map' ? n.map?.id : n.klant?.id];
    const raak = ids.map((id) => (id ? bij.get(id) : undefined)).filter((g): g is Groep => Boolean(g));
    if (raak.length) raak.forEach((g) => g.notities.push(n));
    else rest.notities.push(n);
  }
  const gevuld = metLege && op !== 'klant' ? groepen : groepen.filter((g) => g.notities.length);
  return rest.notities.length || (metLege && op !== 'klant') ? [...gevuld, rest] : gevuld;
}

/** Volgorde voor nieuwe tags: opeenvolgende kleuren liggen ver uit elkaar. */
const TAG_VOLGORDE: Kleur[] = ['blauw', 'groen', 'oranje', 'paars', 'geel', 'roze', 'rood', 'bruin'];

/** Een kleur voor een nieuwe tag: de minst gebruikte, zodat tags vanzelf uit elkaar te houden zijn. */
export function volgendeKleur(tags: Pick<NotitieTag, 'kleur'>[]): Kleur {
  const aantal = (k: Kleur) => tags.filter((t) => t.kleur === k).length;
  return TAG_VOLGORDE.reduce((beste, k) => (aantal(k) < aantal(beste) ? k : beste));
}
