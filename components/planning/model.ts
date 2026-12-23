import type { Project } from '@/lib/agenda/types';
import { PLAN_KLEUREN, dagNr, maandagNr, nrDag, opBegin, type PlanKleur, type Planning, type Rij, type Strook } from '@/lib/planning/kern';

// Wat het scherm van de planning tekent: regels (per project of per persoon) en de tijdschaal.

export type Zoom = 'jaar' | 'half' | 'kwartaal' | 'maand';
export const ZOOMS: { id: Zoom; label: string; dagen: number; min: number }[] = [
  { id: 'jaar', label: 'Jaar', dagen: 364, min: 2.6 },
  { id: 'half', label: 'Half jaar', dagen: 182, min: 4.4 },
  { id: 'kwartaal', label: 'Kwartaal', dagen: 91, min: 8 },
  { id: 'maand', label: 'Maand', dagen: 28, min: 26 }
];

/** Eén regel op het bord. `sleutel`: rij-id, 'p:<project>' (nog niet ingepland) of 'u:<persoon>'. */
export interface Regel {
  sleutel: string;
  soort: 'rij' | 'project' | 'persoon';
  rij: Rij | null;
  project: Project | null;
  persoonId: string | null;
  naam: string;
  sub: string;
  kleur: PlanKleur | null;
  stroken: Strook[];
}

export type Selectie = { soort: 'strook'; id: string } | { soort: 'regel'; sleutel: string } | { soort: 'week'; maandag: number } | null;

export interface Schaal {
  start: number;
  eind: number;
  ppd: number;
}
export const xVan = (s: Schaal, nr: number) => (nr - s.start) * s.ppd;

/** De kleur die het minst voorkomt (in de volgorde van het palet). */
export function vrijeKleur(rijen: Rij[]): PlanKleur {
  const n = (k: PlanKleur) => rijen.filter((r) => r.kleur === k).length;
  return PLAN_KLEUREN.reduce((beste, k) => (n(k) < n(beste) ? k : beste), PLAN_KLEUREN[0]);
}

export function nieuweRij(p: Project, rijen: Rij[]): Rij {
  return {
    id: crypto.randomUUID(),
    projectId: p.id,
    klantId: p.klantId,
    naam: p.naam.slice(0, 120),
    eigenNaam: false,
    kleur: vrijeKleur(rijen),
    positie: Math.max(0, ...rijen.map((r) => r.positie)) + 1
  };
}

export function nieuweStrook(rijId: string, van: string, tot: string, extra: Partial<Strook> = {}): Strook {
  return { id: crypto.randomUUID(), rijId, soort: 'strook', titel: '', van, tot, voorlopig: false, klaar: false, personen: [], notitie: '', ...extra };
}

/** Eerste maandag na de laatste strook, maar niet eerder dan de eerstvolgende maandag (of vandaag). */
export function volgendePlek(stroken: Strook[], vandaag: string): string {
  const laatst = Math.max(0, ...stroken.map((s) => dagNr(s.tot)));
  return nrDag(Math.max(laatst ? maandagNr(laatst) + 7 : 0, maandagNr(dagNr(vandaag) + 6)));
}

export function strokenVan(planning: Planning, rijId: string): Strook[] {
  return planning.stroken.filter((s) => s.rijId === rijId).sort(opBegin);
}
