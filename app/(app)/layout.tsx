import Script from 'next/script';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { vereisTeamlidPagina } from '@/lib/auth/team';
import { teamProfielen } from '@/lib/team/profielen';
import { moetKoppelen } from '@/lib/agenda/feed-status';
import { Rail } from '@/components/shell/Rail';
import { TeamProvider } from '@/components/team/TeamProvider';
import { Welkomstanimatie } from '@/components/shell/Welkomstanimatie';
import { ShellGedrag } from '@/components/shell/ShellGedrag';
import { ContextMenuProvider } from '@/components/shell/ContextMenu';
import { AfspraakMeldingen } from '@/components/agenda/AfspraakMeldingen';
import { BetaalCheck } from '@/components/facturen/BetaalCheck';
import { AkkoordMelding } from '@/components/facturen/AkkoordMelding';
import { DomeinMelding } from '@/components/domeinen/DomeinMelding';
import { PrivacyGedrag } from '@/components/shell/Privacymodus';
import { IntroScript } from '@/components/login/IntroScript';
import { WELKOM_SCRIPT } from '@/lib/shell/welkom';
import { PRIVACY_SCRIPT } from '@/lib/shell/privacy';
import { metVersie } from '@/lib/shell/versie';
import '../../public/shell/shell.css';
import './app.css';
import './agenda.css';
import './mail.css';
import './uitgaven.css';
import './boekhouding.css';
import './account.css';
import './taken.css';
import './klanten.css';
import './bestanden.css';
import './notities.css';
import './planning.css';
import './social.css';
import './documenten.css';
import './delen.css';

// Gedeelde shell voor alle ingelogde React-pagina's (dashboard, mail, agenda, boekhouding, social, account).
// Login, wachtwoordherstel en /geen-toegang staan buiten deze route-group en dus zonder rail.
//
// Toegang: sessie + actief teamlid (lib/auth/team.ts). Een layout rendert bij navigatie niet
// altijd opnieuw, dus elke pagina controleert daarnaast zelf (vereisTeamlidPagina).
export default async function AppLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const lid = await vereisTeamlidPagina();
  // Nieuw teamlid (bv. Bram bij zijn eerste login): eerst de welkomstflow. Alleen als
  // profiles.welkom_klaar_op bestaat en leeg is (migratie 0022); zie lib/auth/team.ts.
  if (!lid.welkomKlaar) redirect('/welkom');
  // Daarna verplicht: de agenda koppelen aan Apple/Google Agenda (migratie 0029).
  // (Opgehaald in dezelfde databaseronde als de toegangscontrole: geen extra wachttijd.)
  if (!lid.overgang && moetKoppelen(lid.agenda)) redirect('/agenda-koppelen');
  const leden = await teamProfielen(lid);
  // Nonce van de Content-Security-Policy (proxy.ts) voor het losse shell-script.
  const nonce = (await headers()).get('x-nonce') ?? undefined;

  return (
    // suppressHydrationWarning: het inline script zet hier vóór de hydratie de klasse sl-welkom-aan.
    <div className="sl-shell" data-gebruiker={lid.userId} suppressHydrationWarning>
      <IntroScript code={PRIVACY_SCRIPT + WELKOM_SCRIPT} nonce={nonce} />
      <Welkomstanimatie />
      <Rail
        account={{
          id: lid.userId,
          email: lid.email,
          naam: lid.profiel.naam,
          initialen: lid.profiel.initialen,
          kleur: lid.profiel.kleur,
          foto: leden.find((l) => l.id === lid.userId)?.foto ?? null,
          eigenaar: lid.rol === 'eigenaar'
        }}
      />
      <main className="sl-main">
        {lid.overgang && (
          <p className="sl-overgang" role="status">
            <strong>Teambeveiliging nog niet actief.</strong>
            <span>
              Voer in Supabase <code>supabase/UITVOEREN_0021_TEAM.sql</code> uit en zet daarna aanmelden uit (zie README).
            </span>
          </p>
        )}
        <TeamProvider mijnId={lid.userId} overgang={lid.overgang} boekhouding={lid.boekhouding} leden={leden}>
          {/* Rechtsklikmenu's (mail, agenda): één gedeeld menu, zie components/shell/ContextMenu. */}
          <ContextMenuProvider>{children}</ContextMenuProvider>
        </TeamProvider>
      </main>
      <ShellGedrag />
      <PrivacyGedrag />
      {/* Meldingen 10 en 1 minuut vóór een afspraak (aan te zetten onder Agenda → Agenda's). */}
      {!lid.overgang && <AfspraakMeldingen />}
      {/* Meldingen rechtsonder, onder elkaar: akkoord vooraf voor terugkerende facturen, en een
          week na versturen "Is factuur … betaald?" (alleen met het vinkje Boekhouding), en de
          domeincheck (0047): een gevolgd domein is vrijgekomen. */}
      {!lid.overgang && (
        <div className="sl-meldingen">
          <DomeinMelding />
          <AkkoordMelding />
          {lid.boekhouding && <BetaalCheck />}
        </div>
      )}
      <Script src={metVersie('/shell/shell.js')} strategy="afterInteractive" nonce={nonce} />
    </div>
  );
}
