import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { feedItems } from '@/lib/agenda/feed';
import { minsteAfstandDagen } from '@/lib/agenda/herhaling';
import { schrijfAfspraak } from '@/lib/agenda/repo';
import { kolomOntbreekt } from '@/lib/db/ontbreekt';
import { logFout } from '@/lib/log';
import { AppleAgendaFout, MELDING, accountsVan, davVoor, type AccountRij, type Verbinding } from './koppeling';
import {
  XML_ETAGS,
  XML_MKCALENDAR,
  etagsUit,
  leesSlIcs,
  planSync,
  slAgendaUrl,
  slHash,
  slIcs,
  slSleutel,
  taakUitGelezen,
  type SlActie,
  type SlGelezen,
  type SlItem,
  type SlKoppeling,
  type SlSoort
} from './sl-kern';

// De agenda "Studio Levant" in iCloud (migratie 0046). Per teamlid met een gekoppeld Apple
// ID (het eerst gekoppelde, als het er meer zijn) maakt het systeem in iCloud een echte agenda
// "Studio Levant" en houdt die gelijk met zijn taken en afspraken uit het systeem. Daardoor
// staan ze binnen een minuut op zijn iPhone, Mac en Watch, met meldingen en al.
//
// Gelijktrekken (syncSlAgenda) gaat in één keer de hele kant op, zodat geen enkele route
// het hoeft bij te houden:
//   1. wat er in iCloud staat (alleen de ETags: één PROPFIND),
//   2. wat er volgens de database neergezet is (apple_sl_items: bestand, hash, ETag),
//   3. wat er volgens het systeem in hoort (zelfde selectie als de agenda-link),
// en dan per item: neerzetten, weghalen, of terughalen wat er op de iPhone veranderde (een
// gewijzigde ETag). Op de iPhone nieuw gemaakt = nieuwe afspraak in het systeem; op de iPhone
// weggegooid = afspraak weg (of jij eraf, als er meer deelnemers zijn). Bij een wijziging aan
// beide kanten wint het systeem. Reeksen wijzig je in het systeem.
//
// Wanneer: na elke wijziging via de agenda-API (lib/agenda/api.ts → slNaWijziging, voor het
// hele team, want een afspraak kan van meer mensen zijn), bij het gebruik van de app hooguit
// eens per minuut (slTerughalen: wat er op de iPhone veranderde) en elke nacht (cron).
// Alles best effort: een fout komt in sl_fout en in de logs, nooit bij de gebruiker.

const PARALLEL = 6;
const TERUGHALEN_MS = 60_000;

interface SlVelden {
  id: string;
  sl_aan: boolean;
  sl_agenda_url: string | null;
  sl_gesynct_op: string | null;
  sl_fout: string | null;
}

export interface SlStatus {
  accountId: string;
  aan: boolean;
  gemaakt: boolean;
  gesynctOp: string | null;
  fout: string | null;
}

const SL_VELDEN = 'id, sl_aan, sl_agenda_url, sl_gesynct_op, sl_fout';

/** Het account waar de agenda "Studio Levant" in staat (het eerst gekoppelde), of null. */
async function slAccount(service: SupabaseClient, userId: string): Promise<{ account: AccountRij; sl: SlVelden } | null> {
  let account: AccountRij | undefined;
  try {
    account = (await accountsVan(service, userId))[0];
  } catch (e) {
    if (e instanceof AppleAgendaFout && e.code === 'tabel_ontbreekt') return null; // migratie 0040 ontbreekt
    throw e;
  }
  if (!account) return null;
  const { data, error } = await service.from('apple_agenda_accounts').select(SL_VELDEN).eq('id', account.id).eq('user_id', userId).maybeSingle();
  if (error) {
    if (kolomOntbreekt(error)) return null; // migratie 0046 nog niet uitgevoerd
    throw error;
  }
  return data ? { account, sl: data as SlVelden } : null;
}

/** Voor het venster "Agenda's": staat de agenda "Studio Levant" in iCloud, en gaat het goed? */
export async function slStatus(service: SupabaseClient, userId: string): Promise<SlStatus | null> {
  try {
    const r = await slAccount(service, userId);
    if (!r) return null;
    return { accountId: r.account.id, aan: r.sl.sl_aan, gemaakt: Boolean(r.sl.sl_agenda_url), gesynctOp: r.sl.sl_gesynct_op, fout: r.sl.sl_fout };
  } catch {
    return null;
  }
}

/** De agenda "Studio Levant" aan- of uitzetten. Uit = de agenda gaat ook uit iCloud weg. */
export async function zetSlAan(service: SupabaseClient, userId: string, aan: boolean): Promise<void> {
  const r = await slAccount(service, userId);
  if (!r) throw new AppleAgendaFout('ongeldig', 'Koppel eerst je Apple ID (of voer migratie 0046 uit).');
  const { account, sl } = r;
  if (!aan && sl.sl_agenda_url) {
    try {
      const d = await davVoor({ account, service }, sl.sl_agenda_url, 'DELETE');
      if (d.status >= 300 && d.status !== 404 && d.status !== 410) throw new AppleAgendaFout('icloud', MELDING.icloud, `delete agenda ${d.status}`);
    } catch (e) {
      if (!(e instanceof AppleAgendaFout && e.code === 'opnieuw_koppelen')) throw e;
    }
    await service.from('apple_sl_items').delete().eq('account_id', account.id);
  }
  const patch = aan ? { sl_aan: true, sl_fout: null } : { sl_aan: false, sl_agenda_url: null, sl_gesynct_op: null, sl_fout: null };
  const { error } = await service.from('apple_agenda_accounts').update(patch).eq('id', account.id).eq('user_id', userId);
  if (error) throw error;
}

// ---------------------------------------------------------------------------------
// iCloud
// ---------------------------------------------------------------------------------

function bestandUrl(agendaUrl: string, bestand: string): string {
  return new URL(encodeURIComponent(bestand), agendaUrl.endsWith('/') ? agendaUrl : `${agendaUrl}/`).toString();
}

/** De agenda in iCloud maken (bestaat hij al, dan is dat ook goed). Geeft het adres. */
async function maakAgenda(v: Verbinding): Promise<string> {
  const url = slAgendaUrl(v.account.home_url);
  const r = await davVoor(v, url, 'MKCALENDAR', { body: XML_MKCALENDAR });
  // 201 gemaakt; 405 (of 409 bij sommige servers) = er staat al iets op dat adres.
  if (r.status !== 201 && r.status !== 405 && r.status !== 409) throw new AppleAgendaFout('icloud', MELDING.icloud, `mkcalendar ${r.status}`);
  return url;
}

/** Wat er in de agenda staat (bestand → ETag), of null als de agenda er niet (meer) is. */
async function inhoud(v: Verbinding, url: string): Promise<Map<string, string | null> | null> {
  const r = await davVoor(v, url, 'PROPFIND', { body: XML_ETAGS, diepte: '1' });
  if (r.status === 404 || r.status === 410) return null;
  if (r.status !== 207) throw new AppleAgendaFout('icloud', MELDING.icloud, `propfind sl ${r.status}`);
  return etagsUit(r.tekst, url);
}

// ---------------------------------------------------------------------------------
// Database
// ---------------------------------------------------------------------------------

async function koppelingen(service: SupabaseClient, accountId: string): Promise<SlKoppeling[]> {
  const { data, error } = await service.from('apple_sl_items').select('soort, item_id, bestand, uid, hash, etag').eq('account_id', accountId).limit(5000);
  if (error) throw error;
  return (data ?? []) as SlKoppeling[];
}

async function itemsVan(service: SupabaseClient, userId: string): Promise<SlItem[]> {
  const { taken, afspraken } = await feedItems(service, userId, new Date());
  return [
    ...taken.map((taak): SlItem => ({ soort: 'taak', id: taak.id, taak })),
    ...afspraken.map((afspraak): SlItem => ({ soort: 'afspraak', id: afspraak.id, afspraak }))
  ];
}

/**
 * Gekoppelde items die niet meer in het venster van de agenda-link vallen maar nog wel van jou
 * zijn (afspraak van lang geleden, taak ver vooruit): die blijven in iCloud staan.
 */
async function buitenVenster(service: SupabaseClient, userId: string, rijen: SlKoppeling[], items: SlItem[]): Promise<Set<string>> {
  const er = new Set(items.map((i) => slSleutel(i.soort, i.id)));
  const mis = rijen.filter((r) => !er.has(slSleutel(r.soort, r.item_id)));
  const uit = new Set<string>();
  if (!mis.length) return uit;
  const nu = Date.now();
  const oud = new Date(nu - 60 * 86_400_000).toISOString();
  const ver = new Date(nu + 400 * 86_400_000).toISOString();
  const oudDag = oud.slice(0, 10);
  const verDag = ver.slice(0, 10);
  const afspraken = mis.filter((r) => r.soort === 'afspraak').map((r) => r.item_id).slice(0, 1000);
  const taken = mis.filter((r) => r.soort === 'taak').map((r) => r.item_id).slice(0, 1000);
  const [a, t] = await Promise.all([
    afspraken.length
      ? service.from('calendar_events').select('id, starts_at, ends_at, wie:event_attendees!inner(user_id)').eq('wie.user_id', userId).in('id', afspraken)
      : Promise.resolve({ data: [], error: null }),
    taken.length
      ? service.from('tasks').select('id, due_date, wie:task_assignees!inner(user_id)').eq('wie.user_id', userId).in('id', taken)
      : Promise.resolve({ data: [], error: null })
  ]);
  if (a.error) throw a.error;
  if (t.error) throw t.error;
  for (const r of (a.data ?? []) as { id: string; starts_at: string; ends_at: string }[]) {
    if (r.ends_at < oud || r.starts_at > ver) uit.add(slSleutel('afspraak', r.id));
  }
  for (const r of (t.data ?? []) as { id: string; due_date: string | null }[]) {
    if (r.due_date && (r.due_date < oudDag || r.due_date > verDag)) uit.add(slSleutel('taak', r.id));
  }
  return uit;
}

const tekst = (s: string, max: number) => s.slice(0, max);
const titel = (s: string) => s.trim().slice(0, 300) || 'Afspraak';

/** Een afspraak van de iPhone als databasevelden (herhaling alleen als hij past). */
function afspraakVelden(g: SlGelezen): Record<string, unknown> {
  const rij: Record<string, unknown> = {
    title: titel(g.titel),
    notes: tekst(g.notitie, 10000),
    location: tekst(g.locatie.trim(), 300),
    starts_at: g.start,
    ends_at: g.eind,
    all_day: g.heleDag
  };
  const duurMs = Date.parse(g.eind) - Date.parse(g.start);
  if (g.herhaling && duurMs <= minsteAfstandDagen(g.herhaling) * 86_400_000) {
    rij.herhaling = g.herhaling;
    rij.herhaal_tot = g.herhaalTot;
  }
  return rij;
}

// ---------------------------------------------------------------------------------
// Gelijktrekken
// ---------------------------------------------------------------------------------

async function inPartjes<T>(lijst: T[], fn: (x: T) => Promise<void>): Promise<void> {
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(PARALLEL, lijst.length) }, async () => {
      while (i < lijst.length) await fn(lijst[i++]);
    })
  );
}

interface Run {
  v: Verbinding;
  userId: string;
  url: string;
  /** Uit iCloud teruggehaald: de hash pas na afloop zetten (dan is het systeem bijgewerkt). */
  teruggehaald: { soort: SlSoort; itemId: string; bestand: string; uid: string; etag: string | null }[];
}

async function bewaarRij(run: Run, soort: SlSoort, itemId: string, bestand: string, uid: string, hash: string, etag: string | null) {
  const { error } = await run.v.service.from('apple_sl_items').upsert(
    { account_id: run.v.account.id, user_id: run.userId, soort, item_id: itemId, bestand, uid, hash, etag, bijgewerkt_op: new Date().toISOString() },
    { onConflict: 'account_id,soort,item_id' }
  );
  if (error) throw error;
}

async function verwijderRij(run: Run, rij: SlKoppeling) {
  await run.v.service.from('apple_sl_items').delete().eq('account_id', run.v.account.id).eq('soort', rij.soort).eq('item_id', rij.item_id);
}

async function zet(run: Run, item: SlItem, bestand: string, uid: string) {
  const r = await davVoor(run.v, bestandUrl(run.url, bestand), 'PUT', { body: slIcs(item, uid), type: 'text/calendar; charset=utf-8' });
  if (r.status < 200 || r.status >= 300) throw new AppleAgendaFout('icloud', MELDING.icloud, `put sl ${r.status}`);
  await bewaarRij(run, item.soort, item.id, bestand, uid, slHash(item, uid), r.etag);
}

async function haalBestand(run: Run, bestand: string): Promise<{ ics: string; etag: string | null } | null> {
  const r = await davVoor(run.v, bestandUrl(run.url, bestand), 'GET');
  if (r.status === 404 || r.status === 410) return null;
  if (r.status !== 200) throw new AppleAgendaFout('icloud', MELDING.icloud, `get sl ${r.status}`);
  return { ics: r.tekst, etag: r.etag };
}

/** Op de iPhone gewijzigd: de nieuwe velden in het systeem zetten. */
async function haal(run: Run, rij: SlKoppeling, item: SlItem, cloudEtag: string | null) {
  const b = await haalBestand(run, rij.bestand);
  const g = b ? leesSlIcs(b.ics) : null;
  // Onleesbaar of afgezegd (een afgeronde taak staat als "geannuleerd"): het systeem terugzetten.
  if (!b || !g) return zet(run, item, rij.bestand, rij.uid);
  const sb = run.v.service;
  if (item.soort === 'taak') {
    const t = taakUitGelezen(g);
    const { error } = await sb
      .from('tasks')
      .update({ title: titel(t.titel), notes: tekst(t.notitie, 10000), due_date: t.datum, due_time: t.tijd, duration_minutes: t.duur })
      .eq('id', item.id);
    if (error) throw error;
  } else {
    const velden = afspraakVelden(g);
    if (!('herhaling' in velden)) velden.herhaling = null;
    await schrijfAfspraak(velden, (rij) => sb.from('calendar_events').update(rij).eq('id', item.id).select('id').maybeSingle());
  }
  run.teruggehaald.push({ soort: item.soort, itemId: item.id, bestand: rij.bestand, uid: rij.uid, etag: b.etag ?? cloudEtag });
}

/** Op de iPhone weggegooid: de afspraak weg, of alleen jij eraf als er meer deelnemers zijn. */
async function wegUitSysteem(run: Run, rij: SlKoppeling) {
  const sb = run.v.service;
  const { data, error } = await sb.from('event_attendees').select('user_id').eq('event_id', rij.item_id);
  if (error) throw error;
  const anderen = (data ?? []).some((d) => d.user_id !== run.userId);
  const r = anderen
    ? await sb.from('event_attendees').delete().eq('event_id', rij.item_id).eq('user_id', run.userId)
    : await sb.from('calendar_events').delete().eq('id', rij.item_id);
  if (r.error) throw r.error;
  await verwijderRij(run, rij);
}

/** Op de iPhone nieuw gemaakt in "Studio Levant": een afspraak in het systeem, met jou erbij. */
async function nieuwUitIcloud(run: Run, bestand: string) {
  const b = await haalBestand(run, bestand);
  const g = b ? leesSlIcs(b.ics) : null;
  if (!b || !g) return;
  const sb = run.v.service;
  const data = await schrijfAfspraak({ ...afspraakVelden(g), created_by: run.userId }, (rij) =>
    sb.from('calendar_events').insert(rij).select('id').single()
  );
  const id = (data as { id: string } | null | undefined)?.id;
  if (!id) return;
  const deelnemer = await sb.from('event_attendees').insert({ event_id: id, user_id: run.userId });
  // De koppeling eerst claimen (uniek per bestand): liep er tegelijk nog een ronde, dan wint
  // die en ruimen we deze afspraak op, zodat hij er niet dubbel komt.
  const claim = deelnemer.error
    ? deelnemer
    : await sb.from('apple_sl_items').insert({
        account_id: run.v.account.id,
        user_id: run.userId,
        soort: 'afspraak',
        item_id: id,
        bestand,
        uid: g.uid.slice(0, 500),
        hash: '',
        etag: b.etag
      });
  if (claim.error) {
    await sb.from('calendar_events').delete().eq('id', id);
    if ((claim.error as { code?: string }).code !== '23505') throw claim.error;
    return;
  }
  run.teruggehaald.push({ soort: 'afspraak', itemId: id, bestand, uid: g.uid.slice(0, 500), etag: b.etag });
}

async function voerUit(run: Run, a: SlActie, icloud: Map<string, string | null>) {
  switch (a.actie) {
    case 'zet':
      return zet(run, a.item, a.bestand, a.uid);
    case 'haal':
      return haal(run, a.rij, a.item, icloud.get(a.rij.bestand) ?? null);
    case 'weg-systeem':
      return wegUitSysteem(run, a.rij);
    case 'weg-icloud': {
      const r = await davVoor(run.v, bestandUrl(run.url, a.bestand), 'DELETE');
      if (r.status >= 300 && r.status !== 404 && r.status !== 410) throw new AppleAgendaFout('icloud', MELDING.icloud, `delete sl ${r.status}`);
      if (a.rij) await verwijderRij(run, a.rij);
      return;
    }
    case 'weg-rij':
      return verwijderRij(run, a.rij);
    case 'etag': {
      await run.v.service
        .from('apple_sl_items')
        .update({ etag: a.etag })
        .eq('account_id', run.v.account.id)
        .eq('soort', a.rij.soort)
        .eq('item_id', a.rij.item_id);
      return;
    }
    case 'nieuw':
      return nieuwUitIcloud(run, a.bestand);
  }
}

/**
 * De agenda "Studio Levant" van één teamlid gelijktrekken met het systeem.
 * @param o.minAfstandMs  overslaan als de vorige ronde korter geleden is (terughalen bij gebruik)
 */
export async function syncSlAgenda(service: SupabaseClient, userId: string, o: { minAfstandMs?: number } = {}): Promise<'klaar' | 'overgeslagen' | 'uit'> {
  const r = await slAccount(service, userId);
  if (!r || !r.sl.sl_aan || r.account.fout === 'opnieuw_koppelen') return 'uit';
  const { account } = r;
  const nu = new Date();

  if (o.minAfstandMs) {
    // Claimen: alleen doorgaan als niemand anders net een ronde deed.
    const grens = new Date(nu.getTime() - o.minAfstandMs).toISOString();
    const { data, error } = await service
      .from('apple_agenda_accounts')
      .update({ sl_gesynct_op: nu.toISOString() })
      .eq('id', account.id)
      .or(`sl_gesynct_op.is.null,sl_gesynct_op.lt.${grens}`)
      .select('id');
    if (error) throw error;
    if (!(data ?? []).length) return 'overgeslagen';
  }

  const v: Verbinding = { account, service };
  try {
    let url = r.sl.sl_agenda_url ?? (await maakAgenda(v));
    let icloud = await inhoud(v, url);
    let rijen: SlKoppeling[];
    if (!icloud) {
      // Agenda in iCloud verwijderd (of nooit goed gemaakt): opnieuw maken en alles opnieuw neerzetten.
      // (Wil je hem niet meer: zet hem uit onder Agenda → Agenda's.)
      url = await maakAgenda(v);
      await service.from('apple_sl_items').delete().eq('account_id', account.id);
      icloud = (await inhoud(v, url)) ?? new Map();
      rijen = [];
    } else {
      rijen = await koppelingen(service, account.id);
    }
    if (url !== r.sl.sl_agenda_url) await service.from('apple_agenda_accounts').update({ sl_agenda_url: url }).eq('id', account.id);

    const items = await itemsVan(service, userId);
    const run: Run = { v, userId, url, teruggehaald: [] };
    const acties = planSync(rijen, icloud, items, await buitenVenster(service, userId, rijen, items));
    let eersteFout: unknown = null;
    await inPartjes(acties, async (a) => {
      try {
        await voerUit(run, a, icloud!);
      } catch (e) {
        if (e instanceof AppleAgendaFout && e.code === 'opnieuw_koppelen') throw e;
        eersteFout ??= e;
      }
    });

    // Wat van de iPhone kwam, staat nu in het systeem: de vingerafdruk van de nieuwe stand
    // bewaren zonder het bestand opnieuw neer te zetten (dan blijven bv. meldingen die je op
    // de iPhone instelde staan).
    if (run.teruggehaald.length) {
      const opnieuw = new Map((await itemsVan(service, userId)).map((i) => [slSleutel(i.soort, i.id), i]));
      for (const t of run.teruggehaald) {
        const item = opnieuw.get(slSleutel(t.soort, t.itemId));
        if (item) await bewaarRij(run, t.soort, t.itemId, t.bestand, t.uid, slHash(item, t.uid), t.etag);
      }
    }

    if (eersteFout) throw eersteFout;
    await service.from('apple_agenda_accounts').update({ sl_gesynct_op: new Date().toISOString(), sl_fout: null }).eq('id', account.id);
    return 'klaar';
  } catch (e) {
    const melding = e instanceof AppleAgendaFout ? e.message : 'Bijwerken van de agenda in iCloud lukte niet. Het systeem probeert het straks opnieuw.';
    if (!(e instanceof AppleAgendaFout) || e.code === 'icloud') logFout('[apple-agenda] Studio Levant bijwerken', e instanceof AppleAgendaFout ? `${e.code} ${e.detail}` : e);
    await service.from('apple_agenda_accounts').update({ sl_fout: melding.slice(0, 300) }).eq('id', account.id);
    return 'klaar';
  }
}

/** Iedereen met de agenda "Studio Levant" (na een wijziging: die kan meer mensen raken; en 's nachts). */
export async function syncSlVoorTeam(service: SupabaseClient): Promise<void> {
  const { data, error } = await service.from('apple_agenda_accounts').select('user_id').eq('sl_aan', true).is('fout', null);
  if (error) {
    if (!kolomOntbreekt(error)) logFout('[apple-agenda] Studio Levant: accounts', error);
    return;
  }
  const ids = [...new Set((data ?? []).map((d) => d.user_id as string))];
  if (!ids.length) return;
  // Alleen actieve teamleden (net als de agenda-link).
  const leden = await service.from('team_members').select('user_id').in('user_id', ids).eq('actief', true);
  if (leden.error) return logFout('[apple-agenda] Studio Levant: teamleden', leden.error);
  const users = (leden.data ?? []).map((d) => d.user_id as string);
  await Promise.all(users.map((u) => syncSlAgenda(service, u).catch((e) => logFout('[apple-agenda] Studio Levant bijwerken', e))));
}

/** Bij gebruik van de app: hooguit eens per minuut terughalen wat er op de iPhone veranderde. */
export async function slTerughalen(service: SupabaseClient, userId: string): Promise<void> {
  try {
    await syncSlAgenda(service, userId, { minAfstandMs: TERUGHALEN_MS });
  } catch (e) {
    logFout('[apple-agenda] Studio Levant terughalen', e);
  }
}
