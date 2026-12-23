import 'server-only';
import { AgendaFout, dbFout, projectenLijst, type AgendaBron } from '@/lib/agenda/repo';
import type { Project } from '@/lib/agenda/types';
import { kolomOntbreekt, tabelOntbreekt } from '@/lib/db/ontbreekt';
import { rijTitel } from './kern';
import type { Dicht, PlanKleur, Planning, PlanTaak, Rij, Strook, StrookSoort, Wijziging } from './kern';

// Database-toegang voor de planning (migratie 0053). Altijd met de gebruikerscliënt (RLS), ná
// de teamcheck in de pagina of route. Opslaan gaat via planning_wijzigen(): alles of niets.

export const PLANNING_NIET_INGERICHT = 'Planning nog niet ingericht (supabase/UITVOEREN_0053.sql).';

export function isPlanningNietIngericht(e: unknown): boolean {
  return e instanceof AgendaFout && e.code === 'tabel_ontbreekt';
}

function planFout(error: unknown): AgendaFout {
  if (tabelOntbreekt(error) || kolomOntbreekt(error)) return new AgendaFout(503, PLANNING_NIET_INGERICHT, 'tabel_ontbreekt');
  const code = (error as { code?: string } | null)?.code;
  if (code === '23505') return new AgendaFout(409, 'Dit project staat al in de planning.');
  if (code === '23503') return new AgendaFout(409, 'Iemand anders heeft dit net verwijderd.');
  if (code === '23514') return new AgendaFout(400, 'Deze periode kan niet (controleer de datums).');
  return dbFout(error);
}

const RIJ = 'id,project_id,client_id,naam,eigen_naam,kleur,positie';
const STROOK = 'id,rij_id,soort,titel,van,tot,voorlopig,klaar,personen,notitie';

interface RijDb {
  id: string;
  project_id: string | null;
  client_id: string | null;
  naam: string;
  eigen_naam: boolean;
  kleur: string;
  positie: number;
}
interface StrookDb {
  id: string;
  rij_id: string;
  soort: string;
  titel: string;
  van: string;
  tot: string;
  voorlopig: boolean;
  klaar: boolean;
  personen: string[] | null;
  notitie: string;
}

const naarRij = (r: RijDb): Rij => ({
  id: r.id,
  projectId: r.project_id,
  klantId: r.client_id,
  naam: r.naam,
  eigenNaam: r.eigen_naam,
  kleur: r.kleur as PlanKleur,
  positie: Number(r.positie)
});
const naarStrook = (r: StrookDb): Strook => ({
  id: r.id,
  rijId: r.rij_id,
  soort: r.soort as StrookSoort,
  titel: r.titel,
  van: r.van,
  tot: r.tot,
  voorlopig: r.voorlopig,
  klaar: r.klaar,
  personen: r.personen ?? [],
  notitie: r.notitie
});

/** Alles: rijen, stroken en wanneer we dicht zijn. */
export async function planningOphalen(bron: AgendaBron): Promise<Planning> {
  const [r, s, d] = await Promise.all([
    bron.sb.from('planning_rijen').select(RIJ).order('positie').order('id').limit(2000),
    bron.sb.from('planning_stroken').select(STROOK).order('van').order('id').limit(10000),
    bron.sb.from('planning_dicht').select('id,van,tot,reden').order('van').limit(1000)
  ]);
  const error = r.error ?? s.error ?? d.error;
  if (error) throw planFout(error);
  return {
    rijen: ((r.data ?? []) as RijDb[]).map(naarRij),
    stroken: ((s.data ?? []) as StrookDb[]).map(naarStrook),
    dicht: (d.data ?? []) as Dicht[]
  };
}

/** Open projecttaken met een datum (RLS: projecttaken ziet het hele team). */
async function projectTaken(bron: AgendaBron): Promise<PlanTaak[]> {
  const { data, error } = await bron.sb
    .from('tasks')
    .select('id,title,due_date,project_id,toegewezen:task_assignees(user_id)')
    .is('completed_at', null)
    .not('project_id', 'is', null)
    .not('due_date', 'is', null)
    .order('due_date')
    .limit(2000);
  if (error) throw dbFout(error);
  return (data ?? []).map((t) => ({
    id: t.id as string,
    titel: t.title as string,
    datum: t.due_date as string,
    projectId: t.project_id as string,
    toegewezen: ((t.toegewezen ?? []) as { user_id: string }[]).map((x) => x.user_id)
  }));
}

export interface PlanningScherm {
  planning: Planning;
  projecten: Project[];
  taken: PlanTaak[];
  /** Namen van klanten bij rijen zonder project (hint bij het koppelen). */
  klanten: Record<string, string>;
}

/** Alles voor /planning in één keer. */
export async function planningScherm(bron: AgendaBron): Promise<PlanningScherm> {
  const [planning, projecten, taken] = await Promise.all([planningOphalen(bron), projectenLijst(bron, { selectie: 'alle' }), projectTaken(bron)]);
  const ids = [...new Set(planning.rijen.filter((r) => !r.projectId && r.klantId).map((r) => r.klantId as string))];
  const klanten: Record<string, string> = {};
  if (ids.length) {
    const { data, error } = await bron.sb.from('clients').select('id,company_name').in('id', ids);
    if (error) throw dbFout(error);
    for (const k of data ?? []) klanten[k.id as string] = k.company_name as string;
  }
  return { planning, projecten, taken, klanten };
}

/** Slaat een reeks wijzigingen in één keer op; geeft hoeveel ervan op iets verwijderds sloegen. */
export async function planningWijzigen(bron: AgendaBron, w: Wijziging): Promise<number> {
  const { data, error } = await bron.sb.rpc('planning_wijzigen', { p: w });
  if (error) throw planFout(error);
  return Number(data) || 0;
}

/** De planning van een paar projecten (project- en klantpagina). null = migratie 0053 is er nog niet. */
export async function planningVanProjecten(bron: AgendaBron, projectIds: string[]): Promise<Pick<Planning, 'rijen' | 'stroken'> | null> {
  if (!bron.team) return null;
  if (!projectIds.length) return { rijen: [], stroken: [] };
  try {
    const { data, error } = await bron.sb.from('planning_rijen').select(`${RIJ},stroken:planning_stroken(${STROOK})`).in('project_id', projectIds).order('positie');
    if (error) throw planFout(error);
    const rijen = (data ?? []) as unknown as (RijDb & { stroken: StrookDb[] | null })[];
    return { rijen: rijen.map(naarRij), stroken: rijen.flatMap((r) => (r.stroken ?? []).map(naarStrook)) };
  } catch (e) {
    // Een extra blok mag de pagina zelf nooit tegenhouden.
    if (!isPlanningNietIngericht(e)) console.error('[planning]', (e as Error)?.message ?? e);
    return null;
  }
}

export interface PlanRegel {
  strook: Strook;
  kleur: PlanKleur;
  /** Naam op het bord, en het project of de klant als die anders heet. */
  naam: string;
  sub: string;
}

/** Wat er nu loopt en wat tot en met `tot` begint (dashboard). null = nog niet ingericht. */
export async function planningNu(bron: AgendaBron, vandaag: string, tot: string): Promise<PlanRegel[] | null> {
  if (!bron.team) return null;
  const { data, error } = await bron.sb
    .from('planning_stroken')
    .select(`${STROOK},rij:planning_rijen!inner(naam,eigen_naam,kleur,project:projects(naam,status,client:clients(company_name)))`)
    .gte('tot', vandaag)
    .lte('van', tot)
    .eq('klaar', false)
    .order('van')
    .order('tot')
    .limit(60);
  if (error) {
    if (tabelOntbreekt(error) || kolomOntbreekt(error)) return null;
    throw planFout(error);
  }
  type Rijtje = StrookDb & {
    rij: { naam: string; eigen_naam: boolean; kleur: string; project: { naam: string; status: string; client: { company_name: string } | null } | null };
  };
  return ((data ?? []) as unknown as Rijtje[])
    .filter((r) => r.rij.project?.status !== 'afgerond')
    .map((r) => ({
      strook: naarStrook(r),
      kleur: r.rij.kleur as PlanKleur,
      ...rijTitel({ naam: r.rij.naam, eigenNaam: r.rij.eigen_naam }, r.rij.project && { naam: r.rij.project.naam, klantNaam: r.rij.project.client?.company_name ?? null })
    }));
}
