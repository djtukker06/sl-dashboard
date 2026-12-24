import 'server-only';
import type { Teamlid } from '@/lib/auth/team';
import { deelUrl } from '@/lib/auth/site';
import { kolomOntbreekt } from '@/lib/db/ontbreekt';
import { logFout } from '@/lib/log';
import { MailFout } from '@/lib/mail/fout';
import { zichtbareMailboxen } from '@/lib/mail/mailboxen';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { beeldenVoorPdf } from './beelden';
import { beeldenIn, heeftOndertekening, leesDoc, openPlekken } from './doc';
import { TekenFout } from './fout';
import { leesIndeling, zonderLegeBeelden } from './indeling';
import { dbFout, inhoudHash, leg, openPdf, TABEL, vereisSleutels, type DocRij, type ToegangRij } from './gegevens';
import { leesVelden, schoneRegel } from './kern';
import { sleutelsOfNull } from './kluis';
import { nieuwToken, ontsleutelTekst, sha256, versleutelTekst, type Sleutels } from './kluis-kern';
import {
  weergavestatus,
  type Afzender,
  type Bewijs,
  type DocumentDetail,
  type DocumentRegel,
  type Gebeurtenis,
  type Handtekening,
  type Indeling,
  type Inhoud,
  type KlantKeuze,
  type Opzet,
  type Waarden
} from './model';
import { maakPdf, pdfNaam } from './pdf';
import { afzenderConfig, stuurUitnodiging } from './post';
import { eindeVanDag } from './tekst';
import { gebruikteVelden, invulvelden, VELDEN, veldWaarde } from './velden';

// De teamkant van E-sign. Elke functie krijgt het gecontroleerde teamlid mee (lid.bewijs); de
// tabellen zijn alleen via de service-role te lezen (migratie 0048). Documenten zijn van het
// hele team, zoals facturen en klanten.

const REGEL =
  'id, sjabloon, titel, status, client_id, ontvanger_naam, ontvanger_email, verzonden_op, verloopt_op, bekeken_op, ondertekend_op, aangemaakt_op, klant:clients(id, company_name)';

type RegelRij = Pick<
  DocRij,
  'id' | 'sjabloon' | 'titel' | 'status' | 'ontvanger_naam' | 'ontvanger_email' | 'verzonden_op' | 'verloopt_op' | 'bekeken_op' | 'ondertekend_op' | 'aangemaakt_op'
> & { klant: { id: string; company_name: string } | null };

const db = (lid: Teamlid) => createServiceRoleClient(lid.bewijs);
const wie = (lid: Teamlid) => ({ id: lid.userId, naam: lid.naam });

function naarRegel(r: RegelRij, nu: number): DocumentRegel {
  return {
    id: r.id,
    titel: r.titel,
    status: weergavestatus({ status: r.status, verlooptOp: r.verloopt_op, bekekenOp: r.bekeken_op }, nu),
    ontvangerNaam: r.ontvanger_naam,
    ontvangerEmail: r.ontvanger_email,
    klant: r.klant ? { id: r.klant.id, naam: r.klant.company_name } : null,
    aangemaaktOp: r.aangemaakt_op,
    verzondenOp: r.verzonden_op,
    verlooptOp: r.verloopt_op,
    ondertekendOp: r.ondertekend_op
  };
}

export async function documentenLijst(lid: Teamlid): Promise<DocumentRegel[]> {
  const sb = db(lid);
  const [{ data, error }, inDrive] = await Promise.all([
    sb.from(TABEL.DOC).select(REGEL).order('aangemaakt_op', { ascending: false }).limit(1000),
    // Vóór migratie 0054 bestaat deze tabel niet; dan staat er ook niets in Bestanden.
    sb.from(TABEL.BESTAND).select('document_id').not('drive_file_id', 'is', null).limit(10_000)
  ]);
  if (error) throw dbFout(error);
  // Gemaakt in Bestanden: daar te vinden. Hier pas als het ter ondertekening is verstuurd.
  const bestanden = new Set(((inDrive.data ?? []) as { document_id: string }[]).map((r) => r.document_id));
  const nu = Date.now();
  return ((data ?? []) as unknown as RegelRij[]).filter((r) => r.status !== 'concept' || !bestanden.has(r.id)).map((r) => naarRegel(r, nu));
}

async function haal(lid: Teamlid, id: string): Promise<DocRij> {
  const { data, error } = await db(lid).from(TABEL.DOC).select('*').eq('id', id).maybeSingle();
  if (error) throw dbFout(error);
  if (!data) throw new TekenFout(404, 'Dit document bestaat niet (meer).', 'niet_gevonden');
  return data as DocRij;
}

const SJABLOON_ID = /^[a-z0-9-]{1,60}$/;
const MAX_INHOUD = 280_000;

/** Titel, koptekst en tekst uit de browser: helemaal opnieuw opgebouwd uit wat is toegestaan. */
export function leesOpzet(ruw: { titel?: unknown; koptekst?: unknown; doc?: unknown }): Opzet {
  const titel = schoneRegel(ruw.titel, 120);
  if (!titel) throw new TekenFout(400, 'Geef het document een naam.');
  const doc = leesDoc(ruw.doc);
  if (!doc) throw new TekenFout(400, 'De tekst kon niet worden gelezen. Ververs de pagina en probeer het opnieuw.');
  const opzet = { titel, koptekst: schoneRegel(ruw.koptekst, 160), doc };
  if (Buffer.byteLength(JSON.stringify(opzet)) > MAX_INHOUD) throw new TekenFout(413, 'Dit document is te lang. Verdeel het over twee documenten.');
  return opzet;
}

function metWaarden(opzet: Opzet & { indeling?: Indeling }, velden: Waarden): Inhoud {
  const waarden: Waarden = {};
  for (const id of new Set([...gebruikteVelden(opzet.doc, opzet.koptekst), 'bedrijfsnaam'])) {
    const w = veldWaarde(id, velden);
    if (w) waarden[id] = w;
  }
  return { versie: 2, titel: opzet.titel, koptekst: opzet.koptekst, doc: opzet.doc, waarden, ...(opzet.indeling ? { indeling: opzet.indeling } : {}) };
}

/** Wat er nog moet gebeuren voor een concept verstuurd kan worden. */
function watMist(inhoud: Inhoud, velden: Waarden): string[] {
  const mist = Object.keys(leesVelden(invulvelden(inhoud.doc, inhoud.koptekst), velden, true).fouten).map((id) => VELDEN.find((v) => v.id === id)!.label);
  if (!heeftOndertekening(inhoud.doc)) mist.push('Een plek voor de handtekening (Invoegen, Ondertekening)');
  return mist;
}

function ontsleutelOndertekening(s: Sleutels | null, d: DocRij): DocumentDetail['ondertekening'] {
  if (!s || d.status !== 'ondertekend' || !d.handtekening_enc || !d.bewijs_enc || !d.pdf_sha256) return null;
  try {
    return {
      handtekening: JSON.parse(ontsleutelTekst(s, d.handtekening_enc, d.id, 'handtekening')) as Handtekening,
      bewijs: JSON.parse(ontsleutelTekst(s, d.bewijs_enc, d.id, 'bewijs')) as Bewijs,
      pdfSha256: d.pdf_sha256
    };
  } catch (e) {
    logFout('[ondertekenen] handtekening ontsleutelen', e);
    return null;
  }
}

export async function documentDetail(lid: Teamlid, id: string): Promise<DocumentDetail> {
  const sb = db(lid);
  const [doc, log, toegang] = await Promise.all([
    sb.from(TABEL.DOC).select('*, klant:clients(id, company_name)').eq('id', id).maybeSingle(),
    sb.from(TABEL.LOG).select('id, op, soort, door_naam').eq('document_id', id).order('op', { ascending: false }).limit(200),
    sb.from(TABEL.TOEGANG).select('mailbox_id').eq('document_id', id).maybeSingle()
  ]);
  if (doc.error) throw dbFout(doc.error);
  if (!doc.data) throw new TekenFout(404, 'Dit document bestaat niet (meer).', 'niet_gevonden');
  if (log.error) throw dbFout(log.error);
  const d = doc.data as unknown as DocRij & RegelRij;
  if (!d.inhoud?.doc) throw new TekenFout(500, 'De tekst van dit document is niet te lezen.');
  const concept = d.status === 'concept';
  // Bij een concept volgen de waarden nog uit de velden; daarna liggen ze vast.
  const inhoud = concept ? metWaarden(d.inhoud, d.velden) : d.inhoud;
  return {
    ...naarRegel(d, Date.now()),
    sjabloon: d.sjabloon,
    velden: d.velden,
    inhoud,
    updatedAt: d.updated_at,
    mist: concept ? watMist(inhoud, d.velden) : [],
    openPlekken: concept ? openPlekken(inhoud.doc) : 0,
    inhoudSha256: d.inhoud_sha256,
    codeVereist: d.code_vereist,
    bekekenOp: d.bekeken_op,
    ingetrokkenOp: d.ingetrokken_op,
    mailAfzender: Boolean((toegang.data as { mailbox_id: string | null } | null)?.mailbox_id),
    gebeurtenissen: ((log.data ?? []) as { id: string; op: string; soort: Gebeurtenis['soort']; door_naam: string | null }[]).map((g) => ({
      id: g.id,
      op: g.op,
      soort: g.soort,
      doorNaam: g.door_naam
    })),
    ondertekening: ontsleutelOndertekening(sleutelsOfNull(), d)
  };
}

// ---------- concept ----------
export interface ConceptInvoer {
  sjabloon?: unknown;
  titel?: unknown;
  koptekst?: unknown;
  doc?: unknown;
  velden?: unknown;
  /** De pagina's zoals de editor ze laat zien; de PDF neemt ze over. */
  indeling?: unknown;
  klantId?: string | null;
  /** De versie die de browser bewerkte; verschilt die, dan was een collega eerder. */
  updatedAt?: unknown;
}

function leesConcept(invoer: ConceptInvoer) {
  const opzet = leesOpzet(invoer);
  const { waarden, fouten } = leesVelden(VELDEN, invoer.velden, false);
  if (Object.keys(fouten).length) throw new TekenFout(400, 'Controleer de gemarkeerde velden.', 'velden', fouten);
  const indeling = leesIndeling(invoer.indeling, opzet.doc);
  return {
    velden: waarden,
    inhoud: { versie: 2, ...opzet, waarden: {}, ...(indeling ? { indeling } : {}) } satisfies Inhoud,
    titel: [opzet.titel, waarden.bedrijfsnaam].filter(Boolean).join(' · ').slice(0, 200),
    ontvanger_naam: waarden.contactpersoon ?? '',
    ontvanger_email: waarden.email ?? ''
  };
}

/** Alleen een klant koppelen die dit teamlid ook echt kan zien (RLS). */
async function geldigeKlant(lid: Teamlid, id: string | null | undefined): Promise<string | null> {
  if (!id) return null;
  const { data, error } = await lid.sb.from('clients').select('id').eq('id', id).maybeSingle();
  if (error) throw dbFout(error);
  return (data as { id: string } | null)?.id ?? null;
}

export interface Bewaard {
  id: string;
  updatedAt: string;
}

export async function maakConcept(lid: Teamlid, invoer: ConceptInvoer): Promise<Bewaard> {
  if (typeof invoer.sjabloon !== 'string' || !SJABLOON_ID.test(invoer.sjabloon)) throw new TekenFout(400, 'Onbekend sjabloon.');
  const rij = leesConcept(invoer);
  const sb = db(lid);
  const { data, error } = await sb
    .from(TABEL.DOC)
    .insert({ ...rij, sjabloon: invoer.sjabloon, client_id: await geldigeKlant(lid, invoer.klantId), aangemaakt_door: lid.userId })
    .select('id, updated_at')
    .single();
  if (error) throw dbFout(error);
  const { id, updated_at } = data as { id: string; updated_at: string };
  await leg(sb, id, 'aangemaakt', wie(lid));
  return { id, updatedAt: updated_at };
}

export async function wijzigConcept(lid: Teamlid, id: string, invoer: ConceptInvoer): Promise<Bewaard> {
  const d = await haal(lid, id);
  if (d.status !== 'concept') throw new TekenFout(409, 'Dit document is al verstuurd en ligt vast. Trek het in en maak een nieuwe versie om iets te wijzigen.');
  const { data, error } = await db(lid)
    .from(TABEL.DOC)
    .update({ ...leesConcept(invoer), client_id: await geldigeKlant(lid, invoer.klantId) })
    .eq('id', id)
    .eq('status', 'concept')
    .eq('updated_at', typeof invoer.updatedAt === 'string' ? invoer.updatedAt.slice(0, 40) : '1970-01-01')
    .select('id, updated_at');
  if (error) throw dbFout(error);
  if (!data?.length) throw new TekenFout(409, 'Dit document is intussen ergens anders gewijzigd. Ververs de pagina om die versie te zien.', 'gewijzigd');
  return { id, updatedAt: (data[0] as { updated_at: string }).updated_at };
}

export async function verwijderDocument(lid: Teamlid, id: string): Promise<string> {
  const d = await haal(lid, id);
  if (d.status !== 'concept' && d.status !== 'ingetrokken') {
    throw new TekenFout(409, d.status === 'ondertekend' ? 'Een ondertekend document blijft bewaard.' : 'Trek het document eerst in.');
  }
  const { error } = await db(lid).from(TABEL.DOC).delete().eq('id', id).in('status', ['concept', 'ingetrokken']);
  if (error) throw dbFout(error);
  return d.titel;
}

// ---------- versturen ----------
export interface VerstuurInvoer {
  /** De inbox voor de uitnodiging, de code en de bevestiging; null = geen mail. */
  mailboxId: string | null;
  /** false = alleen een link maken om zelf te delen. */
  mailen: boolean;
  bericht: string;
  dagen: number;
  code: boolean;
}

export interface VerstuurResultaat {
  url: string;
  /** Gevuld als de link klaar is maar de mail niet aankwam. */
  mailFout: string | null;
}

function ondertekenUrl(token: string): string {
  const site = deelUrl();
  if (!site) throw new TekenFout(503, 'Het adres van deze site is niet ingesteld (NEXT_PUBLIC_SITE_URL).');
  return `${site}/ondertekenen/${token}`;
}

/** De inboxen waaruit dit teamlid mag versturen (niet de oude opslag van vóór 0026). */
export async function afzenders(lid: Teamlid): Promise<Afzender[]> {
  const { lijst } = await zichtbareMailboxen(lid);
  return lijst.filter((m) => m.leesbaar && m.soort !== 'oud').map((m) => ({ id: m.id, label: m.label, email: m.email }));
}

async function controleerAfzender(lid: Teamlid, o: VerstuurInvoer): Promise<void> {
  if (!o.mailboxId) {
    if (o.mailen) throw new TekenFout(400, 'Kies vanuit welke inbox je verstuurt.');
    if (o.code) throw new TekenFout(400, 'Voor de code per e-mail is een inbox nodig.');
    return;
  }
  if (!(await afzenders(lid)).some((a) => a.id === o.mailboxId)) throw new TekenFout(400, 'Deze inbox kun je niet gebruiken.');
}

async function mailUitnodiging(lid: Teamlid, d: DocRij, url: string, verlooptOp: string, o: VerstuurInvoer, herinnering: boolean): Promise<string | null> {
  if (!o.mailen) return null;
  const sb = db(lid);
  try {
    const cfg = await afzenderConfig(sb, o.mailboxId);
    if (!cfg) throw new MailFout(503, 'niet_gekoppeld', 'De gekozen inbox is niet te gebruiken. Koppel hem opnieuw via Account & mail.');
    await stuurUitnodiging(
      cfg,
      { soort: d.inhoud!.titel, bedrijfsnaam: d.velden.bedrijfsnaam ?? '', naam: d.ontvanger_naam, email: d.ontvanger_email },
      { url, bericht: o.bericht, verlooptOp, code: d.code_vereist, herinnering }
    );
    return null;
  } catch (e) {
    if (!(e instanceof MailFout)) logFout('[ondertekenen] uitnodiging', e);
    await leg(sb, d.id, 'mail_mislukt', wie(lid));
    return e instanceof MailFout ? e.message : 'De e-mail kon niet worden verstuurd.';
  }
}

export async function verstuurDocument(lid: Teamlid, id: string, o: VerstuurInvoer): Promise<VerstuurResultaat> {
  const sleutels = vereisSleutels();
  const d = await haal(lid, id);
  if (d.status !== 'concept') throw new TekenFout(409, 'Dit document is al verstuurd.');
  if (!d.inhoud?.doc) throw new TekenFout(500, 'De tekst van dit document is niet te lezen.');
  const { waarden, fouten } = leesVelden(invulvelden(d.inhoud.doc, d.inhoud.koptekst), d.velden, true);
  if (Object.keys(fouten).length) throw new TekenFout(400, 'Vul eerst alle verplichte velden in.', 'velden', fouten);
  if (!heeftOndertekening(d.inhoud.doc)) throw new TekenFout(400, 'Dit document heeft nog geen plek voor de handtekening. Voeg die toe via Invoegen, Ondertekening.');
  await controleerAfzender(lid, o);

  const token = nieuwToken();
  const url = ondertekenUrl(token);
  // Lege screenshotvakken hoort de ontvanger nooit te zien; de pagina's blijven zoals ze waren.
  const schoon = zonderLegeBeelden(d.inhoud.doc, d.inhoud.indeling ?? null);
  const inhoud = metWaarden({ ...d.inhoud, doc: schoon.doc, indeling: schoon.indeling ?? undefined }, waarden);
  const verlooptOp = eindeVanDag(new Date(), o.dagen);
  const sb = db(lid);
  // Zijn alle afbeeldingen er, en samen niet te groot? Beter nu dan bij het ondertekenen.
  await beeldenVoorPdf(sb, beeldenIn(inhoud.doc));

  // Vastleggen: alleen als het nog het concept is dat we net lazen (updated_at), zodat een
  // wijziging van een collega op hetzelfde moment nooit ongezien verloren gaat.
  const vast = { status: 'verzonden', velden: waarden, inhoud, inhoud_sha256: inhoudHash(inhoud), code_vereist: o.code, verzonden_op: new Date().toISOString(), verloopt_op: verlooptOp };
  const { data, error } = await sb.from(TABEL.DOC).update(vast).eq('id', id).eq('status', 'concept').eq('updated_at', d.updated_at).select('*');
  if (error) throw dbFout(error);
  if (!data?.length) throw new TekenFout(409, 'Het document is net gewijzigd. Ververs de pagina en controleer het nog eens.');
  const nieuw = data[0] as DocRij;

  await bewaarToegang(sb, sleutels, id, token, o.mailboxId);
  await leg(sb, id, 'verzonden', wie(lid));
  return { url, mailFout: await mailUitnodiging(lid, nieuw, url, verlooptOp, o, false) };
}

async function bewaarToegang(sb: ReturnType<typeof db>, s: Sleutels, id: string, token: string, mailboxId: string | null) {
  const { error } = await sb
    .from(TABEL.TOEGANG)
    .insert({ document_id: id, token_hash: sha256(token), token_enc: versleutelTekst(s, token, id, 'token'), mailbox_id: mailboxId });
  if (error) throw dbFout(error);
}

/** De bestaande link; ontbreekt hij (versturen halverwege afgebroken), dan een nieuwe. */
async function tokenVan(sb: ReturnType<typeof db>, s: Sleutels, id: string): Promise<string> {
  const { data, error } = await sb.from(TABEL.TOEGANG).select('token_enc').eq('document_id', id).maybeSingle();
  if (error) throw dbFout(error);
  if (!data) {
    const token = nieuwToken();
    await bewaarToegang(sb, s, id, token, null);
    return token;
  }
  try {
    return ontsleutelTekst(s, (data as Pick<ToegangRij, 'token_enc'>).token_enc, id, 'token');
  } catch {
    throw new TekenFout(500, 'De link is niet te ontsleutelen. Is ONDERTEKEN_ENCRYPTION_KEY gewijzigd?');
  }
}

/** Opnieuw sturen: zelfde link, nieuwe geldigheid, en een blokkade door foute codes vervalt. */
export async function herinnerDocument(lid: Teamlid, id: string, o: VerstuurInvoer): Promise<VerstuurResultaat> {
  const sleutels = vereisSleutels();
  const d = await haal(lid, id);
  if (d.status !== 'verzonden') throw new TekenFout(409, 'Dit document wacht niet op een handtekening.');
  await controleerAfzender(lid, { ...o, code: d.code_vereist });
  const sb = db(lid);
  const url = ondertekenUrl(await tokenVan(sb, sleutels, id));
  const verlooptOp = eindeVanDag(new Date(), o.dagen);

  const t = await sb.from(TABEL.TOEGANG).update({ mailbox_id: o.mailboxId, code_hash: null, code_pogingen: 0, code_fouten: 0 }).eq('document_id', id);
  if (t.error) throw dbFout(t.error);
  const { data, error } = await sb.from(TABEL.DOC).update({ verloopt_op: verlooptOp }).eq('id', id).eq('status', 'verzonden').select('id');
  if (error) throw dbFout(error);
  if (!data?.length) throw new TekenFout(409, 'Het document is intussen ondertekend of ingetrokken.');
  await leg(sb, id, 'herinnerd', wie(lid));
  return { url, mailFout: await mailUitnodiging(lid, d, url, verlooptOp, o, true) };
}

export async function trekIn(lid: Teamlid, id: string): Promise<string> {
  const d = await haal(lid, id);
  const sb = db(lid);
  const { data, error } = await sb.from(TABEL.DOC).update({ status: 'ingetrokken', ingetrokken_op: new Date().toISOString() }).eq('id', id).eq('status', 'verzonden').select('id');
  if (error) throw dbFout(error);
  if (!data?.length) throw new TekenFout(409, d.status === 'ondertekend' ? 'Dit document is al ondertekend.' : 'Dit document is niet (meer) in te trekken.');
  await leg(sb, id, 'ingetrokken', wie(lid));
  return d.titel;
}

export async function ondertekenLink(lid: Teamlid, id: string): Promise<string> {
  const sleutels = vereisSleutels();
  const d = await haal(lid, id);
  if (d.status !== 'verzonden') throw new TekenFout(409, 'Dit document wacht niet op een handtekening.');
  const sb = db(lid);
  const url = ondertekenUrl(await tokenVan(sb, sleutels, id));
  await leg(sb, id, 'link_bekeken', wie(lid));
  return url;
}

/** Ondertekend: de bewaarde PDF. Anders: een PDF van hoe het document er nu uitziet. */
export async function documentPdf(lid: Teamlid, id: string): Promise<{ pdf: Buffer; naam: string; titel: string }> {
  const d = await haal(lid, id);
  const sb = db(lid);
  if (d.status === 'ondertekend') {
    const pdf = await openPdf(sb, d);
    await leg(sb, id, 'gedownload', wie(lid));
    return { pdf, naam: pdfNaam(d.inhoud?.titel ?? d.titel, d.velden.bedrijfsnaam ?? ''), titel: d.titel };
  }
  if (!d.inhoud?.doc) throw new TekenFout(500, 'De tekst van dit document is niet te lezen.');
  const concept = d.status === 'concept';
  const inhoud = concept ? metWaarden(d.inhoud, d.velden) : d.inhoud;
  const pdf = await maakPdf({ inhoud, getekend: null, concept, beelden: await beeldenVoorPdf(sb, beeldenIn(inhoud.doc)) });
  return { pdf, naam: pdfNaam(inhoud.titel, d.velden.bedrijfsnaam ?? '', false), titel: d.titel };
}

// ---------- hulp voor de schermen ----------
export async function klantKeuzes(lid: Teamlid): Promise<KlantKeuze[]> {
  type Rij = { id: string; company_name: string; contact_name: string | null; email: string | null; website?: string | null };
  for (const kolommen of ['id, company_name, contact_name, email, website', 'id, company_name, contact_name, email']) {
    const { data, error } = await lid.sb.from('clients').select(kolommen).order('company_name').limit(2000);
    if (!error) {
      return ((data ?? []) as unknown as Rij[]).map((k) => ({
        id: k.id,
        naam: k.company_name,
        contactpersoon: k.contact_name ?? '',
        email: k.email ?? '',
        website: (k.website ?? '').replace(/^https?:\/\//i, '').replace(/\/$/, '')
      }));
    }
    if (!kolomOntbreekt(error)) {
      logFout('[ondertekenen] klanten', error);
      return [];
    }
  }
  return [];
}

/** Klaar om te versturen? (Sleutel op de server.) */
export const sleutelAanwezig = (): boolean => sleutelsOfNull() !== null;
