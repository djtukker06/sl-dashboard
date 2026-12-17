import 'server-only';
import { randomInt, randomUUID } from 'node:crypto';
import { after } from 'next/server';
import { logAudit } from '@/lib/audit';
import { clientIp, hashKort } from '@/lib/auth/hash';
import { controleerLimieten, registreerPoging } from '@/lib/auth/inlogpogingen';
import { siteUrl } from '@/lib/auth/site';
import { logFout } from '@/lib/log';
import { systeemClient } from '@/lib/supabase/systeem';
import { beeldenVoorPdf, haalBeeld } from './beelden';
import { beeldenIn } from './doc';
import { TekenFout } from './fout';
import { BUCKET, dbFout, inhoudHash, leg, openPdf, TABEL, vereisSleutels, type DocRij, type ToegangRij } from './gegevens';
import { akkoordTekst, apparaatTekst, leesHandtekening, schoneRegel } from './kern';
import { codeHash, gelijk, leesSessie, maakSessie, sha256, SESSIE_MS, TOKEN, versleutelBytes, versleutelTekst } from './kluis-kern';
import type { Bewijs, Inhoud } from './model';
import { maakPdf, pdfNaam } from './pdf';
import { afzenderConfig, stuurCodeMail, stuurGetekend, stuurMelding, type MailDoc } from './post';
import { maskeerEmail } from './tekst';

// De ontvangerkant van E-sign (/ondertekenen/<token>, /api/ondertekenen/<token>/*). Geen
// account: het geheime token uit de link (256 bits) is de toegang, en standaard daarnaast een
// code naar het e-mailadres van de ontvanger. Dit is het ENIGE bestand met
// systeemClient('ondertekenen'); elke functie begint met zoek(token) en geeft zonder geldig
// token niets prijs.

const CODE_MINUTEN = 10;
const CODE_POGINGEN = 5;
const CODE_WACHT_MS = 45_000;
const CODES_PER_UUR = 6;
/** Foute codes in totaal, daarna op slot tot het team de link opnieuw stuurt. */
const CODE_FOUTEN_MAX = 20;
const TEKENPOGINGEN_PER_UUR = 20;
/** Zo lang kan de ontvanger zijn exemplaar nog zelf ophalen via de link. */
const OPHALEN_DAGEN = 30;

const db = () => systeemClient('ondertekenen');

interface Gevonden {
  doc: DocRij;
  toegang: ToegangRij;
}

async function zoek(token: string): Promise<Gevonden | null> {
  if (!TOKEN.test(token)) return null;
  const { data, error } = await db()
    .from(TABEL.TOEGANG)
    .select(`*, doc:${TABEL.DOC}(*)`)
    .eq('token_hash', sha256(token))
    .maybeSingle();
  if (error) throw dbFout(error);
  if (!data) return null;
  const { doc, ...toegang } = data as unknown as ToegangRij & { doc: DocRij | null };
  return doc && doc.status !== 'concept' ? { doc, toegang } : null;
}

async function vereis(token: string): Promise<Gevonden> {
  const g = await zoek(token);
  if (!g) throw new TekenFout(404, 'Deze link is niet geldig.', 'onbekend');
  return g;
}

const verlopen = (d: DocRij) => d.status === 'verzonden' && (!d.verloopt_op || Date.parse(d.verloopt_op) <= Date.now());
const ophaalbaar = (d: DocRij) => d.status === 'ondertekend' && Date.now() - Date.parse(d.ondertekend_op!) < OPHALEN_DAGEN * 86_400_000;

/** Het moment waarop de code klopte (ms); 0 = geen code nodig; null = eerst de code. */
function toegangSinds({ doc, toegang }: Gevonden, cookie: string | undefined): number | null {
  if (!doc.code_vereist) return 0;
  return leesSessie(vereisSleutels(), cookie, doc.id, toegang.token_hash, Date.now());
}

function vereisOpen(g: Gevonden): void {
  if (g.doc.status === 'ondertekend') throw new TekenFout(409, 'Dit document is al ondertekend.', 'ondertekend');
  if (g.doc.status !== 'verzonden') throw new TekenFout(410, 'Dit document is ingetrokken.', 'ingetrokken');
  if (verlopen(g.doc)) throw new TekenFout(410, 'De link is verlopen.', 'verlopen');
}

const mailDoc = (d: DocRij): MailDoc => ({ soort: d.inhoud!.titel, bedrijfsnaam: d.velden.bedrijfsnaam ?? '', naam: d.ontvanger_naam, email: d.ontvanger_email });

// ---------- cookie ----------
/** De naam hangt aan het token (niet aan het document-id, dat de ontvanger niet hoeft te weten). */
export const cookieNaam = (token: string): string => `sl_teken_${sha256(token).slice(0, 12)}`;
export const COOKIE_OPTIES = { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: SESSIE_MS / 1000 } as const;

// ---------- de pagina ----------
export type PaginaStand =
  | { soort: 'onbekend' | 'ingetrokken' | 'verlopen' }
  | { soort: 'code'; titel: string; email: string; ondertekend: boolean }
  | { soort: 'tekenen'; inhoud: Inhoud; sha256: string; naam: string; akkoord: string; verlooptOp: string }
  | { soort: 'klaar'; titel: string; ondertekendOp: string; ophaalbaar: boolean; email: string | null };

export async function paginaStand(token: string, cookie: string | undefined): Promise<PaginaStand> {
  const g = await zoek(token);
  if (!g) return { soort: 'onbekend' };
  const { doc } = g;
  if (doc.status === 'ingetrokken' || !doc.inhoud) return { soort: 'ingetrokken' };
  if (verlopen(doc)) return { soort: 'verlopen' };
  const getekend = doc.status === 'ondertekend';
  if (getekend && !ophaalbaar(doc)) return { soort: 'klaar', titel: doc.inhoud.titel, ondertekendOp: doc.ondertekend_op!, ophaalbaar: false, email: null };
  if (toegangSinds(g, cookie) === null) return { soort: 'code', titel: doc.inhoud.titel, email: maskeerEmail(doc.ontvanger_email), ondertekend: getekend };
  if (getekend) {
    return { soort: 'klaar', titel: doc.inhoud.titel, ondertekendOp: doc.ondertekend_op!, ophaalbaar: true, email: g.toegang.mailbox_id ? doc.ontvanger_email : null };
  }
  return { soort: 'tekenen', inhoud: doc.inhoud, sha256: doc.inhoud_sha256!, naam: doc.ontvanger_naam, akkoord: akkoordTekst(doc.inhoud.titel, doc.velden.bedrijfsnaam ?? ''), verlooptOp: doc.verloopt_op! };
}

// ---------- de code per e-mail ----------
export async function stuurCode(token: string): Promise<void> {
  const g = await vereis(token);
  const { doc, toegang } = g;
  if (doc.status !== 'ondertekend') vereisOpen(g);
  else if (!ophaalbaar(doc)) throw new TekenFout(410, 'Dit document is niet meer via deze link op te halen.', 'verlopen');
  if (!doc.code_vereist) return;
  if (toegang.code_fouten >= CODE_FOUTEN_MAX) throw geblokkeerd();
  const sleutels = vereisSleutels();

  const limiet = { sleutel: `d:${hashKort('teken', doc.id)}`, max: CODES_PER_UUR, vensterMs: 60 * 60_000 };
  if ((await controleerLimieten([limiet])).geblokkeerd) throw new TekenFout(429, 'Er zijn te veel codes aangevraagd. Probeer het over een uur opnieuw.', 'te_vaak');

  const nu = Date.now();
  if (toegang.code_verzonden_op && nu - Date.parse(toegang.code_verzonden_op) < CODE_WACHT_MS) {
    throw new TekenFout(429, 'Er is net een code verstuurd. Kijk in je mail, of probeer het over een minuut opnieuw.', 'net_verstuurd');
  }
  const sb = db();
  const cfg = await afzenderConfig(sb, toegang.mailbox_id);
  if (!cfg) throw new TekenFout(503, 'De code kan nu niet worden verstuurd. Neem contact op met Studio Levant.', 'geen_mail');

  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  // Vergelijk-en-zet: van twee verzoeken tegelijk verstuurt er maar één een code.
  let q = sb
    .from(TABEL.TOEGANG)
    .update({
      code_hash: codeHash(sleutels, doc.id, code),
      code_verloopt_op: new Date(nu + CODE_MINUTEN * 60_000).toISOString(),
      code_verzonden_op: new Date(nu).toISOString(),
      code_pogingen: 0
    })
    .eq('document_id', doc.id);
  q = toegang.code_verzonden_op ? q.eq('code_verzonden_op', toegang.code_verzonden_op) : q.is('code_verzonden_op', null);
  const { data, error } = await q.select('document_id');
  if (error) throw dbFout(error);
  if (!data?.length) return;

  await registreerPoging([limiet.sleutel], false);
  try {
    await stuurCodeMail(cfg, mailDoc(doc), code, CODE_MINUTEN);
  } catch (e) {
    logFout('[ondertekenen] code mailen', e);
    // De code is nooit aangekomen: meteen opnieuw laten proberen.
    await sb.from(TABEL.TOEGANG).update({ code_hash: null, code_verzonden_op: null }).eq('document_id', doc.id);
    await leg(sb, doc.id, 'mail_mislukt');
    throw new TekenFout(502, 'De code kon niet worden verstuurd. Probeer het zo opnieuw.', 'mail_mislukt');
  }
  await leg(sb, doc.id, 'code_verstuurd');
}

const geblokkeerd = () => new TekenFout(423, 'Er is te vaak een onjuiste code ingevuld. Vraag Studio Levant om de link opnieuw te sturen.', 'geblokkeerd');

/** Controleert de code en geeft de waarde van de sessiecookie. */
export async function controleerCode(token: string, invoer: unknown): Promise<string> {
  const { doc, toegang } = await vereis(token);
  const code = typeof invoer === 'string' ? invoer.replace(/\s/g, '') : '';
  if (!/^\d{6}$/.test(code)) throw new TekenFout(400, 'Vul de 6 cijfers uit de e-mail in.', 'code');
  const sleutels = vereisSleutels();
  if (toegang.code_fouten >= CODE_FOUTEN_MAX) throw geblokkeerd();
  if (!toegang.code_hash || !toegang.code_verloopt_op || Date.parse(toegang.code_verloopt_op) <= Date.now() || toegang.code_pogingen >= CODE_POGINGEN) {
    throw new TekenFout(410, 'Deze code is niet meer geldig. Vraag een nieuwe aan.', 'code_verlopen');
  }
  const sb = db();
  // Eerst de poging tellen (vergelijk-en-zet), dan pas vergelijken: zo levert parallel gokken
  // nooit extra pogingen op.
  const geteld = await sb
    .from(TABEL.TOEGANG)
    .update({ code_pogingen: toegang.code_pogingen + 1, code_fouten: toegang.code_fouten + 1 })
    .eq('document_id', doc.id)
    .eq('code_hash', toegang.code_hash)
    .eq('code_pogingen', toegang.code_pogingen)
    .eq('code_fouten', toegang.code_fouten)
    .select('document_id');
  if (geteld.error) throw dbFout(geteld.error);
  if (!geteld.data?.length) throw new TekenFout(409, 'Even geduld, probeer het opnieuw.', 'bezig');

  if (!gelijk(toegang.code_hash, codeHash(sleutels, doc.id, code))) {
    const dicht = toegang.code_fouten + 1 >= CODE_FOUTEN_MAX;
    await leg(sb, doc.id, dicht ? 'code_geblokkeerd' : 'code_fout');
    if (dicht) throw geblokkeerd();
    const over = CODE_POGINGEN - toegang.code_pogingen - 1;
    throw over > 0
      ? new TekenFout(400, `Deze code klopt niet. Je kunt het nog ${over} keer proberen.`, 'code_fout')
      : new TekenFout(410, 'Deze code klopt niet en is nu vervallen. Vraag een nieuwe aan.', 'code_verlopen');
  }

  // Een code werkt één keer.
  const gebruikt = await sb.from(TABEL.TOEGANG).update({ code_hash: null, code_fouten: 0 }).eq('document_id', doc.id).eq('code_hash', toegang.code_hash).select('document_id');
  if (gebruikt.error) throw dbFout(gebruikt.error);
  if (!gebruikt.data?.length) throw new TekenFout(410, 'Deze code is al gebruikt. Vraag een nieuwe aan.', 'code_verlopen');
  await leg(sb, doc.id, 'code_goed');
  return maakSessie(sleutels, doc.id, toegang.token_hash, Date.now());
}

function vereisToegang(g: Gevonden, cookie: string | undefined): number {
  const sinds = toegangSinds(g, cookie);
  if (sinds === null) throw new TekenFout(401, 'Je sessie is verlopen. Vraag een nieuwe code aan.', 'code_nodig');
  return sinds;
}

// ---------- bekeken en ondertekenen ----------
export async function markeerBekeken(token: string, cookie: string | undefined): Promise<void> {
  const g = await vereis(token);
  vereisToegang(g, cookie);
  if (g.doc.status !== 'verzonden' || g.doc.bekeken_op) return;
  const sb = db();
  const { data, error } = await sb.from(TABEL.DOC).update({ bekeken_op: new Date().toISOString() }).eq('id', g.doc.id).eq('status', 'verzonden').is('bekeken_op', null).select('id');
  if (error) throw dbFout(error);
  if (data?.length) await leg(sb, g.doc.id, 'bekeken');
}

export interface TekenInvoer {
  naam?: unknown;
  akkoord?: unknown;
  sha256?: unknown;
  handtekening?: unknown;
}

export async function onderteken(token: string, cookie: string | undefined, invoer: TekenInvoer, request: Request): Promise<void> {
  const g = await vereis(token);
  const codeOp = vereisToegang(g, cookie);
  vereisOpen(g);
  const { doc, toegang } = g;
  const sleutels = vereisSleutels();

  const naam = schoneRegel(invoer.naam, 120);
  if (naam.length < 2 || !/\p{L}/u.test(naam)) throw new TekenFout(400, 'Vul je volledige naam in.', 'naam');
  if (invoer.akkoord !== true) throw new TekenFout(400, 'Vink aan dat je akkoord gaat.', 'akkoord');
  const handtekening = leesHandtekening(invoer.handtekening, naam);
  if (!handtekening) throw new TekenFout(400, 'Zet je handtekening.', 'handtekening');
  // Wat de ontvanger zag, moet precies zijn wat er vastligt.
  if (invoer.sha256 !== doc.inhoud_sha256) throw new TekenFout(409, 'Het document is niet meer actueel. Ververs de pagina.', 'gewijzigd');
  if (inhoudHash(doc.inhoud!) !== doc.inhoud_sha256) {
    logFout('[ondertekenen] de tekst komt niet overeen met de vastgelegde sha256');
    throw new TekenFout(500, 'Dit document kan niet worden ondertekend. Neem contact op met Studio Levant.', 'integriteit');
  }

  const limiet = { sleutel: `h:${hashKort('teken', doc.id)}`, max: TEKENPOGINGEN_PER_UUR, vensterMs: 60 * 60_000 };
  if ((await controleerLimieten([limiet])).geblokkeerd) throw new TekenFout(429, 'Te veel pogingen. Probeer het over een uur opnieuw.', 'te_vaak');
  await registreerPoging([limiet.sleutel], false);

  const op = new Date().toISOString();
  const bewijs: Bewijs = {
    naam,
    bedrijfsnaam: doc.velden.bedrijfsnaam ?? '',
    email: doc.ontvanger_email,
    ip: clientIp(request.headers),
    apparaat: apparaatTekst(request.headers.get('user-agent')),
    codeBevestigdOp: codeOp ? new Date(codeOp).toISOString() : null,
    bekekenOp: doc.bekeken_op,
    verzondenOp: doc.verzonden_op,
    ondertekendOp: op,
    akkoord: akkoordTekst(doc.inhoud!.titel, doc.velden.bedrijfsnaam ?? '')
  };

  const sb = db();
  const pdf = await maakPdf({
    inhoud: doc.inhoud!,
    beelden: await beeldenVoorPdf(sb, beeldenIn(doc.inhoud!.doc)),
    getekend: { documentId: doc.id, inhoudSha256: doc.inhoud_sha256!, handtekening, bewijs }
  });
  const pad = `${doc.id}/${randomUUID()}.slpdf`;
  const opslag = await sb.storage.from(BUCKET).upload(pad, versleutelBytes(sleutels, pdf, doc.id, 'pdf'), { contentType: 'application/octet-stream', upsert: false });
  if (opslag.error) {
    logFout('[ondertekenen] pdf opslaan', opslag.error);
    throw new TekenFout(502, 'Je handtekening kon niet worden opgeslagen. Probeer het opnieuw.', 'opslag');
  }

  // Eén keer ondertekenen, en alleen zolang het document open staat (niet net ingetrokken).
  const { data, error } = await sb
    .from(TABEL.DOC)
    .update({
      status: 'ondertekend',
      ondertekend_op: op,
      handtekening_enc: versleutelTekst(sleutels, JSON.stringify(handtekening), doc.id, 'handtekening'),
      bewijs_enc: versleutelTekst(sleutels, JSON.stringify(bewijs), doc.id, 'bewijs'),
      sleutel_id: sleutels.id,
      pdf_pad: pad,
      pdf_sha256: sha256(pdf),
      pdf_bytes: pdf.length
    })
    .eq('id', doc.id)
    .eq('status', 'verzonden')
    .gt('verloopt_op', op)
    .select('id');
  if (error || !data?.length) {
    // Bij een databasefout is onzeker of de wijziging is doorgekomen: pas opruimen als zeker is
    // dat het document niet naar dit bestand verwijst.
    const nu = await sb.from(TABEL.DOC).select('pdf_pad').eq('id', doc.id).maybeSingle();
    const verwijst = (nu.data as { pdf_pad: string | null } | null)?.pdf_pad === pad;
    if (!verwijst) {
      if (!nu.error) await sb.storage.from(BUCKET).remove([pad]);
      if (error) throw dbFout(error);
      throw new TekenFout(409, 'Dit document is intussen ondertekend, ingetrokken of verlopen.', 'gewijzigd');
    }
  }

  await leg(sb, doc.id, 'ondertekend');
  // Pas na het antwoord: de ontvanger hoeft niet op de mailserver te wachten.
  after(async () => {
    await logAudit('document_ondertekend', { userId: null, doel: doc.titel, details: { id: doc.id } }, request.headers);
    const cfg = await afzenderConfig(sb, toegang.mailbox_id).catch(() => null);
    if (!cfg) return;
    const d = { ...mailDoc(doc), naam };
    const site = siteUrl(null);
    await Promise.all([
      stuurGetekend(cfg, d, op, { naam: pdfNaam(doc.inhoud!.titel, d.bedrijfsnaam), inhoud: pdf })
        .then(() => leg(sb, doc.id, 'kopie_gemaild'))
        .catch(async (e) => {
          logFout('[ondertekenen] kopie mailen', e);
          await leg(sb, doc.id, 'mail_mislukt');
        }),
      stuurMelding(cfg, d, op, site ? `${site}/documenten/${doc.id}` : null).catch((e) => logFout('[ondertekenen] melding mailen', e))
    ]);
  });
}

export async function pdfVoorOntvanger(token: string, cookie: string | undefined): Promise<{ pdf: Buffer; naam: string }> {
  const g = await vereis(token);
  vereisToegang(g, cookie);
  if (!ophaalbaar(g.doc)) throw new TekenFout(410, 'Dit document is niet (meer) via deze link op te halen. Vraag een kopie aan bij Studio Levant.', 'verlopen');
  const sb = db();
  const pdf = await openPdf(sb, g.doc);
  await leg(sb, g.doc.id, 'gedownload_ontvanger');
  return { pdf, naam: pdfNaam(g.doc.inhoud!.titel, g.doc.velden.bedrijfsnaam ?? '') };
}

/** Een afbeelding uit het document, alleen als die er echt in staat en de ontvanger erbij mag. */
export async function beeldVoorOntvanger(token: string, cookie: string | undefined, naam: string): Promise<Buffer> {
  const g = await vereis(token);
  vereisToegang(g, cookie);
  vereisOpen(g);
  if (!beeldenIn(g.doc.inhoud!.doc).includes(naam)) throw new TekenFout(404, 'Deze afbeelding bestaat niet.', 'niet_gevonden');
  return haalBeeld(db(), naam);
}
