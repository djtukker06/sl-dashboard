import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { kolomOntbreekt, tabelOntbreekt } from '@/lib/db/ontbreekt';
import {
  dbZoekTermen,
  LEGE_INHOUD,
  ORDE_VELDEN,
  type BulkActie,
  type Kleur,
  type MapRij,
  type Notitie,
  type NotitieFilter,
  type NotitieMap,
  type NotitieRij,
  type NotitieSamenvatting,
  type NotitieTag,
  type Organisatie,
  type TiptapKnoop
} from './kern';

// Database-kant van de Scratchpad (tabel public.notities, migratie 0031). Altijd met de
// gebruikerscliënt van het teamlid (lid.sb): RLS bepaalt wat iemand ziet (gedeeld + eigen
// privé) en schrijft; de database zet updated_by/updated_at en houdt created_by vast.
//
// Mappen, tags en kleuren komen uit migratie 0052. Is die nog niet uitgevoerd, dan werken de
// notities gewoon door zonder (metOrde valt terug op de kolommen van 0031).

export const SCRATCHPAD_NIET_INGERICHT = 'De Scratchpad werkt zodra migratie 0031 is uitgevoerd (supabase/UITVOEREN_0031.sql).';

export const MAPPEN_NIET_INGERICHT = 'Mappen, tags en kleuren werken zodra migratie 0052 is uitgevoerd (supabase/UITVOEREN_0052.sql).';

export class NotitieFout extends Error {
  status: number;
  code?: string;
  /** Bij een conflict (409): de huidige versie in de database. */
  huidig?: Notitie;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function isScratchpadNietIngericht(e: unknown): boolean {
  return e instanceof NotitieFout && e.code === 'tabel_ontbreekt';
}

type DbFout = { code?: string; message?: string };

function dbFout(error: DbFout): NotitieFout {
  if (tabelOntbreekt(error)) return new NotitieFout(503, SCRATCHPAD_NIET_INGERICHT, 'tabel_ontbreekt');
  if (error.code === '23514') {
    // Eigen meldingen van de database (mappen in een kring, te diep) zijn voor de gebruiker.
    const eigen = /^(Een map kan|Mappen kunnen)/.test(error.message ?? '');
    return new NotitieFout(400, eigen ? error.message! : 'Deze notitie is te groot of ongeldig.');
  }
  if (error.code === '23503') {
    const wat = /map_id|ouder_id/.test(error.message ?? '') ? 'Die map' : /tag_id/.test(error.message ?? '') ? 'Die tag' : 'Die klant of dat project';
    return new NotitieFout(400, `${wat} bestaat niet (meer).`);
  }
  if (error.code === '42501') return new NotitieFout(403, error.message?.startsWith('Alleen de maker') ? error.message : 'Dit mag je niet wijzigen.', 'geen_recht');
  const f = new NotitieFout(500, 'Er ging iets mis. Probeer het opnieuw.');
  f.cause = error;
  return f;
}

const LIJST_KOLOMMEN =
  'id, titel, emoji, fragment, client_id, project_id, prive, vastgepind, created_by, updated_by, created_at, updated_at, clients(company_name, status), projects(naam)';
const ORDE_KOLOMMEN = 'map_id, kleur, notitie_mappen(id, naam, emoji, kleur), notitie_tag_links(notitie_tags(id, naam, kleur))';
const kolommen = (orde: boolean, volledig = false) => [LIJST_KOLOMMEN, orde && ORDE_KOLOMMEN, volledig && 'inhoud'].filter(Boolean).join(', ');

/** Tot dit tijdstip niet opnieuw proberen of 0052 er al is (scheelt een mislukte query per verzoek). */
let zonderOrdeTot = 0;

/**
 * Voert een query uit met de kolommen van 0052; bestaan die (nog) niet, dan nog eens zonder.
 * `doe(orde)` moet dus bij orde = false alles van 0052 weglaten.
 */
async function metOrde<T>(doe: (orde: boolean) => PromiseLike<{ data: T; error: DbFout | null }>): Promise<{ data: T; error: DbFout | null; orde: boolean }> {
  if (Date.now() >= zonderOrdeTot) {
    const r = await doe(true);
    if (!r.error || !kolomOntbreekt(r.error)) return { ...r, orde: true };
  }
  const r = await doe(false);
  if (!r.error) zonderOrdeTot = Math.max(zonderOrdeTot, Date.now() + 15_000);
  return { ...r, orde: false };
}

/** Zonder 0052: de velden daarvan weglaten; blijft er niets over, dan de uitleg. */
function zonderOrde(rij: NotitieRij): NotitieRij {
  const rest = { ...rij };
  delete rest.map_id;
  delete rest.kleur;
  delete rest.links;
  if (Object.keys(rij).length && !Object.keys(rest).length) throw new NotitieFout(503, MAPPEN_NIET_INGERICHT, 'mappen_ontbreekt');
  return rest;
}

const alleenOrde = (rij: NotitieRij) => Object.keys(rij).every((k) => (ORDE_VELDEN as readonly string[]).includes(k));

interface DbRij {
  id: string;
  titel: string;
  emoji: string | null;
  fragment: string | null;
  client_id: string | null;
  project_id: string | null;
  prive: boolean;
  vastgepind: boolean;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
  clients: { company_name: string; status?: string | null } | { company_name: string; status?: string | null }[] | null;
  projects: { naam: string } | { naam: string }[] | null;
  kleur?: Kleur | null;
  notitie_mappen?: NotitieSamenvatting['map'] | NonNullable<NotitieSamenvatting['map']>[] | null;
  notitie_tag_links?: { notitie_tags: NotitieTag | NotitieTag[] | null }[] | null;
  inhoud?: TiptapKnoop;
}

const een = <T>(v: T | T[] | null): T | null => (Array.isArray(v) ? (v[0] ?? null) : v);

function naarSamenvatting(r: DbRij): NotitieSamenvatting {
  const klant = een(r.clients);
  const project = een(r.projects);
  return {
    id: r.id,
    titel: r.titel ?? '',
    emoji: r.emoji,
    fragment: r.fragment ?? '',
    klant: r.client_id ? { id: r.client_id, naam: klant?.company_name ?? 'Klant', lead: klant?.status === 'lead' || klant?.status === 'koud' } : null,
    project: r.project_id ? { id: r.project_id, naam: project?.naam ?? 'Project' } : null,
    prive: r.prive,
    vastgepind: r.vastgepind,
    map: een(r.notitie_mappen ?? null),
    kleur: r.kleur ?? null,
    tags: (r.notitie_tag_links ?? [])
      .map((l) => een(l.notitie_tags))
      .filter((t): t is NotitieTag => t !== null)
      .sort((a, b) => a.naam.localeCompare(b.naam, 'nl')),
    gemaaktDoor: r.created_by,
    bewerktDoor: r.updated_by,
    gemaaktOp: r.created_at,
    bewerktOp: r.updated_at
  };
}

function naarNotitie(r: DbRij): Notitie {
  return { ...naarSamenvatting(r), inhoud: r.inhoud && typeof r.inhoud === 'object' ? r.inhoud : LEGE_INHOUD };
}

/** Zoveel notities passen er in de lijst (de browser filtert en groepeert ze zelf). */
export const LIJST_MAX = 1000;

export interface LijstOpties {
  q?: string;
  filter?: NotitieFilter;
  klantId?: string | null;
  projectId?: string | null;
  mijnId: string;
  limiet?: number;
}

/** Notities (niet verwijderd): vastgepind eerst, dan laatst bewerkt. */
export async function notitiesLijst(sb: SupabaseClient, o: LijstOpties): Promise<NotitieSamenvatting[]> {
  const { data, error } = await metOrde((orde) => {
    let q = sb.from('notities').select(kolommen(orde)).is('verwijderd_op', null);
    if (o.klantId) q = q.eq('client_id', o.klantId);
    if (o.projectId) q = q.eq('project_id', o.projectId);
    if (o.filter === 'mijn') q = q.eq('created_by', o.mijnId);
    else if (o.filter === 'klant') q = q.not('client_id', 'is', null);
    else if (o.filter === 'project') q = q.not('project_id', 'is', null);
    else if (o.filter === 'prive') q = q.eq('prive', true);
    // Zoeken in titel en volledige tekst: elke term moet ergens voorkomen (EN tussen termen).
    for (const t of dbZoekTermen(o.q ?? '')) q = q.or(`titel.ilike.*${t}*,inhoud_tekst.ilike.*${t}*`);
    return q
      .order('vastgepind', { ascending: false })
      .order('updated_at', { ascending: false })
      .limit(Math.min(LIJST_MAX, o.limiet ?? LIJST_MAX));
  });
  if (error) throw dbFout(error);
  return ((data ?? []) as unknown as DbRij[]).map(naarSamenvatting);
}

/** De prullenbak: zacht verwijderd, laatst verwijderd bovenaan. Notities gaan nooit vanzelf weg. */
export async function notitiesPrullenbak(sb: SupabaseClient): Promise<NotitieSamenvatting[]> {
  const { data, error } = await metOrde((orde) =>
    sb.from('notities').select(kolommen(orde)).not('verwijderd_op', 'is', null).order('verwijderd_op', { ascending: false }).limit(LIJST_MAX)
  );
  if (error) throw dbFout(error);
  return ((data ?? []) as unknown as DbRij[]).map(naarSamenvatting);
}

/** Notities waarvan de tekst naar deze notitie verwijst ("Genoemd in"). */
export async function notitieVerwijzingen(sb: SupabaseClient, id: string): Promise<NotitieSamenvatting[]> {
  const { data, error } = await sb
    .from('notities')
    .select(kolommen(true))
    .contains('links', [id])
    .neq('id', id)
    .is('verwijderd_op', null)
    .order('updated_at', { ascending: false })
    .limit(50);
  if (error) {
    if (kolomOntbreekt(error)) return [];
    throw dbFout(error);
  }
  return ((data ?? []) as unknown as DbRij[]).map(naarSamenvatting);
}

export async function notitieOphalen(sb: SupabaseClient, id: string): Promise<Notitie | null> {
  const { data, error } = await metOrde((orde) => sb.from('notities').select(kolommen(orde, true)).eq('id', id).is('verwijderd_op', null).maybeSingle());
  if (error) throw dbFout(error);
  return data ? naarNotitie(data as unknown as DbRij) : null;
}

/** Klant van een project (om een notitie bij een project ook aan de klant te hangen). */
async function klantVanProject(sb: SupabaseClient, projectId: string): Promise<string | null | undefined> {
  const { data, error } = await sb.from('projects').select('client_id').eq('id', projectId).maybeSingle();
  if (error) throw dbFout(error);
  if (!data) return undefined;
  return (data as { client_id: string | null }).client_id;
}

async function vulKlantBijProject(sb: SupabaseClient, rij: NotitieRij): Promise<void> {
  if (!rij.project_id || rij.client_id !== undefined) return;
  const klant = await klantVanProject(sb, rij.project_id);
  if (klant === undefined) throw new NotitieFout(400, 'Dat project bestaat niet (meer).');
  if (klant) rij.client_id = klant;
}

/**
 * Map en koppeling vullen elkaar aan: een notitie in een klantmap hangt vanzelf aan die klant (of
 * dat project), en een notitie die je bij een klant maakt komt vanzelf in diens map. Alleen
 * voor wat niet is meegegeven (undefined); expliciet leeg (null) blijft leeg.
 */
async function vulVanuitMap(sb: SupabaseClient, rij: NotitieRij): Promise<void> {
  const kol = 'id, client_id, project_id';
  type M = { id: string; client_id: string | null; project_id: string | null };
  if (rij.map_id) {
    if (rij.client_id !== undefined || rij.project_id !== undefined) return;
    const { data, error } = await sb.from('notitie_mappen').select(kol).eq('id', rij.map_id).maybeSingle();
    if (error) throw dbFout(error);
    const m = data as M | null;
    if (m?.client_id) rij.client_id = m.client_id;
    if (m?.project_id) rij.project_id = m.project_id;
    return;
  }
  if (rij.map_id !== undefined || (!rij.client_id && !rij.project_id)) return;
  const zoek = async (kolom: 'project_id' | 'client_id', id: string) => {
    let q = sb.from('notitie_mappen').select(kol).eq(kolom, id);
    if (kolom === 'client_id') q = q.is('project_id', null);
    const { data, error } = await q.order('created_at').limit(1);
    if (error) throw dbFout(error);
    return (data as M[] | null)?.[0]?.id;
  };
  const map = (rij.project_id && (await zoek('project_id', rij.project_id))) || (rij.client_id && (await zoek('client_id', rij.client_id)));
  if (map) rij.map_id = map;
}

/** Zet precies deze tags op de notitie. */
async function zetTags(sb: SupabaseClient, id: string, tags: string[]): Promise<void> {
  const { data, error } = await sb.from('notitie_tag_links').select('tag_id').eq('notitie_id', id);
  if (error) throw tagFout(error);
  const nu = new Set((data ?? []).map((r) => (r as { tag_id: string }).tag_id));
  const weg = [...nu].filter((t) => !tags.includes(t));
  const erbij = tags.filter((t) => !nu.has(t));
  if (weg.length) {
    const r = await sb.from('notitie_tag_links').delete().eq('notitie_id', id).in('tag_id', weg);
    if (r.error) throw tagFout(r.error);
  }
  if (erbij.length) {
    const r = await sb.from('notitie_tag_links').upsert(
      erbij.map((tag_id) => ({ notitie_id: id, tag_id })),
      { onConflict: 'notitie_id,tag_id', ignoreDuplicates: true }
    );
    if (r.error) throw tagFout(r.error);
  }
}

const tagFout = (error: DbFout) => (kolomOntbreekt(error) ? new NotitieFout(503, MAPPEN_NIET_INGERICHT, 'mappen_ontbreekt') : dbFout(error));

export async function notitieMaken(sb: SupabaseClient, rij: NotitieRij, tags?: string[]): Promise<Notitie> {
  await vulKlantBijProject(sb, rij);
  const { data, error, orde } = await metOrde(async (orde) => {
    if (orde) {
      try {
        await vulVanuitMap(sb, rij);
      } catch (e) {
        // Geen tabel met mappen: metOrde probeert het zonder. Andere fouten gewoon doorgeven.
        if (!isScratchpadNietIngericht(e)) throw e;
      }
    }
    return sb
      .from('notities')
      .insert(orde ? rij : zonderOrde(rij))
      .select(kolommen(orde, true))
      .single();
  });
  if (error) throw dbFout(error);
  const n = naarNotitie(data as unknown as DbRij);
  if (!orde || !tags?.length) return n;
  await zetTags(sb, n.id, tags);
  return (await notitieOphalen(sb, n.id)) ?? n;
}

/**
 * Wijzigt een notitie. Met `sinds` alleen als niemand hem intussen heeft gewijzigd; anders
 * een 409 met de huidige versie (zo overschrijft autosave nooit het werk van een ander).
 * Alleen ordenen (map, kleur, vastpinnen, tags) raakt de tekst niet en kan dus altijd.
 * Ook een zacht verwijderde notitie is te wijzigen (terugzetten via verwijderd_op = null).
 */
export async function notitieWijzigen(sb: SupabaseClient, id: string, rij: NotitieRij, sinds: string | null, tags?: string[]): Promise<NotitieSamenvatting> {
  await vulKlantBijProject(sb, rij);
  const basis = alleenOrde(rij) ? null : sinds;
  if (Object.keys(rij).length) {
    const { data, error } = await metOrde((orde) => {
      let q = sb
        .from('notities')
        .update(orde ? rij : zonderOrde(rij))
        .eq('id', id);
      if (basis) q = q.eq('updated_at', basis);
      return q.select(kolommen(orde)).maybeSingle();
    });
    if (error) throw dbFout(error);
    if (!data) {
      const huidig = basis ? await notitieOphalen(sb, id) : null;
      if (huidig) {
        const f = new NotitieFout(409, 'Deze notitie is intussen ook door iemand anders bewerkt.', 'conflict');
        f.huidig = huidig;
        throw f;
      }
      throw new NotitieFout(404, 'Deze notitie bestaat niet (meer).', 'niet_gevonden');
    }
    if (!tags) return naarSamenvatting(data as unknown as DbRij);
  }
  if (tags) await zetTags(sb, id, tags);
  const [n] = await samenvattingen(sb, [id]);
  if (!n) throw new NotitieFout(404, 'Deze notitie bestaat niet (meer).', 'niet_gevonden');
  return n;
}

async function samenvattingen(sb: SupabaseClient, ids: string[]): Promise<NotitieSamenvatting[]> {
  const { data, error } = await metOrde((orde) => sb.from('notities').select(kolommen(orde)).in('id', ids));
  if (error) throw dbFout(error);
  return ((data ?? []) as unknown as DbRij[]).map(naarSamenvatting);
}

/** Eén actie op meerdere notities; geeft terug hoe ze er daarna uitzien. */
export async function notitiesActie(sb: SupabaseClient, ids: string[], a: BulkActie): Promise<NotitieSamenvatting[]> {
  if (a.soort === 'tagErbij' || a.soort === 'tagEraf') {
    const r =
      a.soort === 'tagErbij'
        ? await sb.from('notitie_tag_links').upsert(
            ids.map((notitie_id) => ({ notitie_id, tag_id: a.tagId })),
            { onConflict: 'notitie_id,tag_id', ignoreDuplicates: true }
          )
        : await sb.from('notitie_tag_links').delete().eq('tag_id', a.tagId).in('notitie_id', ids);
    if (r.error) throw tagFout(r.error);
  } else {
    const rij: NotitieRij =
      a.soort === 'map'
        ? { map_id: a.mapId }
        : a.soort === 'kleur'
          ? { kleur: a.kleur }
          : a.soort === 'vastgepind'
            ? { vastgepind: a.aan }
            : { verwijderd_op: a.soort === 'verwijderen' ? new Date().toISOString() : null };
    let q = sb.from('notities').update(rij).in('id', ids);
    // Al verwijderd (door een ander) niet nog eens verwijderen: dan schuift de datum op.
    if (a.soort === 'verwijderen') q = q.is('verwijderd_op', null);
    const { error } = await q;
    if (error) throw tagFout(error);
  }
  return samenvattingen(sb, ids);
}

/** Zacht verwijderen (ongedaan te maken met PATCH { verwijderd: false }). */
export async function notitieVerwijderen(sb: SupabaseClient, id: string): Promise<void> {
  const { data, error } = await sb.from('notities').update({ verwijderd_op: new Date().toISOString() }).eq('id', id).is('verwijderd_op', null).select('id');
  if (error) throw dbFout(error);
  if (!data?.length) throw new NotitieFout(404, 'Deze notitie bestaat niet (meer).', 'niet_gevonden');
}

// ---------- mappen en tags (migratie 0052) ----------

const MAP_KOLOMMEN = 'id, naam, emoji, kleur, ouder_id, positie, client_id, project_id, clients(company_name, status), projects(naam)';
type MapDbRij = Pick<DbRij, 'id' | 'emoji' | 'client_id' | 'project_id' | 'clients' | 'projects'> & {
  naam: string;
  kleur: Kleur | null;
  ouder_id: string | null;
  positie: number;
};

function naarMap(r: MapDbRij): NotitieMap {
  const klant = een(r.clients);
  return {
    id: r.id,
    naam: r.naam,
    emoji: r.emoji,
    kleur: r.kleur,
    ouderId: r.ouder_id,
    positie: r.positie,
    klant: r.client_id ? { id: r.client_id, naam: klant?.company_name ?? 'Klant', lead: klant?.status === 'lead' || klant?.status === 'koud' } : null,
    project: r.project_id ? { id: r.project_id, naam: een(r.projects)?.naam ?? 'Project' } : null
  };
}

/** Alle mappen en tags, of null als migratie 0052 nog niet is uitgevoerd. */
export async function organisatieOphalen(sb: SupabaseClient): Promise<Organisatie | null> {
  const [m, t] = await Promise.all([
    sb.from('notitie_mappen').select(MAP_KOLOMMEN).order('positie').order('naam').limit(LIJST_MAX),
    sb.from('notitie_tags').select('id, naam, kleur').order('naam').limit(LIJST_MAX)
  ]);
  const error = m.error ?? t.error;
  if (error) {
    if (kolomOntbreekt(error)) return null;
    throw dbFout(error);
  }
  return { mappen: ((m.data ?? []) as unknown as MapDbRij[]).map(naarMap), tags: (t.data ?? []) as NotitieTag[] };
}

/** Een map bij een project hangt ook aan de klant van dat project. */
async function vulMapKlant(sb: SupabaseClient, rij: MapRij): Promise<void> {
  if (!rij.project_id || rij.client_id) return;
  const klant = await klantVanProject(sb, rij.project_id);
  if (klant === undefined) throw new NotitieFout(400, 'Dat project bestaat niet (meer).');
  if (klant) rij.client_id = klant;
}

export async function mapMaken(sb: SupabaseClient, rij: MapRij): Promise<NotitieMap> {
  await vulMapKlant(sb, rij);
  if (rij.positie === undefined) {
    // Onderaan bij de andere mappen op hetzelfde niveau.
    const q = sb.from('notitie_mappen').select('positie');
    const { data, error } = await (rij.ouder_id ? q.eq('ouder_id', rij.ouder_id) : q.is('ouder_id', null)).order('positie', { ascending: false }).limit(1);
    if (error) throw tagFout(error);
    rij.positie = ((data as { positie: number }[] | null)?.[0]?.positie ?? 0) + 1;
  }
  const { data, error } = await sb.from('notitie_mappen').insert(rij).select(MAP_KOLOMMEN).single();
  if (error) throw tagFout(error);
  return naarMap(data as unknown as MapDbRij);
}

export async function mapWijzigen(sb: SupabaseClient, id: string, rij: MapRij): Promise<NotitieMap> {
  await vulMapKlant(sb, rij);
  const { data, error } = await sb.from('notitie_mappen').update(rij).eq('id', id).select(MAP_KOLOMMEN).maybeSingle();
  if (error) throw tagFout(error);
  if (!data) throw new NotitieFout(404, 'Deze map bestaat niet (meer).', 'niet_gevonden');
  return naarMap(data as unknown as MapDbRij);
}

/** Map weg; notities en submappen schuiven door naar de map erboven (trigger in 0052). */
export async function mapVerwijderen(sb: SupabaseClient, id: string): Promise<void> {
  const { data, error } = await sb.from('notitie_mappen').delete().eq('id', id).select('id');
  if (error) throw tagFout(error);
  if (!data?.length) throw new NotitieFout(404, 'Deze map bestaat niet (meer).', 'niet_gevonden');
}

const TAG_BESTAAT = 'Er is al een tag met die naam.';

export async function tagMaken(sb: SupabaseClient, rij: { naam?: string; kleur?: Kleur }): Promise<NotitieTag> {
  const { data, error } = await sb.from('notitie_tags').insert(rij).select('id, naam, kleur').single();
  if (error) throw error.code === '23505' ? new NotitieFout(409, TAG_BESTAAT, 'bestaat_al') : tagFout(error);
  return data as NotitieTag;
}

export async function tagWijzigen(sb: SupabaseClient, id: string, rij: { naam?: string; kleur?: Kleur }): Promise<NotitieTag> {
  const { data, error } = await sb.from('notitie_tags').update(rij).eq('id', id).select('id, naam, kleur').maybeSingle();
  if (error) throw error.code === '23505' ? new NotitieFout(409, TAG_BESTAAT, 'bestaat_al') : tagFout(error);
  if (!data) throw new NotitieFout(404, 'Deze tag bestaat niet (meer).', 'niet_gevonden');
  return data as NotitieTag;
}

/** Tag weg, van elke notitie af; de notities zelf blijven. */
export async function tagVerwijderen(sb: SupabaseClient, id: string): Promise<void> {
  const { data, error } = await sb.from('notitie_tags').delete().eq('id', id).select('id');
  if (error) throw tagFout(error);
  if (!data?.length) throw new NotitieFout(404, 'Deze tag bestaat niet (meer).', 'niet_gevonden');
}
