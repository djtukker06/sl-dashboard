import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { bedrijf } from '@/lib/config';
import { logFout } from '@/lib/log';
import { envMailConfig, configUitRij, type MailConfig } from '@/lib/mail/config';
import { HANDTEKENING_BEELDEN } from '@/lib/mail/handtekening-beelden';
import { ontsleutelMailbox } from '@/lib/mail/kluis';
import { MAILBOXEN_KOLOMMEN, type MailboxenRij } from '@/lib/mail/mailboxen';
import { bouwBericht, verstuur, type UitgaandeBijlage } from '@/lib/mail/smtp';
import { ENV_MAILBOX_ID } from '@/lib/mail/zichtbaarheid';
import { momentDatum, momentTekst } from './tekst';
import { esc } from './weergave';

// De mails van E-sign. Ze gaan vanuit de inbox die het teamlid bij het versturen koos. Elke
// ingevulde waarde gaat door esc(); in de onderwerpregel staat nooit een code.

/** De verbinding van de gekozen inbox, of null (verwijderd, niet te ontsleutelen). */
export async function afzenderConfig(sb: SupabaseClient, mailboxId: string | null): Promise<MailConfig | null> {
  if (!mailboxId) return null;
  if (mailboxId === ENV_MAILBOX_ID) return envMailConfig();
  const { data, error } = await sb.from('mailboxen').select(MAILBOXEN_KOLOMMEN).eq('id', mailboxId).maybeSingle();
  if (error) logFout('[ondertekenen] inbox ophalen', error);
  const rij = data as MailboxenRij | null;
  if (!rij) return null;
  const wachtwoord = ontsleutelMailbox(rij.wachtwoord_enc, rij.eigenaar_id, rij.id);
  return wachtwoord === null ? null : configUitRij(rij, wachtwoord);
}

const LOGO_CID = 'sl-logo@studio-levant';
const LETTER = "font-family:Manrope,-apple-system,'Segoe UI',Helvetica,Arial,sans-serif";

interface Opbouw {
  voorvertoning: string;
  titel: string;
  alineas: string[];
  citaat?: string;
  code?: string;
  knop?: { tekst: string; url: string };
  klein?: string[];
}

function opmaak(o: Opbouw): { html: string; tekst: string } {
  const p = (t: string, stijl = '') => `<p style="${LETTER};margin:0 0 16px;font-size:16px;line-height:26px;color:#3a3836;${stijl}">${esc(t)}</p>`;
  const html =
    `<!doctype html><html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"></head>` +
    `<body style="margin:0;padding:0;background:#f3f0ec"><div style="display:none;max-height:0;overflow:hidden">${esc(o.voorvertoning)}</div>` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f0ec"><tr><td align="center" style="padding:32px 16px">` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:8px">` +
    `<tr><td style="padding:32px 36px 0"><img src="cid:${LOGO_CID}" width="175" height="24" alt="Studio Levant" style="display:block;border:0"></td></tr>` +
    `<tr><td style="padding:32px 36px 36px"><h1 style="${LETTER};margin:0 0 18px;font-size:24px;line-height:31px;font-weight:700;letter-spacing:-.4px;color:#1c1b1a">${esc(o.titel)}</h1>` +
    o.alineas.map((a) => p(a)).join('') +
    (o.citaat
      ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="padding:16px 20px;background:#f8f6f3;border-radius:6px;${LETTER};font-size:15px;line-height:24px;color:#3a3836">${esc(o.citaat).replace(/\n/g, '<br>')}</td></tr></table><div style="height:20px"></div>`
      : '') +
    (o.code
      ? `<div style="${LETTER};margin:6px 0 22px;padding:18px 0;background:#f8f6f3;border-radius:6px;text-align:center;font-size:34px;line-height:40px;font-weight:700;letter-spacing:8px;color:#1c1b1a">${esc(o.code)}</div>`
      : '') +
    (o.knop
      ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 24px"><tr><td style="background:#232323;border-radius:6px"><a href="${esc(o.knop.url)}" style="${LETTER};display:inline-block;padding:15px 26px;font-size:16px;line-height:20px;font-weight:700;color:#f1eeec;text-decoration:none">${esc(o.knop.tekst)}</a></td></tr></table>`
      : '') +
    (o.klein ?? []).map((k) => p(k, 'margin:0 0 10px;font-size:14px;line-height:22px;color:#6d6863')).join('') +
    (o.knop
      ? `<p style="${LETTER};margin:0;font-size:13px;line-height:21px;color:#6d6863;word-break:break-all">Werkt de knop niet? Open dan deze link: <a href="${esc(o.knop.url)}" style="color:#6d6863">${esc(o.knop.url)}</a></p>`
      : '') +
    `</td></tr></table><p style="${LETTER};margin:20px 0 0;font-size:12px;line-height:19px;color:#7c766f">Studio Levant V.O.F., ${esc(bedrijf.adresregel)}, ${esc(bedrijf.postcode)}, KvK ${bedrijf.kvkNummer}</p>` +
    `</td></tr></table></body></html>`;
  const tekst = [
    o.titel,
    ...o.alineas,
    o.citaat,
    o.code ? `Code: ${o.code}` : null,
    o.knop ? `${o.knop.tekst}:\n${o.knop.url}` : null,
    ...(o.klein ?? []),
    `Studio Levant V.O.F., ${bedrijf.adresregel}, ${bedrijf.postcode}`
  ]
    .filter(Boolean)
    .join('\n\n');
  return { html, tekst };
}

async function stuur(cfg: MailConfig, aan: { naam: string; adres: string }, onderwerp: string, o: Opbouw, bijlagen: UitgaandeBijlage[] = []) {
  const { html, tekst } = opmaak(o);
  const { raw, envelope } = await bouwBericht(
    { ...cfg, fromName: cfg.fromName || 'Studio Levant' },
    {
      aan: [aan],
      cc: [],
      bcc: [],
      onderwerp,
      tekst,
      html,
      inline: [{ naam: 'studio-levant.png', type: 'image/png', inhoud: Buffer.from(HANDTEKENING_BEELDEN['handtekening-logo.png'], 'base64'), cid: LOGO_CID }],
      bijlagen
    }
  );
  await verstuur(cfg, raw, envelope);
}

export interface MailDoc {
  soort: string;
  bedrijfsnaam: string;
  naam: string;
  email: string;
}

const naar = (d: MailDoc) => ({ naam: d.naam, adres: d.email });

export function stuurUitnodiging(cfg: MailConfig, d: MailDoc, o: { url: string; bericht: string; verlooptOp: string; code: boolean; herinnering: boolean }) {
  return stuur(cfg, naar(d), `${o.herinnering ? 'Herinnering: ter ondertekening' : 'Ter ondertekening'}: ${d.soort}`, {
    voorvertoning: 'Bekijk en onderteken het document online.',
    titel: o.herinnering ? 'Er staat nog een document voor je klaar' : 'Er staat een document voor je klaar',
    alineas: [`Beste ${d.naam},`, `Studio Levant vraagt je om het document “${d.soort}” voor ${d.bedrijfsnaam} te ondertekenen. Dat kan direct online, op je telefoon of computer.`],
    citaat: o.bericht || undefined,
    knop: { tekst: 'Document bekijken en ondertekenen', url: o.url },
    klein: [
      `De link is persoonlijk en geldig tot en met ${momentDatum(o.verlooptOp)}.`,
      ...(o.code ? ['Bij het openen sturen we een code naar dit e-mailadres, zodat alleen jij het document kunt zien.'] : [])
    ]
  });
}

export function stuurCodeMail(cfg: MailConfig, d: MailDoc, code: string, minuten: number) {
  return stuur(cfg, naar(d), 'Je code om het document te openen', {
    voorvertoning: `De code is ${minuten} minuten geldig.`,
    titel: 'Je verificatiecode',
    alineas: [`Vul deze code in om het document “${d.soort}” te openen.`],
    code,
    klein: [`De code is ${minuten} minuten geldig. Deel hem met niemand; ook Studio Levant vraagt er nooit om.`, 'Heb je dit niet aangevraagd? Dan hoef je niets te doen.']
  });
}

export function stuurGetekend(cfg: MailConfig, d: MailDoc, ondertekendOp: string, pdf: { naam: string; inhoud: Buffer }) {
  return stuur(
    cfg,
    naar(d),
    `Ondertekend: ${d.soort}`,
    {
      voorvertoning: 'Je ondertekende exemplaar zit als PDF bij deze mail.',
      titel: 'Je ondertekende exemplaar',
      alineas: [
        `Beste ${d.naam},`,
        `Bedankt voor het ondertekenen van het document “${d.soort}” voor ${d.bedrijfsnaam}, op ${momentTekst(ondertekendOp)}. Het ondertekende document zit als PDF bij deze mail. Bewaar hem goed.`
      ]
    },
    [{ naam: pdf.naam, type: 'application/pdf', inhoud: pdf.inhoud }]
  );
}

export function stuurMelding(cfg: MailConfig, d: MailDoc, ondertekendOp: string, url: string | null) {
  return stuur(cfg, { naam: cfg.fromName, adres: cfg.user }, `${d.bedrijfsnaam} heeft ondertekend`, {
    voorvertoning: `${d.naam} heeft het document “${d.soort}” ondertekend.`,
    titel: `${d.bedrijfsnaam} heeft ondertekend`,
    alineas: [`${d.naam} heeft het document “${d.soort}” ondertekend op ${momentTekst(ondertekendOp)}.`],
    knop: url ? { tekst: 'Openen in het dashboard', url } : undefined
  });
}
