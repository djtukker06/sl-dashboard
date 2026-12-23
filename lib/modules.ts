import type { IcoonNaam } from '@/lib/shell/iconen';

// Module-register van de Studio Levant-backoffice. De navigatierail (components/shell/
// Rail.tsx via lib/shell/rail.ts) en het dashboard lezen hun
// modules uitsluitend uit deze lijst, zodat alles één geheel blijft.
//
// Een nieuwe module toevoegen:
//   1. Voeg hieronder één entry toe aan MODULES (en zo nodig een icoon in lib/shell/iconen.ts).
//   2. Maak de pagina's in app/(app)/<module>/ — dan staan ze automatisch in de shell.
//   3. Eventueel API-routes in app/api/<module>/ (elke route controleert zelf de sessie).
//   4. Eventueel een migratie supabase/migrations/00NN_<module>.sql (idempotent, met RLS),
//      opgenomen in scripts/genereer-sql-editor.mjs, en het API-pad in de 401-lijst van proxy.ts.
// Voorbeelden van complete modules: agenda (tabellen + API + paneel), mail (externe koppeling)
// en boekhouding (facturen + bonnetjes: Storage-uploads + Claude + export; zie README).
// Zet `actief: false` om een module tijdelijk uit de navigatie te halen.

export type Module = {
  id: string;
  /** Volledige naam, bv. in paginatitels. */
  naam: string;
  /** Kort label onder het icoon in de rail (max. ±9 tekens). */
  kort: string;
  beschrijving: string;
  href: string;
  /** Extra paden die bij deze module horen (actieve staat in de rail); standaard alleen href. */
  paden?: string[];
  icoon: IcoonNaam;
  actief: boolean;
  /** Belangrijkste actie van de module, voor de snelle acties op het dashboard. */
  snelactie?: { label: string; href: string };
};

export const MODULES: Module[] = [
  {
    id: 'dashboard',
    naam: 'Dashboard',
    kort: 'Dashboard',
    beschrijving: 'Overzicht van vandaag',
    href: '/',
    icoon: 'dashboard',
    actief: true
  },
  {
    id: 'mail',
    naam: 'Mail',
    kort: 'Mail',
    beschrijving: 'Je eigen mailbox (te koppelen via Account & mail)',
    href: '/mail',
    icoon: 'mail',
    actief: true
  },
  {
    id: 'agenda',
    naam: 'Agenda & taken',
    kort: 'Agenda',
    beschrijving: 'Afspraken en taken in één agenda',
    href: '/agenda',
    icoon: 'agenda',
    actief: true
  },
  {
    // Strokenplanning: elk project een rij, periodes en mijlpalen over de weken, per project of
    // per persoon. Tabellen public.planning_* (migratie 0053), API /api/planning. Staat ook op de
    // project- en klantpagina en op het dashboard.
    id: 'planning',
    naam: 'Planning',
    kort: 'Planning',
    beschrijving: 'Strokenplanning van alle projecten: wie doet wat in welke week',
    href: '/planning',
    icoon: 'planning',
    actief: true
  },
  {
    // Kladblok van het team (Notion-achtig): ideeën uitschrijven met titel, koppen, lijstjes
    // en afvinkpunten, eventueel gekoppeld aan een klant/lead of project. Gedeeld met het
    // team, of privé. Tabel public.notities (migratie 0031), API /api/notities. Mappen, tags en
    // kleuren: migratie 0052.
    id: 'scratchpad',
    naam: 'Scratchpad',
    kort: 'Scratchpad',
    beschrijving: 'Notities in mappen, met tags en kleuren, gekoppeld aan een klant of project',
    href: '/scratchpad',
    icoon: 'scratchpad',
    actief: true,
    snelactie: { label: 'Nieuwe notitie', href: '/scratchpad?nieuw=1' }
  },
  {
    // Eén tab voor klanten en projecten (simpel CRM/PM): /klanten en /projecten, met
    // bovenin een schakelaar Klanten | Projecten. Een project hangt aan een klant, dus
    // één tab houdt de rail rustig (6 items).
    id: 'klanten',
    naam: 'Klanten & projecten',
    kort: 'Klanten',
    beschrijving: 'Klanten (op de radar, lead, actief, afgerond) met notities, en projecten met taken en voortgang',
    href: '/klanten',
    paden: ['/klanten', '/projecten'],
    icoon: 'klanten',
    actief: true
  },
  {
    // Gedeelde bestanden in de Google Drive van Studio Levant (één koppeling door de
    // eigenaar; teamleden hebben zelf geen Google-toegang nodig). Zie README "Google Drive".
    id: 'bestanden',
    naam: 'Bestanden',
    kort: 'Bestanden',
    beschrijving: 'Gedeelde bestanden in Google Drive: per klant en project, boekhouding en algemeen',
    href: '/bestanden',
    icoon: 'bestanden',
    actief: true
  },
  {
    // E-sign: documenten uit een sjabloon maken en digitaal laten ondertekenen via een
    // persoonlijke link (/ondertekenen/<token>, zonder account). Migratie 0048, API
    // /api/documenten (team) en /api/ondertekenen (ontvanger). Sjablonen: lib/ondertekenen/sjablonen.
    id: 'documenten',
    naam: 'Documenten ondertekenen',
    kort: 'E-sign',
    beschrijving: 'Overeenkomsten maken, versturen en digitaal laten ondertekenen',
    href: '/documenten',
    icoon: 'ondertekenen',
    actief: true,
    snelactie: { label: 'Nieuw document', href: '/documenten/nieuw' }
  },
  {
    // Wachtwoorden delen: inloggegevens (bv. een WordPress-login) veilig met een klant delen via
    // een openbare link (/veilig/<token>#<sleutel>) plus een losse code. In de browser
    // versleuteld, na één keer openen weg. Migratie 0051, API /api/delen (team) en
    // /api/veilig (klant). Zie lib/delen/sleutel.ts.
    id: 'delen',
    naam: 'Wachtwoorden delen',
    kort: 'Delen',
    beschrijving: 'Inloggegevens veilig en eenmalig delen met een klant',
    href: '/delen',
    icoon: 'delen',
    actief: true,
    snelactie: { label: 'Nieuwe deellink', href: '/delen/nieuw' }
  },
  {
    // Eén tab voor de administratie: facturen (/facturen/**, ongewijzigd), bonnetjes &
    // inkoopfacturen (/boekhouding/bonnetjes; /uitgaven stuurt daarheen door) en de boekhouding
    // zelf (bank, btw-aangifte, activa, rapporten en jaarrekening onder /boekhouding/**).
    id: 'boekhouding',
    naam: 'Boekhouding',
    kort: 'Boekhouding',
    beschrijving: 'Facturen en bonnetjes · bank, btw-aangifte, afschrijvingen en jaarrekening',
    href: '/boekhouding',
    paden: ['/boekhouding', '/facturen', '/uitgaven'],
    icoon: 'factuur',
    actief: true,
    // Op het dashboard is dit een knop die direct de bestandskiezer opent
    // (components/uitgaven/BonnetjeKnop.tsx); deze link is de terugval.
    snelactie: { label: 'Bonnetje uploaden', href: '/boekhouding/bonnetjes?toevoegen=1' }
  },
  {
    id: 'social',
    naam: 'Social media',
    kort: 'Social',
    beschrijving: 'Social media management',
    href: '/social',
    icoon: 'social',
    actief: true
  }
];

export function actieveModules(): Module[] {
  return MODULES.filter((m) => m.actief);
}

/** Welke module hoort bij dit pad (voor de actieve staat in de rail). */
export function moduleVoorPad(pad: string): string {
  if (pad === '/' || pad === '') return 'dashboard';
  const hoort = (basis: string) => basis !== '/' && (pad === basis || pad.startsWith(basis + '/'));
  const hit = actieveModules().find((m) => (m.paden ?? [m.href]).some(hoort) || hoort(m.href));
  return hit ? hit.id : '';
}
