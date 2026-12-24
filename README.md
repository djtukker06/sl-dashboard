# Studio Levant — backoffice

Eén backoffice voor Studio Levant: een dashboard voor elke dag, met mail, agenda & taken,
boekhouding (facturen, bonnetjes en inkoopfacturen) en social media in dezelfde omgeving. Na het inloggen (Supabase Auth) zie je links
altijd dezelfde navigatierail met het Studio Levant-beeldmerk; een klik op het logo brengt
je vanuit elke module terug naar het dashboard.

**Stack**: Next.js 16 (App Router) · Supabase (Postgres, Storage, Auth) · Vercel.

| Module | Route | Wat |
|---|---|---|
| Dashboard | `/` | Jouw eigen "Vandaag": begroeting, snelle acties, jouw dagplanning, taken en week, wat je uitdeelde, je eigen inbox; gedeeld: projecten, facturen, laatste bonnetjes en de Scratchpad |
| Mail | `/mail` | Al je inboxen onder elkaar (eigen en met het team gedeelde, elk met kleur, naam, teller en mappen), plus "Alle inboxen": lezen, beantwoorden vanaf de juiste inbox, doorsturen, nieuwe mail, mail → taak |
| Agenda | `/agenda` | Taken op naam (popup: voor wie, deadline, urgentie, klant, project, subtaken) en afspraken in één agenda (week/maand), alleen wat op jouw naam staat; tab Uitgezet voor wat je bij een ander hebt uitgezet |
| Planning | `/planning` | Strokenplanning: elk project een rij met stroken en mijlpalen over de weken, per project of per persoon, met deadlines, taken, dichte weken en dubbel geboekt; ook als blok op de project- en klantpagina en het dashboard |
| Klanten & projecten | `/klanten`, `/projecten` | Simpel CRM/PM: klanten (lead/actief/afgerond) met contact, notities, projecten, open taken, facturen en prijsopgaven; projecten als bord of lijst (voorbereiding/bezig/wachten op goedkeuring/afgerond) met klant, deadline, eigenaar(s), taken met voortgang en een notitieveld |
| Bestanden | `/bestanden` | De gedeelde Google Drive van Studio Levant: bladeren, slepen-uploaden (ook grote bestanden), mappen, hernoemen, prullenbak, zoeken, voorbeeld, en documenten maken en bewerken met de editor van E-sign (de PDF staat in de map); een blok "Bestanden" op elke klant- en projectpagina; facturen, prijsopgaven en bonnetjes gaan er automatisch heen (zie "Google Drive") |
| Boekhouding | `/boekhouding` | Kerncijfers en de keuze tussen **Facturen** (`/facturen`: facturen, prijsopgaven, klanten en PDF's, ongewijzigd) en **Bonnetjes & inkoopfacturen** (`/boekhouding/bonnetjes`), plus de boekhouding zelf: bank & boekingen, btw-aangifte per kwartaal, activa & afschrijvingen, rapporten & jaarrekening (zie `docs/BOEKHOUDING.md`) |
| Account & mail | `/account` | Je profiel (naam, initialen, kleur, profielfoto), inboxen koppelen en beheren (alleen ik / hele team), 2FA-apparaten, wachtwoord wijzigen |
| Beveiliging | `/beveiliging` | Alleen de eigenaar (met 2FA-sessie): wie heeft 2FA (en reset), audit-log, back-ups en keep-alive (zie "Tweestapsverificatie" en "Back-ups en keep-alive") |
| Social | `/social` | Social media management voor Instagram en Facebookpagina's: overzicht (lijst en kalender) van geplaatste, ingeplande en concept-posts, een editor om posts in te plannen op datum en tijd (stipt geplaatst via de Graph API van Meta), analytics en koppelingen (zie "Social media management") |

## Eerste keer inrichten (checklist)

1. **Eerst: Supabase-instellingen voor teamtoegang** (zie "Team & toegang"): aanmelden en
   anonieme sign-ins UIT, "Confirm email" AAN, Redirect URLs strak, uitnodigingsmail
   aanpassen. Kijk bij *Authentication → Users* of er alleen accounts staan die je kent.
   Doe dit **vóór** de SQL: zo kan niemand zich nog registreren terwijl het team wordt
   ingericht.
2. **SQL uitvoeren** in Supabase: `supabase/UITVOEREN_IN_SQL_EDITOR.sql` (zie hieronder).
   Tot dan tonen de agenda en uitgaven een nette melding "nog niet ingericht".
   Al eerder uitgevoerd (0014–0019)? Dan `supabase/UITVOEREN_0020_UITGAVEN.sql`.
   Al eerder uitgevoerd (0014–0020)? Dan `supabase/UITVOEREN_0021_TEAM.sql`.
   Al eerder uitgevoerd (0014–0021)? Dan alleen `supabase/UITVOEREN_0022.sql` en daarna
   `supabase/UITVOEREN_0023.sql`. Al eerder uitgevoerd (0014–0022)? Dan
   `supabase/UITVOEREN_0023.sql` (projectstatus voor het bord) en daarna
   `supabase/UITVOEREN_0024.sql` (Google Drive). Al eerder uitgevoerd (0014–0023)? Dan
   `supabase/UITVOEREN_0024.sql`, `0025` en `0026`. **Huidige situatie (0014–0025 uitgevoerd):
   alleen `supabase/UITVOEREN_0026.sql`**, volgens "Uitrol 0026" hieronder.
   Alleen de oudste bestaande gebruiker (Daniel) wordt automatisch lid (eigenaar); controleer
   onderaan het aantal leden en wie het zijn.
3. **Omgevingsvariabelen** zetten in `.env.local` en in Vercel (zie "Omgevingsvariabelen"),
   inclusief `MAIL_ENCRYPTION_KEY` (eigen mailboxen koppelen via `/account`), eventueel
   `MAIL_USER`/`MAIL_PASSWORD` (standaard-mailbox van de eigenaar) en `NEXT_PUBLIC_SITE_URL`.
4. Deployen op Vercel (zie "Deployen op Vercel").
5. **Google Drive koppelen** (module Bestanden): Google Cloud-project, env-vars en één keer
   koppelen als eigenaar (zie "Google Drive").
6. **Beveiliging en back-ups** (migratie 0026): volg "Uitrol 0026" en de checklist in
   [`docs/BEVEILIGING.md`](docs/BEVEILIGING.md) (2FA, geheimen in Vercel en GitHub, eerste back-up).
7. **Compagnon toevoegen** met `scripts/teamlid-toevoegen.mjs` (zie "Bram toevoegen in 3 stappen"),
   pas nadat 2FA live staat.
8. **Social** (Instagram en Facebookpagina's): `supabase/UITVOEREN_0041.sql` en daarna
   `supabase/UITVOEREN_0041_cron.sql` (met je eigen `CRON_SECRET` en domein), de Meta-app en
   `META_APP_ID`/`META_APP_SECRET` in Vercel, en koppelen via Social → Koppelingen (zie
   "Social media management").

## Lokaal draaien

1. Zorg dat Node.js (≥ 22.17) beschikbaar is (`export PATH="$HOME/.local/node/bin:$PATH"` als het niet gevonden wordt).
2. `npm install`
3. Kopieer `.env.local.example` naar `.env.local` en vul de waarden in (zie "Omgevingsvariabelen").
4. Draai de database-SQL (zie "Database inrichten").
5. Er is geen registratie in de app. Accounts komen er alleen "aan de achterkant" bij, met
   `scripts/teamlid-toevoegen.mjs` (zie "Team & toegang"). Na migratie 0021 komt alleen een
   **actief teamlid** binnen; de naam in de begroeting komt uit zijn profiel.
6. `npm run dev` en ga naar `http://localhost:3000`.

## Database inrichten: één SQL-bestand

Alles wat de nieuwe modules nodig hebben staat in **`supabase/UITVOEREN_IN_SQL_EDITOR.sql`**:
de migraties 0014–0026 achter elkaar, in één transactie. Wie 0014–0019 al heeft uitgevoerd,
draait **`supabase/UITVOEREN_0020_UITGAVEN.sql`** (uitgaven + team); wie 0014–0020 al heeft,
**`supabase/UITVOEREN_0021_TEAM.sql`**; wie 0014–0021 al heeft, **`supabase/UITVOEREN_0022.sql`**
en daarna **`supabase/UITVOEREN_0023.sql`**; wie 0014–0022 al heeft (de huidige situatie: 0023
is nog niet uitgevoerd), **`supabase/UITVOEREN_0023.sql`** en daarna
**`supabase/UITVOEREN_0024.sql`**; wie 0014–0023 al heeft, **`supabase/UITVOEREN_0024.sql`** en daarna **`supabase/UITVOEREN_0025.sql`**;
wie 0014–0024 al heeft, **`supabase/UITVOEREN_0025.sql`** (opvolgen van leads en klanten) en daarna
**`supabase/UITVOEREN_0026.sql`**; wie 0014–0025 al heeft (de huidige situatie), alleen
**`supabase/UITVOEREN_0026.sql`** (meerdere inboxen, 2FA in de database, audit-log, back-ups;
zie "Uitrol 0026"). Elk groot bestand eindigt met 0021 + 0022 (+ 0023,
alleen de projectstatus, 0024, alleen nieuwe Drive-tabellen met teamcheck, 0025, alleen kolommen, en
0026), zodat opnieuw uitvoeren nooit de oude open policies, de open
leesregels voor taken of een `is_teamlid()` zonder 2FA-controle terugzet. Voer na 0026 nooit
meer de **losse** migratie `0021_team_en_taken.sql` uit (die zet de 2FA-controle terug;
`UITVOEREN_0026.sql` opnieuw uitvoeren herstelt het). 0022 opnieuw uitvoeren na 0023 laat de nieuwe projectstatussen
staan. Onderaan elk
bestand staat een controletabel (elke regel `ok`) en wie er toegang heeft.

| Migratie | Inhoud |
|---|---|
| `0014_social.sql` | tabellen `social_projects`, `social_slides`, `social_versions`, `social_brand` (RLS) en functie `social_restore_latest` |
| `0015_social_storage.sql` | privé-bucket `social-assets` met policies |
| `0016_social_brand_seed.sql` | de huisstijl (`brand.css` en `huisstijl.md`) als startwaarde |
| `0017_social_storage_limieten.sql` | max. 50 MB en alleen beeld/ZIP/PDF in `social-assets` |
| `0018_agenda_taken.sql` | tabellen `tasks` en `calendar_events` (RLS, `updated_at`-trigger) |
| `0019_mail_opslag.sql` | privé-bucket `mail-tmp` voor grote mailbijlagen |
| `0020_uitgaven.sql` | tabellen `expenses` en `expense_files` (RLS, `updated_at`-trigger), privé-buckets `uitgaven` (25 MB, jpeg/png/webp/heic/pdf) en `uitgaven-export` (50 MB, ZIP) |
| `0021_team_en_taken.sql` | `team_members` (allowlist) + `profiles`, `is_teamlid()` in **alle** policies (ook facturen en Storage), `create_invoice`/`update_invoice` alleen nog voor de service-role, `projects`, `task_assignees`, `task_subtasks`, `event_attendees`, `user_mailboxes`; zaait het lidmaatschap van de oudste bestaande gebruiker (Daniel, eigenaar); andere bestaande accounts worden niet automatisch lid |
| `0022_team_crm.sql` | team van twee: `profiles.welkom_klaar_op` (welkomstflow), taken/afspraken alleen leesbaar voor betrokkenen (`taak_zichtbaar()`), klanten (`email`, `telefoon`, `status`, `client_notes`), projecten (status gepland/bezig/afgerond, `deadline`, `project_eigenaren`), tellers in één query (`taak_tellingen`, `project_taak_tellingen`) en indexen. Alleen toevoegend; de facturen werken ongewijzigd |
| `0024_drive.sql` | Google Drive (module Bestanden): `drive_koppeling` (één rij: Google-account, versleuteld refresh token, rootmap; RLS aan, **geen policies en geen rechten** voor `anon`/`authenticated`, alleen de server), `drive_mappen` (cache van map-id's; teamleden lezen, alleen de server schrijft), `drive_bestanden` (wie wat uploadde; teamleden), `drive_kopieen` (welke factuur/prijsopgave/bonnetje al in Drive staat; teamleden lezen, alleen de server schrijft). Alleen nieuwe tabellen |
| `0025_crm_opvolging.sql` | opvolgen: `clients.volgende_stap` (max. 200 tekens) en `clients.opvolgen_op` (datum), `client_notes.soort` (`notitie`/`status`, bestaande notities worden `notitie`) en index `clients_opvolgen_idx`. Alleen kolommen; RLS en facturen ongewijzigd. De app werkt ook vóór 0025 (opvolgen verborgen) |
| `0026_beveiliging_mailboxen_backups.sql` | **mailboxen** (meerdere inboxen per teamlid, naam/kleur/volgorde, `prive`/`team`; bestaande `user_mailboxes` één keer overgezet; RLS aan, geen policies, alleen de server), **2FA in RLS** (`is_teamlid()`: wie een geverifieerde factor heeft, ziet alleen data met een aal2-sessie; wie geen factor heeft valt niet buiten tenzij "streng"), `app_instellingen` (noodstop `tfa_rls`, `tfa_rls_streng`), `toegang_status()`, `is_eigenaar()`, **audit_log** (alleen de eigenaar leest; niemand wijzigt of wist, trigger; `audit_opruimen()` na 400 dagen), `inlog_pogingen` (alleen hashes, alleen de server), **backup_runs**, `backup_bestanden`, **heartbeat** (alleen de eigenaar leest) en `backup_tabellen()`. Alleen toevoegend; facturen ongewijzigd. De app werkt ook vóór 0026 |
| `0035_google_agenda_en_website.sql` | Google Agenda per teamlid: `google_agenda_accounts` (Google-account + versleuteld refresh token) en `google_agendas` (naam, kleur, tonen, in de agenda-link); RLS aan, **geen policies en geen rechten** voor `anon`/`authenticated`, alleen de server. Plus `clients.website` (max. 300 tekens). Uitvoeren: `supabase/UITVOEREN_0035.sql`. De app werkt ook vóór 0035 (koppelen en website verborgen/met melding) |
| `0036_terugkerende_facturen.sql` | Terugkerende facturen: `terugkerende_facturen` (sjabloon met klant, regels, btw, ritme, volgende datum en e-mailinstellingen; RLS aan, **geen policies**, alleen de server) en op `invoices` de kolommen `terugkerend_id`, `terugkerend_periode` (uniek per sjabloon) en `verzonden_op`/`verzonden_aan`. Plus `clients.beschrijving` (max. 5000 tekens) en bewerkbare tijdlijnnotities (`client_notes.bewerkt_op`, update-policy voor zelf geschreven notities). Uitvoeren: `supabase/UITVOEREN_0036.sql`. De app werkt ook vóór 0036 (met een melding) |
| `0041_social_planning.sql` | Social media management: `social_accounts` (gekoppelde Instagram-accounts en Facebookpagina's, versleuteld page token), `social_posts`, `social_post_kanalen` (per post per kanaal: status, herkansingen, permalink), `social_media`, `social_inzichten` en `social_account_inzichten` (cijfers); alle zes RLS aan, **geen policies en geen rechten** voor `anon`/`authenticated`, alleen de server. Plus de privé-bucket `social-media` (50 MB, jpeg/png/webp/mp4/mov, geen policies). De oude tabellen van 0014–0017 blijven staan. Uitvoeren: `supabase/UITVOEREN_0041.sql`, daarna `supabase/UITVOEREN_0041_cron.sql` (zie "Social media management"). De app werkt ook vóór 0041 (met een melding) |
| `0037_betaalcheck.sql` | Betaalcheck: `invoices.betaalcheck_na` (datum; leeg = een week na versturen, "Nee" in de pop-up zet hem op vandaag + 7). Alleen de server schrijft hem. Uitvoeren: `supabase/UITVOEREN_0037.sql`. De app werkt ook vóór 0037 ("Nee" wordt dan alleen op het apparaat onthouden) |
| `0048_ondertekenen.sql` | E-sign: `onderteken_documenten`, `onderteken_toegang` (link en code, gehasht/versleuteld) en `onderteken_gebeurtenissen` (logboek, alleen toevoegen), plus de privé-bucket `ondertekend`. RLS aan, **geen policies en geen rechten** voor `anon`/`authenticated`. Triggers leggen een verstuurde tekst en een ondertekend document vast, ook voor de service-role. Uitvoeren: `supabase/UITVOEREN_0048.sql` |
| `0049_document_editor.sql` | Documenten en sjablonen bewerken: `onderteken_sjablonen` (aangepaste en eigen sjablonen; de originelen staan in de code) en de privé-bucket `documentbeelden` (screenshots, bestandsnaam = SHA-256). RLS aan, alleen de server. Na 0048. Uitvoeren: `supabase/UITVOEREN_0049.sql` |
| `0051_wachtwoorden_delen.sql` | Wachtwoorden delen: `deel_links` (naam, status, geldigheid, foute pogingen, alleen de hash van het token) en `deel_geheimen` (de in de browser versleutelde inhoud). RLS aan, **geen policies en geen rechten** voor `anon`/`authenticated`. `deel_openen()` opent in één transactie maximaal één keer; triggers wissen de inhoud bij elke statuswissel, ook voor de service-role. Niet in de back-up. Uitvoeren: `supabase/UITVOEREN_0051.sql` |
| `0052_scratchpad_mappen.sql` | Scratchpad: `notitie_mappen` (mappen in mappen, icoon, kleur, volgorde, optioneel aan een klant of project), `notitie_tags` en `notitie_tag_links`, en op `notities` de kolommen `map_id`, `kleur` en `links`. Alleen toevoegend: bestaande notities blijven precies zoals ze zijn. RLS: mappen en tags voor het hele team, tags op een privé-notitie alleen voor de maker. Een map verwijderen verwijdert nooit notities (trigger schuift ze door). Uitvoeren: `supabase/UITVOEREN_0052.sql`. De app werkt ook vóór 0052 (dan zonder mappen, tags en kleuren) |
| `0053_planning.sql` | Strokenplanning: `planning_rijen` (hooguit één per project), `planning_stroken` en `planning_dicht`, met `planning_wijzigen()` (opslaan, rechten van de gebruiker) en `planning_importeren()` (eenmalig, alleen SQL Editor). Alleen toevoegend; RLS: het hele team. Uitvoeren: `supabase/UITVOEREN_0053.sql`. De app werkt ook vóór 0053 (dan zonder planning) |
| `0054_documenten_in_bestanden.sql` | Documenten maken in Bestanden: `document_bestanden` (in welke map van Drive de PDF van een document staat, en welke versie). Eén nieuwe tabel, RLS aan, **geen policies**, alleen de server. Na 0024 en 0048. Uitvoeren: `supabase/UITVOEREN_0054.sql`. De app werkt ook vóór 0054 (dan met een melding bij Nieuw document in Bestanden) |
| `0023_projectstatus.sql` | projectenbord: status `voorbereiding`/`bezig`/`wachten`/`afgerond` (`gepland` → `voorbereiding`, standaard `voorbereiding`), kolom `status_sinds` met trigger (zet "nu" bij elke statuswijziging; bestaande projecten krijgen hun laatste wijziging), indexen op status + status_sinds en deadline. RLS ongewijzigd |

**Uitvoeren:** Supabase-dashboard → je project → **SQL Editor** → *New query* → plak het hele
bestand → **Run**. Onderaan verschijnt een controletabel; elke regel moet `ok` tonen.
Daaronder staan het aantal actieve teamleden en wie er toegang heeft
(`teamlid: Naam <adres> (rol)`): controleer dat lijstje. Bestaande accounts die niet
automatisch lid zijn geworden, staan als *NOTICE* in de uitvoer.

De controletabel van 0021 test onder meer:

- alle nieuwe tabellen en `is_teamlid()`/`taak_aanmaken()` bestaan en RLS staat op **elke**
  tabel in `public` aan;
- er is minstens één actief teamlid en één eigenaar, en elke taak heeft een toegewezene;
- **geen enkele policy** (tabellen én Storage) gebruikt nog `auth.uid() is not null`, en
  elke policy vraagt om teamlidmaatschap (`is_teamlid`, `taak_betrokken` of `afspraak_betrokken`);
- de Storage-policies voor `invoices` en `social-assets` vragen om teamlidmaatschap en
  **geen enkele bucket is openbaar**;
- `create_invoice`, `update_invoice` en `social_restore_latest` zijn niet uit te voeren door
  `anon`/`authenticated`, `anon` leest geen facturen en `user_mailboxes` heeft geen policies.

Toont een regel `ONTBREEKT`? Dan is er iets mis (bijvoorbeeld een later met de hand
toegevoegde policy of een bucket die op "public" is gezet). Alles draait in één transactie,
dus er is dan niets half doorgevoerd aan de migratie zelf; zoek de oorzaak en voer opnieuw uit.

- Het bestand is **veilig om nogmaals uit te voeren** (`if not exists`, `drop policy if exists`,
  `on conflict do nothing`): bestaande posts, taken en een aangepaste huisstijl blijven staan.
  `node scripts/test-rls.mjs` draait alle migraties op een lokale Postgres in het geheugen
  (PGlite, met nagebootste `auth`/`storage`-schema's en de Supabase-rollen), voert de drie
  SQL-bestanden meermaals uit en test daarna per tabel en per bucket wie wat mag (zie
  "Controleren"). Het echte Supabase-project blijft daarbij onaangeroerd.
- Van de facturen-tabellen (0001–0013) veranderen alleen de toegangsregels (0021): lezen
  alleen voor teamleden, en "aangemaakt door" wordt leeg als een oud-teamlid wordt verwijderd.
- Het bestand wordt gegenereerd uit `supabase/migrations/` met
  `node scripts/genereer-sql-editor.mjs` (controle: `--controleer`). Pas het niet met de hand
  aan; pas de migratie aan en genereer opnieuw.
- Met de Supabase CLI kan het ook: `supabase link --project-ref <ref>` en `supabase db push`
  (draait de losse migraties).

## Omgevingsvariabelen

Lokaal in `.env.local` (voorbeeld zonder waarden: `.env.local.example`), online in Vercel
onder **Project Settings → Environment Variables** (Production én Preview):

| Variabele | Verplicht | Waarvoor |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | ja | URL van het Supabase-project |
| `NEXT_PUBLIC_SITE_URL` | aanbevolen | Publieke adres van de backoffice (bv. `https://backoffice.studio-levant.nl`). Basis voor links in herstel- en uitnodigingsmails; zonder deze waarde alleen de Vercel-productie-URL of localhost |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | ja | Publieke anon-key (login in de browser) |
| `SUPABASE_SERVICE_ROLE_KEY` | ja | Geheime service-role key, alleen op de server |
| `ANTHROPIC_API_KEY` | voor uitgaven | Anthropic-key voor het uitlezen van bonnetjes (zonder key: uitgaven handmatig invullen) |
| `MAIL_ENCRYPTION_KEY` | voor eigen mailboxen | 32 bytes, base64 (`openssl rand -base64 32`). Versleutelt de mailbox-wachtwoorden die teamleden via `/account` koppelen (AES-256-GCM). Geheim; niet wijzigen zonder dat iedereen opnieuw koppelt (zie "Mail per gebruiker") |
| `MAIL_USER`, `MAIL_PASSWORD` | nee | Standaard-mailbox van Daniel (zie "Mail koppelen"). Voor precies één account: hetzelfde adres als `MAIL_USER`, anders `MAIL_ENV_USER_ID`, anders de oudste eigenaar; alleen zolang die geen eigen mailbox heeft gekoppeld |
| `MAIL_ENV_USER_ID` | nee | User-id (uuid) van het account dat de standaard-mailbox krijgt, als dat niet het account met het adres uit `MAIL_USER` is. Leeg = de oudste actieve eigenaar |
| `MAIL_IMAP_HOST`, `MAIL_IMAP_PORT`, `MAIL_SMTP_HOST`, `MAIL_SMTP_PORT` | nee | Standaard `mail.privateemail.com`, 993 en 465 |
| `MAIL_FROM_NAME`, `MAIL_HANDTEKENING` | nee | Afzendernaam (standaard "Studio Levant"; telt niet voor `@studio-levant.nl`, daar volgt de naam uit het adres: "Info - Studio Levant", "Bram - Studio Levant") en handtekening (`\n` = nieuwe regel) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | voor Bestanden en Google Agenda | OAuth-client (type "Web application") uit Google Cloud Console, voor de koppeling met de Google Drive van Studio Levant (zie "Google Drive") en met de Google-agenda's van elk teamlid (zie "Google Agenda"). Het secret is geheim |
| `DRIVE_ENCRYPTION_KEY` | nee | Eigen sleutel (32 bytes, base64) voor het Drive-refresh token. Leeg = `MAIL_ENCRYPTION_KEY` wordt gebruikt. Wijzigen = Drive opnieuw koppelen |
| `META_APP_ID`, `META_APP_SECRET` | voor Social (plaatsen) | De Meta-app voor Instagram en Facebookpagina's (zie "Social media management"). Het secret is geheim |
| `META_CONFIG_ID` | aanbevolen voor Social | Id van de configuratie van Facebook Login for Business. Leeg = de klassieke permissielijst |
| `META_GRAPH_VERSION` | nee | Andere Graph API-versie (bv. `v26.0`). Leeg = `v27.0` |
| `SOCIAL_ENCRYPTION_KEY` | nee | Eigen sleutel (32 bytes, base64) voor de page tokens. Leeg = `MAIL_ENCRYPTION_KEY`. Wijzigen = alle accounts opnieuw koppelen |
| `BACKUP_ENCRYPTION_KEY` | voor back-ups | 32 bytes, base64 (`openssl rand -base64 32`). Versleutelt elke back-up (AES-256-GCM). Zonder sleutel geen back-up (de run wordt "mislukt"). **Ook in je wachtwoordmanager bewaren**: zonder deze sleutel zijn de back-ups onbruikbaar. Alleen Production |
| `ONDERTEKEN_ENCRYPTION_KEY` | voor E-sign | 32 bytes, base64 (`openssl rand -base64 32`). Versleutelt handtekeningen, bewijs, links en ondertekende PDF's (AES-256-GCM). Zonder sleutel kun je niets versturen of ondertekenen. **Ook in je wachtwoordmanager bewaren en nooit wijzigen**: zonder deze sleutel zijn ondertekende documenten niet meer te openen |
| `CRON_SECRET` | voor keep-alive en back-ups | Geheim (min. 16 tekens, `openssl rand -base64 32`). Vercel Cron stuurt het zelf mee naar `/api/cron/*`; zonder waarde geven die routes 503. Zelfde waarde als het GitHub-secret `SL_CRON_SECRET` |
| `MFA_AFDWINGEN` | nee | Leeg = 2FA verplicht (standaard). Alleen `uit` zet het verplicht **instellen** tijdelijk uit (noodgeval); wie al een apparaat heeft, vult nog steeds zijn code in |
| `SESSIE_GEHEIM` | nee | Eigen sleutel voor de sessiecookie (3 dagen inactief / 14 dagen max). Leeg = afgeleid van `SUPABASE_SERVICE_ROLE_KEY` |
| `AUDIT_PEPPER` | nee | Peper voor de hashes van IP- en e-mailadressen (audit-log, pogingenlimiet). Leeg = afgeleid van `SUPABASE_SERVICE_ROLE_KEY` |
| `TEAM_VEREIST` | nee | Leeg = ontbreekt `team_members`, dan een storing (fail closed). Alleen `0` zet de overgangsmodus van vóór 0021 terug |

**GitHub-secrets** (repository → Settings → Secrets and variables → Actions), voor de reserve-
keep-alive `.github/workflows/keepalive.yml`: `SL_CRON_URL` (`https://sl-dashboard-delta.vercel.app`,
zonder `/` aan het eind) en `SL_CRON_SECRET` (gelijk aan `CRON_SECRET`).

Na het wijzigen van een variabele in Vercel: opnieuw deployen (Deployments → … → Redeploy),
anders gebruikt de site nog de oude waarden.

## Team & toegang

De backoffice is van en voor het team. **Alleen actieve teamleden** zien iets: facturen,
klanten, bonnetjes, social, agenda — alles. Er is geen registratie in de app; accounts
komen er alleen bij via een script met de service-role key ("aan de achterkant").

**Profielfoto (migratie 0039).** Bij Account kies je een foto; de browser snijdt hem bij tot
een vierkant van max. 512×512 (WebP, anders JPG). Hij staat in de privé-bucket
`profielfotos` (geen policies: alleen de server, na de teamcheck) en het pad in
`profiles.foto_pad`; overal waar initialen stonden (rail, taken, "aangemaakt door",
gebruikers) staat dan de foto, via `/api/team/foto/<id>?v=…` (`components/team/Avatar.tsx`).
Vóór 0039 blijven het de initialen en zegt uploaden dat de migratie nog moet.

**Hoe het werkt**

- `team_members` (migratie 0021) is de allowlist; `is_teamlid()` staat in **elke** policy
  (tabellen en Storage). Een account dat niet (meer) actief lid is, ziet via de database
  niets, ook niet met de anon key en een geldige sessie. De anonieme rol (alleen de anon
  key) heeft in `public` helemaal geen rechten meer.
- In de app gaat alles langs één helper, `lib/auth/team.ts`: `vereisTeamlidPagina()` voor
  pagina's, `teamlidRoute()`/`controleerRoute()` voor API's (401 zonder sessie, 403 zonder
  lidmaatschap, 403 bij een wijzigend verzoek van een ander domein) en `vereisTeamlid()` voor
  server actions. De service-role client (`createServiceRoleClient(bewijs)`) vraagt het bewijs
  van die controle: code die hem zonder controle gebruikt, compileert niet.
- `proxy.ts` controleert het toegangstoken (`getClaims()`) en logt bij het openen van een
  pagina een ingelogd account zonder lidmaatschap direct uit en stuurt het naar
  `/geen-toegang`. API's en de RSC-verzoeken van de router slaan die extra
  lidcheck in de proxy over: ze doen zelf altijd de volledige controle (403/`/geen-toegang`,
  fail closed). Ook inloggen en `/auth/callback` controleren het lidmaatschap.
- Gedeelde bedrijfsdata (facturen, prijsopgaven, klanten, bonnetjes, social, projecten) ziet
  iedereen in het team. Taken en afspraken zijn persoonlijk (0022): je leest alleen wat je
  maakte, wat voor jou is, of (taken) wat bij een project hoort; **wijzigen** kan alleen de
  maker of een toegewezene/deelnemer (RLS). Mail is persoonlijk:
  ieder ziet zijn eigen inboxen, plus de inboxen die een actief teamlid op *Hele team* zette.
  Wachtwoorden van gekoppelde inboxen staan versleuteld in `mailboxen` (0026; daarvoor
  `user_mailboxes`), zonder policies: alleen de server leest ze.
- **Overgangsmodus:** zolang 0021 niet is uitgevoerd, werkt de app zoals voorheen (elk
  ingelogd account) en toont de shell een rode banner. Voer 0021 dus zo snel mogelijk uit.

**Rollen**

| Rol | Wat |
|---|---|
| `eigenaar` | Wat een lid mag; de laatste actieve eigenaar kan niet worden gedeactiveerd. Bij het uitvoeren van 0021 wordt de oudste bestaande gebruiker (Daniel) eigenaar. De standaard-mailbox (`MAIL_USER`/`MAIL_PASSWORD`) is van **één** account: hetzelfde adres als `MAIL_USER`, anders `MAIL_ENV_USER_ID`, anders de **oudste** eigenaar. Een tweede eigenaar (bv. de compagnon) krijgt hem niet. |
| `lid` | Ziet en maakt alle gedeelde bedrijfsdata; eigen taken, agenda en mailbox. |

Rechten op data zijn verder gelijk: facturen en prijsopgaven maakt iedereen in het team via
de app. Teamleden beheren (toevoegen, rol, deactiveren) gaat **alleen** met de scripts
hieronder; in de app en via de database-API kan niemand zijn eigen lidmaatschap of rol
veranderen.

**Supabase-instellingen (eenmalig, in het dashboard)**

1. *Authentication → Sign In / Providers → Email*: **"Allow new users to sign up" UIT**,
   **"Confirm email" AAN**. *Anonymous sign-ins*: **UIT**. (Uitnodigen werkt ook met
   aanmelden uit: dat gaat via de service-role.)
2. *Authentication → URL Configuration*: **Site URL** = het productiedomein (bv.
   `https://backoffice.studio-levant.nl`). **Redirect URLs**: alleen
   `https://backoffice.studio-levant.nl/**` en `http://localhost:3000/**` — geen
   `*.vercel.app`-wildcard.
3. *Authentication → Emails → "Invite user"*: zet de link op
   `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=invite&next=/nieuw-wachtwoord`
   (en "Reset password" op `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=recovery&next=/nieuw-wachtwoord`
   als die nog de standaardlink gebruikt). Zo opent de link de sessie op de server en kiest
   het nieuwe lid meteen een wachtwoord.

**Teamlid toevoegen** (de compagnon, of iemand opnieuw toegang geven):

```bash
node --env-file=.env.local scripts/teamlid-toevoegen.mjs --email mark@studio-levant.nl --naam "Mark" --dry-run
node --env-file=.env.local scripts/teamlid-toevoegen.mjs --email mark@studio-levant.nl --naam "Mark"
```

Nodigt het account uit (als het nog niet bestaat) en zet profiel (naam, initialen, kleur) en
een actief lidmaatschap. Een oud-teamlid (gedeactiveerd) krijgt zijn toegang terug (blokkade
opgeheven). Een **bestaand account dat nooit lid was** wordt niet vertrouwd (iemand anders kan
het met een eigen wachtwoord hebben aangemaakt): het script verwijdert het, met zijn sessies,
en stuurt een nieuwe uitnodiging. Heb je het account zelf aangemaakt, gebruik dan
`--bestaand-account-vertrouwen`. `--dry-run` toont van een gevonden account wanneer het is
aangemaakt, bevestigd en laatst ingelogd. Opties: `--initialen`, `--kleur #rrggbb`,
`--rol lid|eigenaar` (eigenaar geeft géén toegang tot de standaard-mailbox), `--site https://…`,
`--bestaand-account-vertrouwen`, `--dry-run`, `--help`.

**Eerste login: de welkomstflow** (migratie `0022_team_crm.sql`). Na het kiezen van een
wachtwoord komt een nieuw teamlid op `/welkom`: 1. tweestapsverificatie instellen (na 0026,
verplicht zolang `MFA_AFDWINGEN` niet `uit` is), 2. naam, initialen en kleur bevestigen (al
ingevuld door het script), 3. inbox koppelen met alleen e-mailadres + wachtwoord (*Later doen*
kan), 4. klaar. Daarna verschijnt de flow nooit meer (`profiles.welkom_klaar_op`). Bestaande
eigenaren slaan hem over; zolang 0022 niet is uitgevoerd slaat iedereen hem over. Facturen,
prijsopgaven, klanten, bonnetjes en social posts zijn al gedeeld; daarvoor hoeft niemand iets
in te stellen.

### Bram toevoegen in 3 stappen

1. **Eenmalig klaarzetten** (als dat nog niet gedaan is): in Supabase `supabase/UITVOEREN_0022.sql`
   uitvoeren (onderaan alles `ok`) en bij *Authentication → Emails → "Invite user"* de link op
   `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=invite&next=/nieuw-wachtwoord`
   zetten. Zonder die link komt Bram uit op "link verlopen".
2. **Uitnodigen** (aan de achterkant, eerst met `--dry-run` kijken wat er gebeurt):

   ```bash
   node --env-file=.env.local scripts/teamlid-toevoegen.mjs --email bram@studio-levant.nl --naam "Bram" --dry-run
   node --env-file=.env.local scripts/teamlid-toevoegen.mjs --email bram@studio-levant.nl --naam "Bram"
   ```

   Optioneel `--kleur #rrggbb` en `--initialen`. Als mede-oprichter kan hij `--rol eigenaar`
   krijgen (de standaard-mailbox uit de env blijft dan van Daniel); `lid` is ook prima.
3. **Bram opent de mail**, kiest een wachtwoord en komt op `/welkom`: 2FA instellen met een
   authenticator-app, naam bevestigen, inbox
   koppelen met alleen `bram@studio-levant.nl` + het wachtwoord van zijn mailbox (servers
   gaan vanzelf), klaar. Facturen, prijsopgaven, klanten, projecten, bonnetjes en social
   posts staan er meteen; taken die Daniel voor hem maakt staan in zijn dashboard, takenlijst
   en agenda.

**Teamlid de toegang ontnemen:**

```bash
node --env-file=.env.local scripts/teamlid-verwijderen.mjs --email mark@studio-levant.nl            # deactiveren
node --env-file=.env.local scripts/teamlid-verwijderen.mjs --email mark@studio-levant.nl --definitief --ja
```

Deactiveren zet het lidmaatschap uit (database en app sluiten hem direct buiten), blokkeert
het account (ook verversen van de sessie lukt niet meer) en ontkoppelt zijn mailbox.
`--definitief --ja` verwijdert daarna ook het account; "aangemaakt door" wordt dan leeg.
De laatste actieve eigenaar kan niet worden gedeactiveerd.

De scripts lezen de sleutels alleen uit de procesomgeving (`--env-file`), lezen zelf geen
`.env`-bestanden en printen nooit een sleutel.

## Tweestapsverificatie (2FA) en beveiliging (migratie 0026)

Volledig overzicht, resterende risico's en de checklist voor de eigenaar:
**[`docs/BEVEILIGING.md`](docs/BEVEILIGING.md)**.

**2FA (verplicht voor iedereen in het team).** Met een authenticator-app (TOTP via Supabase
Auth MFA: Google Authenticator, 1Password, Bitwarden, …).
- **Instellen:** QR-code scannen (of de sleutel overtypen) en een code van 6 cijfers invullen.
  Dat gebeurt in de welkomstflow (eerste stap), op `/beveiliging/instellen` (bestaande gebruikers
  zoals Daniel worden daarheen geleid) en via Account › Beveiliging. Daar voeg je ook een tweede
  apparaat toe (aangeraden; max. 2) of verwijder je er een (met een verse code).
- **Inloggen:** na het wachtwoord volgt `/login/2fa`. Pagina's sturen een sessie zonder code
  daarheen; API's geven 401 `tfa_nodig`.
- **In de database:** `is_teamlid()` eist aal2 van wie een factor heeft. Een gestolen
  wachtwoord geeft dus ook via de Supabase-API niets.
- **Niemand buitensluiten:** vóór 0026 of met `MFA_AFDWINGEN=uit` hoeft niemand 2FA in te
  stellen. Let op: `MFA_AFDWINGEN=uit` helpt alleen wie nog geen apparaat heeft; wie er wel
  een heeft, vult nog steeds zijn code in. Werkt 2FA voor niemand meer (storing), reset dan
  per persoon met `scripts/2fa-herstel.mjs --reset <email>` (zie docs/BEVEILIGING.md, hoofdstuk 6). Wie nog geen factor heeft, ziet in de
  database gewoon alles; de app laat hem eerst instellen. "Streng" (ook zonder factor geen data)
  pas aanzetten als iedereen 2FA heeft.
- **Herstel:** Supabase kent geen herstelcodes. De eigenaar reset de 2FA van een lid op
  `/beveiliging` › Team & 2FA › *Reset 2FA* (met reden, in de audit-log). Voor jezelf, of als
  noodschakelaar:

  ```bash
  node --env-file=.env.local scripts/2fa-herstel.mjs                   # status: wie heeft 2FA, schakelaars
  node --env-file=.env.local scripts/2fa-herstel.mjs --reset <email>   # alle 2FA-apparaten van iemand weg
  node --env-file=.env.local scripts/2fa-herstel.mjs --rls uit|aan     # noodstop 2FA in de database
  node --env-file=.env.local scripts/2fa-herstel.mjs --streng aan|uit  # ook zonder factor geen data
  ```

  Elke wijziging vraagt bevestiging en komt in de audit-log (bron `script`).

**Verder:**
- **Inlogpogingen:** 5 per e-mailadres+IP en 20 per IP per 15 minuten (niet per adres alleen,
  zodat niemand de eigenaar kan buitensluiten; 30 per uur op één adres geeft `inlog_verdacht`
  in de audit-log). Dit geldt alleen voor het formulier; met de anon-key gelden de rate limits
  van Supabase Auth. 2FA-codes 5 per 5
  minuten, wachtwoord vergeten 3 per uur. Tabel `inlog_pogingen`, alleen hashes.
- **Wachtwoorden:** minstens 12 tekens en niet bekend uit datalekken (Have I Been Pwned,
  k-anonimiteit).
- **Sessie:** automatisch uitloggen na 3 dagen zonder activiteit of na 14 dagen (cookie `sl_sessie`,
  httpOnly en ondertekend). Ontbreekt de cookie, dan alleen een nieuwe als het inlogmoment
  (`amr` in het token) van de laatste 10 minuten is; anders uitloggen.
- **Headers:** CSP met nonce per verzoek (`proxy.ts`, `lib/auth/csp-kern.ts`), HSTS, COOP, CORP,
  `X-Frame-Options`, `nosniff`, `Permissions-Policy` (`next.config.ts`). API's sturen
  `Cache-Control: no-store`.
- **Audit-log** (`/beveiliging` › Audit-log, alleen de eigenaar): inloggen (ook mislukt en
  geblokkeerd), 2FA, wachtwoord, team, inboxen, exports, verwijderen, Drive, back-ups en cron.
  Niet te wijzigen of te verwijderen; opruimen na 400 dagen.
- **Limiet op dure AI-routes** (bonnetjes uitlezen) per gebruiker per uur.

## Uitrol 0026 (inboxen, 2FA, back-ups)

De volgorde waarin niemand wordt buitengesloten:

1. **Deployen** met `MFA_AFDWINGEN` niet gezet. Zonder 0026 dwingt de app niets af en werkt Mail
   met de ene inbox van nu.
2. **Geheimen:** in Vercel `BACKUP_ENCRYPTION_KEY` en `CRON_SECRET` (`openssl rand -base64 32`),
   in GitHub `SL_CRON_URL` en `SL_CRON_SECRET`. Bewaar ze ook in je wachtwoordmanager en deploy
   opnieuw.
3. **SQL:** `supabase/UITVOEREN_0026.sql` in de SQL Editor. Elke regel moet `ok` zijn; de
   bestaande inbox wordt automatisch overgezet.
4. **2FA voor Daniel:** inloggen, op `/beveiliging/instellen` twee apparaten instellen
   (telefoon + wachtwoordmanager). Uitloggen en weer inloggen: er moet om de code worden gevraagd.
5. **Back-up:** `/beveiliging` › *Nu back-up maken*, daarna lokaal
   `node --env-file=.env.local scripts/backup-controleren.mjs --drive`. Draai de GitHub-workflow
   één keer handmatig en kijk de dag erna of er een heartbeat "via Vercel Cron" staat.
6. **Bram uitnodigen.** Zijn welkomstflow begint met 2FA. Heeft iedereen 2FA, dan eventueel
   `scripts/2fa-herstel.mjs --streng aan`.
7. **Noodgeval:** `MFA_AFDWINGEN=uit` in Vercel (alleen voor wie nog geen apparaat heeft) en
   per teamlid met een apparaat `scripts/2fa-herstel.mjs --reset <email>`. Daarna weer terugzetten.

## De shell: één geheel

- **Eén bron voor de navigatie:** `lib/modules.ts`. De rail, de actieve staat en de snelle
  acties op het dashboard lezen alleen daaruit. Iconen staan in `lib/shell/iconen.ts`.
- **React-pagina's** staan in de route-group `app/(app)/` (dashboard, mail, agenda, facturen);
  `app/(app)/layout.tsx` controleert de sessie en zet de rail (`components/shell/Rail.tsx`)
  eromheen. De URL's veranderen daardoor niet.
- **Social** (`/social`) is een gewone pagina in `app/(app)/social/`, net als de rest; de oude
  carrousel-generator (los HTML-document met een eigen HTML-rail) is verwijderd.
- **Stijl en gedrag:** `public/shell/shell.css` (alles met prefix `sl-`, botst niet
  met facturen) en `public/shell/shell.js` (accountmenu, mail-badge).
- **Logo's:** `public/brand/beeldmerk-licht.png` (rail, favicon via `app/icon.png`) en
  `public/brand/banner-licht.png` (login). Ze zijn openbaar, net als op de website.
- **Uitloggen** is een gewoon formulier naar `POST /auth/uitloggen` (controleert de
  `Origin`), zodat het ook zonder JavaScript werkt.
- Op een telefoon (≤ 720 px) wordt de rail een tabbalk onderaan.
- **Breedte van de inhoud** (onderaan `app/(app)/app.css`): werkpagina's met veel kolommen
  (mail, agenda, projectenbord) vullen de volle breedte naast de rail; overzichtspagina's
  staan gecentreerd met gelijke marges: dashboard, bonnetjes en bestanden max. 1440 px,
  klant-/projectpagina, klantenlijst en boekhouding-overzicht 1280 px, account 940 px
  (formulieren), facturen hun eigen 980 px (`.wrap`, ongewijzigd). De kop (`sl-kop`) en de
  subnavigatie lopen over de hele breedte maar hun inhoud lijnt uit met de container
  (`--sl-inhoud`, `--sl-gutter`: 40 px, 16 px op ≤ 760 px). Per pagina gekozen met
  `.sl-main:has(<container>)`, zonder pagina-componenten aan te passen.

## Dashboard

`app/(app)/page.tsx`: elk teamlid heeft een eigen dashboard. Kop met dag, weeknummer en
begroeting met je eigen voornaam; snelle acties (+ Taak opent de taak-popup, sneltoets `n`;
Nieuwe factuur, Nieuwe prijsopgave, + Bonnetje, Nieuwe mail).

- **Alleen van jou:** Vandaag, Deze week en Taken tonen alleen taken die aan jou zijn
  toegewezen en afspraken waar jij bij hoort; de Inbox is je eigen mailbox. Taken die je voor
  een ander maakte staan er niet; onder de takenkaart staat alleen "N uitgezet bij anderen →"
  (naar de tab Uitgezet).
- **Gedeeld met het team:** Projecten, Facturen, Laatste bonnetjes (met een avatar van wie ze
  uploadde) en de Scratchpad.
- Het dashboard ververst je planning elke 2 minuten met één verzoek (`GET /api/dashboard`) en
  als je terugkomt naar het venster ook de gedeelde widgets, zodat werk van je compagnon
  vanzelf verschijnt. De mailcheck staat in een eigen laadblok: de rest van het dashboard
  wacht er niet op.

Elke widget laadt los (eigen laad-, leeg- en foutstaat), zodat één
trage of nog niet ingerichte bron de rest niet blokkeert. De facturen-widget is alleen-lezen
en rekent met dezelfde regels als het facturenoverzicht (omzet excl. btw per jaar; open =
aanbetaling zonder restfactuur).

## Snelheid

Twee dagelijkse gebruikers, dus vooral: weinig rondgangen per klik.

- **Per verzoek één teamcheck.** `proxy.ts` controleert het token alleen lokaal (`getClaims()`;
  zonder asymmetrische JWT-sleutel in Supabase doet Supabase dat zelf bij de Auth-server) en
  doet de lidcheck alleen bij het openen van een pagina; API's en de router-verzoeken
  controleren zelf. `lib/auth/team.ts` houdt `getUser()` (uitloggen werkt meteen, ook voor
  mail) maar vraagt die tegelijk met de lidmaatschappen en profielen van het team op: één
  ronde. De shell (avatars, kiezers) vraagt daarna niets meer.
  Rondgangen na elkaar per verzoek (auth- of databasevraag die op een vorige wacht):
  pagina openen van 5 naar 3 (proxy: token + lidcheck; pagina: één parallelle ronde),
  navigeren binnen de app en API-verzoeken van 4 naar 1–2. In aantallen: van 2 auth + 5
  database naar 1–2 auth + 3 database per pagina, en van 2 auth + 3 database naar 1–2 auth
  + 2 database per API-verzoek.
- **Dashboard:** de mailcheck staat in Suspense (en is 30 s per gebruiker gecachet; koppelen
  of ontkoppelen wist de cache); de planning komt uit 3 queries (waren 5) en ververst met
  één verzoek (waren 4) en zonder volledige `router.refresh()` elke 2 minuten.
- **Tellers** van de takenlijst in één query (`taak_tellingen`, waren 5) en de voortgang van
  projecten met een `group by` (`project_taak_tellingen`). Vóór 0022 valt de app terug op
  de oude losse queries.
- **Rail-badge:** zonder gekoppelde mailbox vraagt de rail de mailstatus nog maar eens per
  kwartier op.
- **Indexen** (0022): taken op datum (ook afgerond), op maker, op klant; afspraken op klant
  en maker; klanten en projecten op status; notities per klant; projecteigenaren per persoon.

## Agenda & taken

- `supabase/migrations/0018_agenda_taken.sql`: tabellen `tasks` en `calendar_events`
  (idempotent, met RLS en `set_updated_at`-trigger). Tot deze migratie is uitgevoerd tonen
  de agenda en de dashboard-widgets een nette melding "nog niet ingericht".
- **Taken op naam** (migratie 0021): een taak is voor één of meer teamleden
  (`task_assignees`), heeft optioneel een klant en/of project (`projects`) en afvinkbare
  subtaken (`task_subtasks`, max. 50). Een taak voor Daniel staat alleen in Daniels lijsten
  en op zijn dashboard; een taak voor meerdere mensen bij ieder van hen. Afronden is gedeeld:
  één persoon rondt hem voor iedereen af ("afgerond door …").
- **De taak-popup** (`components/taken/TaakDialoog.tsx`), via **+ Taak** of `n` op dashboard,
  agenda en projecten: omschrijving (+ toelichting), voor wie (standaard jijzelf,
  "Iedereen"), deadline (datum + optionele tijd/duur, snelknoppen), urgentie (Laag/Normaal/
  Hoog, `alt+1/2/3`), klant, project ("+ Nieuw project ‘X’" maakt het direct aan; een project
  bij een klant vult de klant in) en subtaken. `Enter` of `⌘/Ctrl+Enter` slaat op,
  `⇧⌘Enter` = opslaan en nog een (voor wie/klant/project blijven staan), `Esc` vraagt of
  wijzigingen weg mogen. Herkent de omschrijving een datum/tijd/urgentie/`@klant` (zoals de
  oude snelinvoer, `lib/agenda/snelinvoer.ts`), dan kun je die met één klik toepassen. Een
  bestaande taak opent in dezelfde popup (afronden, subtaken direct afvinken, verwijderen,
  "aangemaakt door").
- **Wie ziet welke taak** (migratie 0022, stap 2): "mijn taak" = ik sta erop (voor wie).
  Maakt Daniel een taak voor alleen Bram, dan staat die bij Bram op het dashboard, in zijn
  takenlijst en in zijn agenda — en bij Daniel nergens, behalve onder de tab **Uitgezet** in
  de takenlijst (`/agenda?lijst=uitgezet`: open taken per persoon, verlopen deadline in rood,
  plus wat de laatste 14 dagen is afgerond, "afgerond door Bram"). Een taak voor meerdere
  mensen staat bij ieder van hen en niet onder Uitgezet. Taken die iemand anders voor jou
  maakte hebben het label "van Daniel". Er is geen teamweergave ("Heel team" is weg; een
  oude link met `?wie=` gaat naar de gewone agenda).
- **De database dwingt dit af** (RLS 0022): een taak lezen mag alleen de maker, wie hem
  gekregen heeft, of — bij een taak in een project — het hele team (voortgang op de
  projectpagina; zo'n taak staat nooit in iemands eigen lijst). Een losse taak die Bram voor
  zichzelf maakt bestaat voor Daniel dus niet, ook niet via de API. Afspraken: alleen de
  maker en de deelnemers. Wijzigen, afvinken en verwijderen kan de maker of iemand voor wie
  het is (`taak_betrokken`/`afspraak_betrokken`; de API geeft anders 403). Toewijzen kan
  alleen aan actieve teamleden. Geef je in de popup een taak helemaal aan een ander, dan
  verdwijnt hij uit jouw lijsten ("Taak overgedragen"). Alle verzamelbestanden
  (`UITVOEREN_*.sql`) eindigen met 0022, dus opnieuw uitvoeren zet de open leesregels van
  0021 niet terug.
- **Agenda:** alleen jouw taken met een datum en de afspraken waar jij bij hoort.
  **+ Afspraak** (of `a`) opent het
  afsprakenpaneel met "Wie" (deelnemers, standaard jij). Klik op een leeg vak: kies
  afspraak of taak op die dag/tijd.
- **Projecten** staan onder **Klanten & projecten** (`/projecten`, zie hieronder);
  `/agenda/projecten` stuurt daarheen door. In de agenda filtert `?project=<id>` je eigen
  takenlijst op een project.
- Zolang 0021 niet is uitgevoerd werkt de agenda zoals voorheen (alle taken van iedereen,
  zonder toewijzing, subtaken of projecten).
- Tests: `node scripts/test-taken.mjs` (toewijzing, subtaken, projecten, rechten) en
  `node scripts/test-snelinvoer.mjs` (herkenning, ook zomer-/wintertijd rond 25 okt 2026).

## Google Agenda (per teamlid)

Elk teamlid koppelt in **Agenda → Agenda's → Google Agenda koppelen** zijn eigen
Google-account(s). De afspraken uit die agenda's staan in zijn agenda in het dashboard (en op
het dashboard bij Vandaag/Deze week), elk in de kleur van zijn agenda. **Alleen hij ziet ze**;
het team niet.

- **Tonen en verbergen:** de rij gekleurde knopjes boven de agenda (Studio Levant + je eigen
  Google-agenda's) is ook de legenda: één klik verbergt of toont een agenda. Onder
  **Agenda's** staan alle agenda's per account (ook feestdagen of gedeelde agenda's, standaard
  uit), met per agenda **⋯**: kleur kiezen en **Ook in je agenda-link** (dan staan die
  afspraken ook in Apple Agenda op iPhone/Mac via de agenda-link uit `/agenda-koppelen`).
  Zet dat uit als je telefoon die Google-agenda al zelf toont (anders staat alles dubbel).
  Meerdere accounts kan (**+ Nog een Google-account**); **Vernieuwen** haalt nieuwe of
  verwijderde agenda's op (gebeurt ook vanzelf, elke 12 uur), **Ontkoppelen** trekt de
  toestemming bij Google in.
- **Twee kanten op:** een afspraak uit Google openen toont titel, tijd, locatie, beschrijving
  (als platte tekst; ongewijzigde velden worden niet teruggeschreven, dus de opmaak in Google
  blijft), gasten met hun antwoord, de organisator, **Deelnemen met Google Meet** en "Openen in
  Google Agenda". Wijzigen, slepen en verwijderen gaat rechtstreeks naar Google (gasten krijgen
  dan een mail van Google, zoals in Google Agenda zelf). Bij **+ Afspraak** kies je bovenaan in
  welke agenda (Studio Levant of een Google-agenda, de laatste keuze wordt onthouden), met
  optioneel **Google Meet-link toevoegen**. Ben je gast (een ander organiseert), dan kun je
  alleen bekijken en uit je agenda verwijderen; een alleen-lezen agenda alleen bekijken.
- **Agenda-link en meldingen** staan in hetzelfde venster **Agenda's**: *Studio Levant in je
  agenda-app* (de ICS-link voor Apple Agenda, voorheen "Agenda koppelen" in het accountmenu;
  `/agenda-koppelen` blijft de verplichte eerste keer) en *Meldingen*: een browsermelding met
  een eigen geluid 10 minuten en 1 minuut vóór elke afspraak (eigen en Google). Werkt zolang
  het dashboard in een tabblad open staat (`components/agenda/AfspraakMeldingen.tsx` in de
  shell, afspraken via `/api/agenda/komend`); klik op de melding = deelnemen via de
  vergaderlink, of de afspraak openen. Met meerdere tabbladen open gaat elke melding één keer af.
  De melding is de gewone systeemmelding (op de Mac een macOS-banner, zoals Agenda); staat het
  tabblad op de achtergrond, dan knippert de titel even mee. Per afspraak (bij een reeks: de hele reeks) zet je de
  herinnering uit met "Herinnering 10 en 1 minuut van tevoren" in het afspraakpaneel
  (standaard aan; per gebruiker in deze browser, net als de meldingen zelf).
- **Vergaderlinks:** een Teams-, Meet-, Zoom-, Webex-, Whereby-, Jitsi- of FaceTime-link in
  "Locatie of vergaderlink" of in de notitie geeft een knop **Deelnemen met …** (paneel,
  dashboard) en een camera-icoon in de agenda (`lib/agenda/vergaderlink.ts`).
- **Herhalende afspraken:** bij een voorkomen van een reeks (eigen of uit Google) vraagt het
  paneel bij opslaan en verwijderen **Alleen deze** of **Hele reeks**. Slepen verplaatst alleen
  dat voorkomen. De herhaalregel van een reeks uit Google pas je in Google zelf aan.
- **Niet dubbel, geen kringloop:** een agenda die je via een link (ICS) in Google hebt
  toegevoegd (bijvoorbeeld de agenda-link van Studio Levant zelf) staat standaard uit en gaat
  nooit terug in de agenda-link. Afgeslagen afspraken en "werklocatie" tonen we niet.
- **Opslag en beveiliging:** de afspraken zelf staan niet in de database; ze komen elke keer
  rechtstreeks uit Google (30 s in het geheugen van de server). Per account staat alleen het
  refresh token, versleuteld (AES-256-GCM, dezelfde sleutel als Drive, eigen AAD
  `google-agenda`), in `google_agenda_accounts` (alleen de server, altijd gefilterd op jouw
  user-id). Scopes: `calendar.calendarlist.readonly` en `calendar.events` (geen agenda's
  aanmaken of delen). Koppelen heeft dezelfde CSRF-bescherming als Drive (state + ondertekende
  cookie, `lib/drive/state.ts`). Code: `lib/google-agenda/`, routes `app/api/google-agenda/`.

**Eenmalig in Google Cloud** (hetzelfde project en dezelfde OAuth-client als Drive):

1. *APIs & Services → Library* → **Google Calendar API** → *Enable*.
2. *Google Auth Platform → Data access* → scopes toevoegen:
   `https://www.googleapis.com/auth/calendar.calendarlist.readonly`,
   `https://www.googleapis.com/auth/calendar.events`, `openid` en `.../auth/userinfo.email`.
3. *Clients →* de bestaande web-client → *Authorized redirect URIs* toevoegen:
   - `http://localhost:3000/api/google-agenda/callback` (lokaal)
   - `${NEXT_PUBLIC_SITE_URL}/api/google-agenda/callback` (productie)
4. *Audience:* de app staat al op **In production** (zie Drive), anders verloopt de toegang na
   7 dagen. Iedereen ziet bij het koppelen eenmalig "Google heeft deze app niet geverifieerd"
   (geen probleem voor eigen gebruik, tot 100 accounts).
5. Voer `supabase/UITVOEREN_0035.sql` uit in de SQL Editor.

Tests: `node --experimental-strip-types scripts/test-google-agenda.mjs` (omzetten van/naar
Google, hele dagen, reeksen, rechten, links, standaardinstellingen, agenda-link) en
`node scripts/test-rls.mjs` (0035: niemand behalve de server leest of wijzigt de tabellen).

## E-sign: documenten laten ondertekenen

Tab **E-sign** (`/documenten`): **Nieuw document** opent het sjabloon *Website analyse* in een
editor die werkt als Word. Typ in het document zelf, neem de gegevens over van een klant, download
de PDF of verstuur hem ter ondertekening. De ontvanger opent een persoonlijke link (`/ondertekenen/<token>`,
zonder account), vult een code uit zijn e-mail in, leest het document en tekent (tekenen of
typen). Alleen de opdrachtgever tekent. Daarna krijgt hij de PDF per mail en staat die voor het
team klaar onder **PDF downloaden**, met een bewijspagina (tijdstip, IP-adres, apparaat, SHA-256).

- **Vast na versturen.** De tekst wordt met een SHA-256 vastgelegd; de database weigert elke
  wijziging. Iets aanpassen = intrekken en een nieuwe versie maken.
- **Versleuteld.** Handtekening, bewijs, link en PDF: AES-256-GCM met `ONDERTEKEN_ENCRYPTION_KEY`,
  gebonden aan het document. Bij elke download wordt gecontroleerd of de PDF nog precies klopt.
- **Toegang.** Token van 256 bits (in de database alleen gehasht en versleuteld), code van 6
  cijfers (10 minuten, 5 pogingen, op slot na 20 fouten), sessie van 2 uur. Na ondertekenen kan
  de ontvanger zijn exemplaar nog 30 dagen ophalen.
- **Soort handtekening.** Een elektronische handtekening met bewijs, geen *gekwalificeerde*
  handtekening in de zin van eIDAS.
- **Bewerken.** Alles is aan te passen: tekst, koppen, kolommen, tabellen, voorblad en screenshots
  met oranje, genummerde cirkels. Een document bewaart zichzelf als concept. Klantgegevens zijn
  *velden*: één keer invullen, overal goed. Tekst tussen `[haken]` is voorbeeldtekst; de editor
  telt wat er nog open staat.
- **Echte A4-vellen.** De editor verdeelt de tekst over vellen (`components/ondertekenen/vellen.ts`) en
  bewaart die indeling bij het document (`lib/ondertekenen/indeling.ts`). De PDF en de ondertekenpagina
  bouwen precies die vellen op, dus iets staat nooit op een andere pagina dan in de editor. Een document
  van vóór de indeling, of laatst bewerkt op een telefoon, deelt de PDF zelf in. *Volgende pagina* in de
  werkbalk (of Ctrl+Enter) zet iets op een nieuw vel; Backspace vooraan haalt dat weer weg.
- **Ook in Bestanden.** *Nieuw document* in een map (of bij een klant of project) opent dezelfde editor.
  De tekst wordt tijdens het typen bewaard; de PDF in Drive volgt na 15 seconden rust en bij het sluiten
  (`lib/ondertekenen/in-bestanden.ts`, migratie 0054). Zo'n document staat pas in de lijst van E-sign als
  je het ter ondertekening verstuurt.
- **Sjablonen** (`/documenten/sjablonen`). Ook elk sjabloon is zo te bewerken, voor het hele team.
  Een nieuw sjabloon begint als kopie van *Website analyse*. Van een ingebouwd sjabloon kun je het
  origineel terugzetten (`lib/ondertekenen/sjablonen/`). Verstuurde documenten veranderen nooit mee.
- **Ondertekening.** Versturen kan alleen met een plek voor de handtekening (Invoegen,
  Ondertekening). De analyse heeft die standaard niet, de overeenkomst wel.
- **Veilig.** De server bouwt de tekst uit de browser opnieuw op uit een vaste lijst van knopen en
  opmaak (`lib/ondertekenen/doc.ts`). Eén weergave (`weergave.ts`) voor scherm en PDF.

Aanzetten: voer `supabase/UITVOEREN_0048.sql` en daarna `UITVOEREN_0049.sql` uit en zet `ONDERTEKEN_ENCRYPTION_KEY` in Vercel
(en dezelfde waarde in `.env.local`). Links gebruiken live altijd `https://crm.studio-levant.nl`
(`deelUrl()` in `lib/auth/site.ts`), daarbuiten `NEXT_PUBLIC_SITE_URL`.

Tests: `node scripts/test-ondertekenen.mjs` en `node scripts/test-rls.mjs` (0048, 0049).

## Wachtwoorden delen

Module **Delen** (`/delen`): inloggegevens, zoals een WordPress-login, veilig met een klant
delen. De klant krijgt een link en apart een code (bijvoorbeeld via WhatsApp). Na één keer openen
zijn de gegevens weg.

- **In de browser versleuteld** (`lib/delen/sleutel.ts`, WebCrypto). De sleutel staat achter de
  `#` van de link (`/veilig/<token>#<sleutel>`). Browsers sturen dat deel nooit naar de server, ook
  niet in link-previews. De sleutel voor de inhoud wordt afgeleid uit linksleutel + code
  (PBKDF2-SHA256 310.000×, dan HKDF). Versleuteld wordt met AES-256-GCM. De server bewaart alleen
  versleutelde bytes, de SHA-256 van het token en de SHA-256 van een afgeleide "toegang". Server
  en database zien dus nooit het wachtwoord, de linksleutel of de code. Een gelekte database
  zonder link is niet te openen.
- **Eenmalig.** Openen gaat via `deel_openen()` (migratie 0051): in één transactie, met rijslot,
  de toegang vergelijken. Bij de juiste toegang komt de inhoud één keer terug en wordt meteen
  verwijderd. Na 5 foute codes is de link geblokkeerd en is de inhoud weg. Daarnaast geldt een
  limiet per IP-adres. Verlopen (1 uur tot 30 dagen) of intrekken wist de inhoud ook.
- **Link en code zie je één keer**, direct na het aanmaken. Ze worden nergens bewaard, ook niet
  bij ons. Kwijt? Maak een nieuwe deellink. Het overzicht toont alleen naam en status (geopend,
  verlopen, ingetrokken, geblokkeerd). Gesloten links verdwijnen na 90 dagen.
- Bewust **niet in de back-up**: een teruggezette back-up mag een geopende link nooit weer
  openzetten. Links gebruiken live `https://crm.studio-levant.nl` (`deelUrl()`).

Aanzetten: voer `supabase/UITVOEREN_0051.sql` uit. Er is geen extra sleutel in Vercel nodig.

Tests: `node scripts/test-delen.mjs` en `node scripts/test-rls.mjs` (0051).

## Planning

`/planning`: strokenplanning van alle projecten (`components/planning/`, `lib/planning/`, migratie 0053).

- **Rijen zijn projecten uit het CRM** (vet de klant of een eigen naam, eronder het project met zijn status). Lopende projecten
  zonder planning staan onderaan bij "Nog niet ingepland"; teken er een strook en ze staan erin. Een rij
  zonder project (net geïmporteerd) koppel je met één klik aan een bestaand of nieuw project.
- **Stroken en mijlpalen**: slepen om te verzetten, aan de randen langer of korter, naar een andere rij, tekenen op
  een leeg stuk. Op de week, in de maandweergave (of met Alt) op de dag. Gestippeld = voorlopig, ✓ = klaar. Met
  "Latere stroken meeschuiven" gaat alles erna op die rij mee. "Heel traject" plant alle fases achter elkaar en slaat
  weken over dat we dicht zijn (`TRAJECTEN` in `lib/planning/kern.ts`).
- **Per persoon**: wie doet wat, slepen om over te dragen, en "dubbel geboekt" als iemand tegelijk op twee stroken staat.
- **Ook te zien**: deadline (vlaggetje, rood als de planning erna doorloopt), taken met een datum (stipjes),
  feestdagen, dichte weken (klik op een weeknummer) en onderaan hoeveel er per week tegelijk loopt.
- **In het CRM**: blok op de project- en klantpagina, kaart op het dashboard; status en deadline zijn vanuit de planning te wijzigen.
- **Toetsen**: `s` strook, `v` vandaag, `1`–`4` zoom, `/` zoeken, pijltjes verzetten (Shift: langer/korter), Del, Ctrl/⌘+Z.
  Onder Weergave: kopiëren voor Excel en afdrukken (de periode die in beeld is).

Opslaan gaat via `planning_wijzigen()`: per handeling alles of niets, met alleen de gewijzigde velden. Een
bestaande planning overzetten kan met `planning_importeren()` vanuit de SQL Editor; die koppelt alleen als het
project eenduidig is. Bestanden met klantgegevens horen in `supabase/prive/` (staat in `.gitignore`: deze repo is openbaar).

Tests: `node scripts/test-planning.mjs` en `node scripts/test-rls.mjs` (0053).

## Scratchpad

`/scratchpad`: notities van het team, geordend zoals in Notion (`components/notities/`, `lib/notities/`).

- **Zijbalk.** Vaste weergaven (alle, vastgepind, van mij, privé), de mappenboom met de notities erin,
  "Zonder map", tags, klanten met notities en de prullenbak. Slepen: een notitie op een map of tag,
  een map in, boven of onder een andere map. Alles kan ook via rechtsklik of `···`.
- **Mappen** (max. 6 diep) hebben een icoon en kleur en kunnen aan een klant of project hangen. Dan
  krijgt een nieuwe notitie in die map de koppeling mee, en komt een notitie die je op de klant- of
  projectpagina maakt vanzelf in die map. Mappen en tags ziet het hele team; een privé-notitie in een
  map blijft alleen voor de maker zichtbaar.
- **Overzicht** als kaarten, lijst of bord, te groeperen per tag, map of klant, te filteren op tags en
  te sorteren. Met de vinkjes verplaats, tag, kleur of verwijder je er meer tegelijk.
- **Notitie.** `/` voor blokken (o.a. uitgelicht, uitklapblok, tabel), `[[` om naar een andere notitie te
  verwijzen (onderaan die notitie staat dan "Genoemd in"), tekstkleur en markering bij een selectie,
  sjablonen in een lege notitie, en van een notitie of geselecteerde tekst een taak maken.
- **Zoeken** met Ctrl/⌘+K of `/`: titels, volledige tekst, mappen en tags. Alt+N: nieuwe notitie.
- **Niets raakt kwijt.** Verwijderen is naar de prullenbak (blijft daar tot je terugzet); een map
  verwijderen schuift de inhoud door naar de map erboven. Ordenen telt niet als bewerken en botst
  dus nooit met iemand die in de notitie typt.

Tests: `node scripts/test-notities.mjs` en `node scripts/test-rls.mjs` (0031, 0032 en 0052).

## Klanten & projecten

Eén tab in de rail (**Klanten**), met bovenin de schakelaar **Klanten | Projecten**. Een
project hangt aan een klant, dus ze staan bij elkaar; de rail blijft op zes items. Alles
hier is gedeeld met het team (RLS `is_teamlid()`), behalve losse taken: op de klant- en
projectpagina zie je de taken die jij mag zien (projecttaken ziet het hele team, een losse
taak alleen de maker en wie hem kreeg). Bewust simpel: geen pipeline, geen uren, geen
tientallen velden.

- **Klanten** (`/klanten`): drie tabs **Leads · Actief · Afgerond** met tellers (de tab Leads
  toont ook hoeveel er vandaag of te laat op te volgen zijn). Zoeken (`/`) telt over alle tabs:
  vind je niets in de huidige tab, dan wijst de lege staat naar de tab waar het wél staat
  (afgeronde klanten blijven dus altijd vindbaar). Sorteren: Leads op opvolgdatum (te laat
  bovenaan), Actief op laatst actief, verder op naam of omzet. **Snel toevoegen**: één veld
  bovenaan, naam + Enter (`n` of **+ Klant** zet de cursor erin; `/klanten?nieuw=1` ook);
  in de tab Actief wordt het een actieve klant, anders een lead; details vul je later aan.
  `?tab=leads|actief|afgerond` kiest de tab (anders de laatst gekozen tab, onthouden).
  - *Leads*: per lead een rustige rij met contact, **volgende stap** en **opvolgen op**
    (direct bewerkbaar; rood = te laat, zand = vandaag, oker = binnen 7 dagen) en
    **Gewonnen** (→ Actief, met de optie meteen een project aan te maken) of **Afgewezen**
    (→ Afgerond, met "Ongedaan maken").
  - *Actief/Afgerond*: een tabel met klant + contact, lopende projecten (aantal + de
    belangrijkste status: wachten > bezig > voorbereiding), omzet excl. btw (alleen gelezen
    uit de facturen; "1 open" = aanbetaling zonder restfactuur), laatste contact (laatste
    notitie) en opvolgen. Op een telefoon gestapelde rijen.
- **Klantpagina** (`/klanten/<id>`): de naam is de titel (klik om te hernoemen), met in de kop
  **Mailen** (eigen mail-module) en **Bellen** (`tel:`) en de status Lead · Actief · Afgerond.
  Een lead krijgt bovenaan een blok **Lead opvolgen** (volgende stap, datum met snelknoppen
  Morgen / Over een week / Over 2 weken, Gewonnen / Afgewezen); een actieve klant heeft
  dezelfde velden opzij onder **Opvolgen**. Kerncijfers: omzet excl. btw (totaal en dit jaar),
  facturen, open aanbetalingen (bedrag) en lopende projecten (bij een lead zonder facturen of
  projecten weggelaten). Daaronder projecten (status, deadline, voortgang, eigenaren),
  open taken en de **tijdlijn**: notities (Enter = opslaan), statuswijzigingen ("Lead →
  Actief", automatisch na 0025), facturen en wanneer de klant is aangemaakt. Opzij: contact
  (elk veld inline te bewerken: potlood of "+ Telefoonnummer"), facturen & prijsopgaven
  (laatste 5, links naar Boekhouding) en bestanden. Is de klant afgerond, dan staat bovenaan
  een rustige melding met **+ Nieuw project** (zet de klant weer op Actief). Prijsopgaven
  hebben geen klantkoppeling (0011); ze worden op klantnaam gevonden. Een klant verwijderen
  kan alleen in Facturen (met de bestaande controle).
  Opzij bovenaan een **Beschrijving** (0036; ook bij leads en "Op de radar"): vrije tekst met
  regels, tot 5000 tekens; klik om te bewerken, Cmd/Ctrl+Enter of ernaast klikken slaat op,
  Esc annuleert. Zelf geschreven **tijdlijnnotities** zijn te bewerken (potlood; elk teamlid,
  statusregels niet) en tonen dan "· bewerkt"; verwijderen blijft alleen je eigen notitie.
- **Projecten** (`/projecten`): een **bord** met vier kolommen (Voorbereiding, Bezig, Wachten
  op goedkeuring, Afgerond; per kolom een kleurstip, het aantal en "x te laat") of een
  **lijst**, gegroepeerd op status (wachten eerst) of op klant (schakelaar Bord | Lijst en de
  groepering worden onthouden). Filters: **Iedereen | Mijn projecten** (eigenaar = jij,
  onthouden), klant, en zoeken (`/`). Rustige kaarten: naam, klant, deadline-badge (rood = te
  laat, oker = binnen 7 dagen; zonder deadline niets), voortgang en eigenaren; "34 dagen stil"
  verschijnt pas na 14 dagen in dezelfde status. Status wijzigen: kaart slepen, de statuskeuze
  (verschijnt bij aanwijzen; op een telefoon altijd), of **Alt + ←/→** op een kaart.
  Afgerond toont standaard de laatste 30 dagen ("Toon alle …"). Op een telefoon scrolt het
  bord horizontaal, één kolom per keer. `?weergave=bord|lijst` kiest de weergave (het
  dashboard linkt zo naar een kolom, bv. `/projecten?weergave=bord#kolom-wachten`).
  **+ Project**: naam, klant, status (standaard Voorbereiding), deadline en eigenaar(s)
  (standaard jij). Ook vanuit de taak-popup kun je een project maken.
- **Projectpagina** (`/projecten/<id>`): de naam is de titel (klik om te hernoemen), met de
  klant erboven als link; een stappenbalk Voorbereiding → Bezig → Wachten op goedkeuring →
  Afgerond (één klik, direct opgeslagen) met "Bezig sinds 12 okt (11 dagen)"; op één regel
  klant, deadline (met badge), voortgang en eigenaren, allemaal direct bewerkbaar; alle taken
  (afgeronde ingeklapt) met **+ Taak** (project al ingevuld, "voor wie" standaard jij); één
  notitieveld dat vanzelf opslaat; bestanden.
- **Statuskleuren** zijn overal gelijk (klanten.css): blauw = nog niet begonnen (lead,
  voorbereiding), groen = loopt (actief, bezig), oker = wacht op een ander, grijs = klaar;
  rood is alleen voor te laat. Er staat altijd een label bij de kleur.
- **Migratie 0025** (`supabase/UITVOEREN_0025.sql`, alleen kolommen): volgende stap,
  opvolgdatum en de soort van een klantnotitie. **Werkt ook vóór 0025**: de queries vallen
  terug op de kolommen van 0022, "volgende stap" en "opvolgen op" zijn dan verborgen (op de
  klantpagina van een lead staat een korte uitleg), statuswijzigingen komen niet in de
  tijdlijn en de dashboardkaart "Opvolgen" verschijnt niet; de API geeft bij opslaan een nette
  503 `kolom_ontbreekt`.
- **Migratie 0022** (stap 3, alleen toevoegend): `clients.email`, `clients.telefoon`,
  `clients.status` (standaard `actief`), tabel `client_notes`, `projects.deadline`, langere
  `projects.notitie` (5000), status `gepland`/`bezig`/`afgerond` (oude waarden worden
  omgezet: `actief` → `bezig`, `gearchiveerd` → `afgerond`) en tabel `project_eigenaren`
  (bestaande projecten krijgen hun maker als eigenaar). Zolang 0022 niet is uitgevoerd
  tonen `/klanten` en `/projecten` "nog niet ingericht"; de taak-popup en de facturen
  werken gewoon.
- **Dashboard**: kaart **Opvolgen** (alleen als er iets is: leads en klanten met een
  opvolgdatum van vandaag of eerder, max. 5, met de volgende stap) en kaart **Projecten** met tellers Voorbereiding · Bezig · Wachten · Afgerond
  (laatste 30 dagen) en hoeveel lopende projecten over de deadline zijn; elke teller opent die
  kolom op het bord.
- **Migratie 0023** (`supabase/UITVOEREN_0023.sql`): zie de tabel bij "Database inrichten".
  **Werkt ook vóór 0023**: de app leest 'gepland' als Voorbereiding en schrijft dan 'gepland'
  zodra de database 'voorbereiding' weigert; "Wachten op goedkeuring" geeft vóór 0023 een
  nette melding; "x dagen in deze status" en het 30-dagenfilter verschijnen pas na 0023
  (tot dan staan alle afgeronde projecten in de kolom).
- Tests: `node scripts/test-crm.mjs` (invoer, projectstatus- en opvolghulpjes, terugval vóór
  0025 en bronbewaking) en `node scripts/test-rls.mjs` (RLS van notities en eigenaren,
  omzetting van de status in 0022 en 0023, de status_sinds-trigger, 0025 en opnieuw uitvoeren).

## Boekhouding

De tab **Boekhouding** in de rail (`/boekhouding`) toont bovenaan de kerncijfers (saldo per
bank, resultaat dit jaar, de volgende btw-aangifte met deadline, openstaande posten en wat er
nog te doen is) en daaronder de twee tegels Facturen en Bonnetjes. Op elk scherm staat de
subnavigatie **Overzicht · Facturen · Bonnetjes & inkoopfacturen · Bank & boekingen ·
Btw-aangifte · Activa · Rapporten & jaarrekening · Instellingen**. De tab is ook actief op
`/facturen/…` en (via een redirect) `/uitgaven`. Uitleg voor de eigenaar én de boekhouder:
**`docs/BOEKHOUDING.md`**; zie ook "Boekhouding: bank, btw, activa en jaarrekening" hieronder.

- **Facturen** (`/facturen/…`): de facturentool, inhoudelijk ongewijzigd (zie "Facturen").
  Alleen de kop is nu die van Boekhouding. Op het keuzescherm: omzet en aantal facturen van
  dit jaar, open aanbetalingen, de laatste drie facturen (met wie ze maakte) en de knoppen
  *Nieuwe factuur* en *Nieuwe prijsopgave*.
- **Bonnetjes & inkoopfacturen** (`/boekhouding/bonnetjes`, voorheen `/uitgaven`): uploaden
  en terugvinden, zie hieronder. Op het keuzescherm: *Bonnetje uploaden* en de laatste vier
  uploads met wie ze uploadde.

Alles in Boekhouding is gedeeld met het hele team: wat de één maakt of uploadt, ziet de ander
meteen (na verversen; de pagina ververst ook vanzelf als je terugkomt).

### Boekhouding: bank, btw, activa en jaarrekening (migratie 0027)

De boekhouding boekt alles wat er op de rekening gebeurt in regels en leest de facturen en
bonnetjes **alleen** (de facturentool, PDF, nummering en berekeningen zijn ongewijzigd; de
rooktest controleert met een git-diff dat die code niet is aangeraakt). Onder de motorkap
dubbel boekhouden: elke bron wordt een sluitende journaalpost (`lib/boekhouding/kern/`).

- **Bank & boekingen** (`/boekhouding/bank`): snelle invoer (bank standaard RegioBank, om te
  zetten naar Revolut; datum, omschrijving, uitgave/inkomst, bedrag incl. btw, btw-tarief);
  voorbelasting of af te dragen btw en het kwartaal worden live berekend. Lijst met lopend
  saldo, filters en totalen; CSV-import (RegioBank, Revolut, of eigen kolomkeuze; dubbele
  regels worden herkend) en **Openstaand & afletteren** (betalingen koppelen aan facturen en
  bonnetjes zonder iets dubbel te tellen).
- **Btw-aangifte** (`/boekhouding/btw`): per kwartaal de rubrieken 1a–5c zoals op het formulier
  (hele euro's, in je voordeel), doorklik naar de posten, controles, *Markeer als ingediend*
  (vergrendelt het kwartaal; intrekken alleen de eigenaar) en PDF.
- **Activa** (`/boekhouding/activa`): lineair per maand, vrije termijn (snelkeuze 3/5 jaar),
  restwaarde, desinvestering; hint bij € 450 en waarschuwing onder 5 jaar (fiscaal 20%).
- **Rapporten & jaarrekening** (`/boekhouding/rapporten?jaar=&r=wv|balans|vennoten|proef|grootboek`):
  winst & verlies per kwartaal en t.o.v. vorig jaar, balans (begin/eind, sluit altijd),
  kapitaal per vennoot met winstverdeling, proefbalans en grootboekkaart; exports voor de
  boekhouder: jaarrapport (PDF), auditfile (XAF 3.2) en CSV's.
- **Jaarafsluiting** (`/boekhouding/rapporten/jaarafsluiting/<jaar>`): checklist (aangiften
  ingediend, niets te verwerken, banksaldo volgens afschrift per 31-12 = berekend, aandelen
  100%), daarna boekt de eigenaar (2FA) de afsluitpost (resultaat en privé naar kapitaal) en is
  het jaar vergrendeld. Heropenen alleen door de eigenaar.
- **Instellingen**: bedrijfsgegevens (KvK, btw-nummer, startdatum), bankrekeningen (standaard,
  beginsaldo, meer rekeningen), winstverdeling (alleen de eigenaar), eigen categorieën en het
  memoriaal (beginbalans, correcties; "Beginvermogen verdelen").

**Demo-modus.** Alleen als `BOEKHOUDING_DEMO=1` (nooit vanzelf), draait de boekhouding op voorbeeldgegevens in het geheugen van de server
(per teamlid, max. 4 uur, "Demo herstellen"), met de banner "Demo — voorbeeldgegevens, er wordt
niets opgeslagen". `lib/boekhouding/repo/demo.ts` importeert geen Supabase. Een andere fout bij
het bepalen van de modus geeft een foutmelding (fail closed), nooit stil de demo. Op Vercel kan
een demowijziging tussendoor verdwijnen (elke serverinstantie heeft een eigen geheugen).
Zolang `bk_instellingen` niet bestaat (0027 niet uitgevoerd) tonen de boekhoudschermen de melding
"De boekhouding is nog niet ingericht" (API: 503, code `niet_ingericht`), nooit voorbeeldgegevens.

**Uitrol 0027.** 1) Back-up maken (Beveiliging → Back-ups). 2) In de Supabase SQL Editor
`supabase/UITVOEREN_0027.sql` uitvoeren (één transactie, idempotent; eindigt met een
controletabel: elke regel "ok"). 3) De app werkt bij het volgende verzoek met de echte
tabellen (in plaats van de melding "nog niet ingericht"). 4) Instellingen invullen: startdatum, beginsaldi per bank, KvK/btw-nummer,
winstverdeling; daarna "Beginvermogen verdelen". `BOEKHOUDING_DEMO` niet zetten in productie.
0027 zit bewust niet in de grote SQL-bestanden (die eindigen met 0026).

**Afronding.** Bedragen in hele centen (integers); btw per regel, half weg van nul; het
btw-formulier in hele euro's (omzet en verschuldigd omlaag, voorbelasting omhoog); verdelen
(winst, afschrijving) exact met de grootste-restmethode.

**Tests.** `node scripts/test-boekhouding.mjs` (rekenregels, rapporten, exports, demo),
`node scripts/test-boekhouding-db.mjs` (0027 op PGlite: RLS, triggers, RPC's, vergrendeling)
en scenario D in `node scripts/test-rls.mjs` (anon, buitenstaanders, aal1 zien niets).

### Bonnetjes & inkoopfacturen

Uploaden en makkelijk terugvinden staat voorop; het is geen boekhoudpakket. **Leverancier,
datum en bedrag** zijn de drie vaste gegevens: Claude leest ze uit en vult ze in. Lukt dat
niet, dan vraagt de app je ze zelf in te vullen; de overige velden zijn optioneel. Op het dashboard: de knop **+ Bonnetje** en de kaart *Laatste
bonnetjes*; in mail: **Bij bonnetjes** naast een PDF- of fotobijlage.

- **Uploaden.** Sleep foto's/PDF's op de pagina, kies ze met **Kies bestanden** (sneltoets
  `n`), maak op de telefoon een **Foto maken** (camera), of plak een screenshot met `⌘V`.
  Meerdere tegelijk kan; elk bestand wordt een eigen upload en verschijnt meteen (met
  "Wordt uitgelezen…"). Een PDF krijgt de soort *inkoopfactuur*, een foto *bonnetje* (aan te
  passen). Foto's worden in de browser rechtop gezet (EXIF) en verkleind (max. 2400 px,
  een lange smalle bon tot 4000 px; JPEG). Uploads gaan via een signed upload-URL direct naar
  de privé-bucket `uitgaven` (buiten de 4,5 MB-limiet van Vercel om; max. 25 MB per bestand).
- **HEIC (iPhone-foto's).** Safari leest HEIC zelf; in Chrome/Firefox/Edge zet de browser de
  foto eerst om met `libheif-js` (wasm, pas geladen als het nodig is, "Foto omzetten…").
  Lukt dat niet, dan gaat het origineel en zet de server hem bij het uitlezen om
  (`lib/uitgaven/beeld.ts`, ook voor HEIC-bijlagen uit mail): de JPEG vervangt het origineel
  in de opslag, zodat elke browser hem toont. Onleesbaar bestand: een melding in gewone taal.
- **Automatisch uitlezen** (`lib/uitgaven/claude.ts`, model `claude-haiku-5-5`, gestructureerde
  JSON-uitvoer; blijft leverancier, datum of totaal leeg of onzeker, dan één tweede poging met
  `claude-sonnet-5-5`, zelfde schema; logregels `[uitgaven]` zeggen welk model wat vond, zonder
  bedragen). De leverancier wordt ook aan logo/huisstijl en bekende ketens herkend, het totaal
  is de regel Totaal/Te betalen/PIN (niet subtotaal of wisselgeld), datums in NL-notatie
  (24-10-26, 24 okt 2026). Een lange smalle bon gaat als geheel plus twee vergrote helften
  naar Claude. Velden: leverancier, datum, bedrag incl. btw, btw-bedrag (ook uit de
  btw-specificatie per tarief) en -tarief, valuta,
  factuurnummer, korte omschrijving, categorie en (als zichtbaar) betaalwijze. Het vult
  alleen lege velden; automatisch ingevulde velden krijgen een zandkleurige stip tot je ze
  aanpast. Bij een bekende leverancier gaat de laatst gebruikte categorie/betaalwijze voor.
  Zonder `ANTHROPIC_API_KEY`, bij een onleesbaar bestand of bij een fout blijft het een
  concept dat je zelf invult.
- **Leverancier, datum, bedrag: ontbreekt of onzeker.** De prompt vraagt de datum in ISO
  (`JJJJ-MM-DD`), het bedrag als totaal incl. btw in euro en de bedrijfsnaam zoals op de bon
  zonder rechtsvorm ("Albert Heijn", niet "Albert Heijn B.V."; de app haalt restjes ook
  zelf weg), en expliciet `null` bij twijfel in plaats van gokken. Per veld geeft Claude
  `zeker`/`onzeker` terug (`zekerheid` in het schema). Wat dan:
  - **ontbreekt** (null): het veld krijgt een rode rand en de tekst "Kon de datum niet lezen —
    vul hem zelf in", de gegevens klappen open, het eerste ontbrekende veld krijgt de focus,
    en in de lijst staat het bonnetje als **Aanvullen** tot alle drie er zijn. De
    upload-melding (ook bij **Als uitgave** uit mail) zegt het meteen.
  - **onzeker**: het veld is wel ingevuld maar krijgt een okerkleurige rand, "Controleer
    dit" met een knop **Klopt**, en in de lijst **Controleren**. Aanpassen of *Klopt* haalt
    de markering weg. Een bedrag in een andere valuta dan EUR is altijd "onzeker"; een
    bekende leverancier (eerder gebruikte schrijfwijze) geldt als zeker.
  - Opslag zonder migratie: onzekere velden staan als `onzeker:<veld>` in `expenses.ai_fields`.
    "Aanvullen"/"Controleren" is afgeleid (`aandachtVoor()` in `lib/uitgaven/model.ts`),
    naast de bestaande status concept/verwerkt.
- **Terugvinden.** Eén groot zoekveld (`/`) zoekt in het hele archief: leverancier,
  omschrijving, notitie, factuurnummer en bestandsnaam; een bedrag (`12,50`, `12.5`, `€12`)
  vindt ook het totaalbedrag. Filters als chips: periode (alles, een jaar, daarna een maand),
  soort (bonnetjes/inkoopfacturen) en geüpload door (iedereen, ik, een teamlid). Weergave als
  **galerij** (thumbnails per maand, signed URL's van 10 minuten) of **lijst**; de keuze wordt
  per browser onthouden. Max. 200 resultaten per zoekopdracht, nieuwste eerst.
- **Bekijken.** Klik op een upload: groot voorbeeld (foto of PDF via een signed URL van 5
  minuten), downloaden, een pagina toevoegen, verwijderen (met bevestiging; haalt ook de
  bestanden uit de opslag) en "Geüpload door … · datum". **Gegevens (optioneel)** is
  ingeklapt: soort, leverancier, omschrijving, datum, factuurnummer, bedrag en btw, klant en
  notitie (`⌘ Enter` = opslaan, `Esc` = sluiten). De database-kolommen `status`, `category` en
  `payment_method` blijven bestaan maar staan niet meer in de schermen.
- **Meer ▾ → Btw-overzicht per kwartaal** (`?tab=btw`). Per kwartaal de voorbelasting (btw op uitgaven, verlegd telt als 0)
  tegenover de btw op verstuurde facturen (alleen gelezen uit `invoices`: `vat_amount` per
  factuurdatum; aanbetaling en restfactuur zijn elk een eigen factuur, verlegd = 0; omzet =
  `revenue_subtotal` zoals het facturenoverzicht), met een **indicatie** te betalen/terug te
  vragen, en uitgaven per categorie. Geen fiscaal advies.
- **Meer ▾ → Exporteren voor de boekhouder** (per maand, kwartaal of jaar):
  CSV (puntkomma, Nederlandse decimalen, opent in Excel) en een ZIP met alle bonnetjes als
  `JJJJ-MM-DD_leverancier_bedrag.ext` plus de CSV. De ZIP gaat via de bucket
  `uitgaven-export` en een signed URL (5 min); boven ±45 MB in delen.
- **Code:** `lib/uitgaven/` (model en pure functies, repo, opslag, Claude, btw, export,
  client), `app/api/uitgaven/**`, `components/uitgaven/`, `app/(app)/uitgaven.css`.
  Tests zonder database/netwerk: `node scripts/test-uitgaven.mjs`; één echte Claude-aanroep
  met een gegenereerd testbonnetje: `ANTHROPIC_API_KEY=… node scripts/test-uitgaven.mjs --claude`.
  HEIC en foto's: `node scripts/test-bonnetje-heic.mjs` maakt een realistische Action-kassabon
  (puppeteer, scheef gefotografeerd, via macOS `sips` naar HEIC) en test de omzetting op de
  server en in headless Chrome; met `--claude` ook échte uitleesacties (Sonnet en Opus).

## Google Drive (Bestanden)

Eén gratis Google-account van Studio Levant (15 GB) is de gezamenlijke bestandsopslag. De
eigenaar koppelt het **één keer**; daarna ziet en gebruikt iedereen in het team de bestanden
via het dashboard. Teamleden hebben zelf **geen** Google-account of -toegang nodig.

**Eenmalig in Google Cloud** (ingelogd met het Google-account van Studio Levant):

1. [console.cloud.google.com](https://console.cloud.google.com) → nieuw project, bv.
   "Studio Levant backoffice".
2. *APIs & Services → Library* → **Google Drive API** → *Enable*.
3. *APIs & Services → OAuth consent screen* (Google Auth Platform): type **External**,
   app-naam "Studio Levant backoffice", support-e-mail; bij *Audience* het Google-account
   van Studio Levant als **test user** toevoegen. Bij *Data access* de scope
   `https://www.googleapis.com/auth/drive` toevoegen.
   *Let op:* zolang de app in "Testing" staat, verloopt de toestemming na **7 dagen** (dan
   vraagt Bestanden om "Drive opnieuw koppelen"). Zet de app daarom op **In production**
   ("Publish app"); voor één eigen account is geen Google-verificatie nodig, je klikt bij het
   koppelen eenmalig door de melding "Google heeft deze app niet geverifieerd".
4. *APIs & Services → Credentials → Create credentials → OAuth client ID*, type
   **Web application**. *Authorized redirect URIs* (exact zo):
   - `http://localhost:3000/api/drive/callback` (lokaal)
   - `https://<jouw domein>/api/drive/callback` (bv.
     `https://backoffice.studio-levant.nl/api/drive/callback`; gelijk aan
     `NEXT_PUBLIC_SITE_URL` + `/api/drive/callback`)
5. Kopieer *Client ID* en *Client secret* naar `GOOGLE_CLIENT_ID` en `GOOGLE_CLIENT_SECRET`
   in `.env.local` en in Vercel (Production en Preview), en deploy opnieuw.

**Sleutel.** Het refresh token wordt versleuteld opgeslagen (AES-256-GCM, dezelfde kluis als
de mailboxen, `lib/mail/kluis-kern.ts`, met een eigen AAD `drive-koppeling`). Standaard met
`MAIL_ENCRYPTION_KEY`; wil je de sleutels scheiden, zet dan `DRIVE_ENCRYPTION_KEY` (staat die
er, dan wordt alleen die gebruikt). Een andere sleutel = Drive opnieuw koppelen.

**Koppelen.** Voer eerst `supabase/UITVOEREN_0024.sql` uit. Ga als **eigenaar** naar
**Bestanden** → *Google Drive koppelen* → log in met het Google-account van Studio Levant →
geef toegang tot "alle bestanden in Google Drive". De volledige `drive`-scope is bewust: zo
zie je in het dashboard ook bestanden die iemand rechtstreeks in Drive zet. Terug in
Bestanden staat de map klaar. Onderaan Bestanden staan het gekoppelde account,
**Bestaande facturen, prijsopgaven en bonnetjes naar Drive kopiëren** (veilig om vaker te
gebruiken: wat er al staat wordt overgeslagen) en **Ontkoppelen** (trekt de toestemming in;
de bestanden in Drive blijven staan). Een lid ziet alleen uitleg, geen knoppen.

- Beveiliging: `state` is een willekeurige nonce die ook in een ondertekende (HMAC),
  httpOnly-cookie van 10 minuten staat, samen met het user-id en de redirect-URI
  (`lib/drive/state.ts`); de callback controleert die en of je eigenaar bent. Redirect-URI:
  `${NEXT_PUBLIC_SITE_URL of localhost}/api/drive/callback`.
- Het access token blijft in het geheugen van de server tot vlak voor het verlopen. Trekt
  iemand de toegang in (of verloopt die), dan toont Bestanden "Drive opnieuw koppelen".
- Alle Drive-aanroepen gaan rechtstreeks via `fetch` naar de Drive REST API v3
  (`lib/drive/kern.ts`), zonder extra dependency.

**Mappenstructuur** (wordt vanzelf aangemaakt; een map die al bestaat wordt hergebruikt):

```
Studio Levant/
  Boekhouding/
    Facturen/<jaar>/       automatisch: elke nieuwe of bijgewerkte factuur (PDF, naam = download)
    Prijsopgaven/<jaar>/   automatisch: elke prijsopgave
    Bonnetjes/<jaar>/      automatisch: elk bonnetje of inkoopfactuur, na het uitlezen ("JJJJ-MM-DD_leverancier_bedrag.ext")
  Klanten/
    <klantnaam>/           blok "Bestanden" op de klantpagina
      <projectnaam>/       blok "Bestanden" op de projectpagina (zonder klant: Klanten/Zonder klant/…)
  Algemeen/
```

- Map-id's staan in `drive_mappen`, per rootmap. Een klant of project hernoemen (of een
  project bij een andere klant zetten) hernoemt/verplaatst de map in Drive mee (na het
  opslaan, best effort; anders bij het volgende gebruik). De map van een klant/project
  ontstaat pas bij de eerste upload (of met "Map nu aanmaken").
- **Automatisch naar Drive:** na het aanmaken of bewerken van een factuur (ook een
  restfactuur) of prijsopgave, en na het uploaden van een bonnetje (ook "uit mail"), plant de
  route met `next/server` `after()` een kopie, **ná** het antwoord. De factuurflow wacht er
  nooit op en kan er niet door mislukken; zonder koppeling gebeurt er niets. De
  facturenlogica (`lib/invoice`) is niet aangepast. `drive_kopieen` onthoudt per bron welk
  PDF-pad er staat: een bewerkte factuur vervangt de inhoud van hetzelfde Drive-bestand.
  Naam in Drive: de naam van de download, met het factuur-/offertenummer ervoor als het er
  nog niet in staat (`2026-014 Website.pdf`); jaar = factuurdatum (Europe/Amsterdam). Lege
  `drive_mappen` (net gekoppeld) is geen probleem: Boekhouding/Facturen/<jaar> wordt bij de
  eerste kopie gezocht of aangemaakt en onthouden.
- **Controleren zonder factuur te maken:** Bestanden → **Test Drive-koppeling** (alleen de
  eigenaar, `POST /api/drive/diagnose`). Controleert de server-instellingen, de koppeling
  (token verversen, account, opslag), de hoofdmap en de vaste mappen
  (Boekhouding/Facturen|Prijsopgaven|Bonnetjes/<dit jaar>, Klanten, Algemeen; ontbrekende
  worden aangemaakt) en toont per stap OK of de fout met de oorzaak van Google, plus of de
  laatste factuur al in Drive staat. Er wordt niets geüpload.
- **Logs (Vercel → Logs, zoek op `[drive]`):** per kopie `[drive] kopie factuur <id>: gestart`
  en daarna `gekopieerd → Boekhouding/Facturen/2026/<naam>`, `overgeslagen, …` (niet
  gekoppeld) of `MISLUKT na … s, <code>: <melding> (<oorzaak van Google>)`. Een startregel
  zonder eindregel betekent dat de functie stopte (maxDuration 60 s van de factuurroutes,
  inclusief het maken van de PDF); na 40 s volgt een waarschuwing. Een verlopen toestemming
  (Google-app in "Testing": na 7 dagen `invalid_grant`) staat er als `opnieuw_koppelen`.
- Een bonnetje gaat naar Drive nadat het uitlezen klaar is, als
  `JJJJ-MM-DD_leverancier_bedrag.ext` in de map van het jaar van de bon (zoals de ZIP-export).
  Pas je daarna datum, leverancier of bedrag aan (of vul je ze zelf in), dan wordt het
  Drive-bestand hernoemd en zo nodig naar de juiste jaarmap verplaatst. Is er nog geen
  datum, dan de uploaddatum en de bestandsnaam. Een extra bestand bij een bestaande uitgave
  gaat meteen. Alles na het antwoord en best effort (`naDriveUitgave` in
  `lib/drive/kopieen.ts`).
- **Uploaden** gaat niet via de server (Vercel laat maximaal 4,5 MB per verzoek door): de
  server maakt bij Google een *resumable upload-sessie* voor precies dat ene bestand in die
  map, en de browser zet het bestand daar rechtstreeks neer (met voortgang). Daarna legt de
  server vast wie het uploadde (`drive_bestanden`: "door <naam>"). Max. 5 GB per bestand.
- **Bekijken en downloaden** gaat via een proxy-route met de teamcheck
  (`/api/drive/bestanden/<id>/inhoud`), zodat niemand een Google-account nodig heeft.
  Inline alleen afbeeldingen en PDF (Google Docs/Sheets/Slides als PDF); al het andere,
  ook SVG/HTML, als download. "Open in Google Drive" werkt alleen voor wie met het
  Google-account van Studio Levant is ingelogd.
- **Alleen binnen "Studio Levant":** elke route die een bestand- of map-id krijgt, loopt de
  parents-keten na tot de rootmap; iets daarbuiten bestaat voor het dashboard niet. Zoeken
  gebeurt met een Drive-zoekopdracht en toont alleen wat binnen de rootmap ligt. De vaste
  mappen (root, Boekhouding, …) kun je niet hernoemen of verwijderen; verwijderen gaat
  altijd naar de prullenbak van Drive (30 dagen terug te halen).
- **Vóór 0024 of zonder env-vars** tonen Bestanden en de blokken een nette melding (welke
  variabelen ontbreken, of welk SQL-bestand nog moet); facturen en bonnetjes werken gewoon.

## Social media management

Module Social (`/social`) vervangt de oude carrousel-generator (die is helemaal verwijderd;
de oude tabellen `social_projects`… en bucket `social-assets` uit 0014–0017 blijven alleen
staan voor de back-up). Kanalen in deze versie: **Instagram** (zakelijk of maker-account dat
aan een Facebookpagina hangt) en **Facebookpagina's**, via de Graph API van Meta (v27.0).
LinkedIn en TikTok komen later.

**Wat het doet**
- **Overzicht** (`/social`): alle posts in een lijst ("Komt eraan", "Concepten zonder datum",
  "Geplaatst en eerder") of als maandkalender, met filters op kanaal, status en maand. Ook
  posts die buiten het dashboard op Instagram/Facebook zijn geplaatst verschijnen (bron
  "extern"). Geplaatste posts tonen bereik, likes, reacties en opslagen; mislukte posts de
  fout met "Opnieuw proberen".
- **Editor** (`/social/nieuw`, `/social/<id>`): kanalen, soort (foto, carrousel, reel of
  tekst; tekst alleen Facebook), media (slepen, volgorde, alt-tekst; PNG/WebP worden JPEG
  voor Instagram; video's gaan rechtstreeks naar Supabase Storage via een signed upload-URL),
  caption (max. 2200 tekens), hashtags (max. 30, onder de caption of in de eerste reactie),
  eerste reactie, personen taggen, collab-accounts, locatie, een eigen tekst per kanaal en
  datum + tijd in Nederlandse tijd (bv. donderdag 26 november 19:30). De media worden vooraf
  gecontroleerd op de eisen van Meta (beeldverhouding, afmetingen, duur). Rechts een live
  voorbeeld. Knoppen: concept opslaan, inplannen, nu plaatsen, inplanning annuleren.
- **Analytics** (`/social/analytics`): 7/30/90 dagen, tegels (bereik, weergaven, likes,
  reacties, opslagen, nieuwe volgers), volgersverloop, top-posts en gemiddelden per soort,
  weekdag en dagdeel.
- **Koppelingen** (`/social/koppelingen`): Meta koppelen, ontkoppelen, nu synchroniseren.
- **Dashboard**: kaart "Social" met de eerstvolgende posts, concepten en mislukte posts.

Code: `lib/social/kern.ts` (pure regels: validatie, media-eisen, tijdzone, herkansingen;
getest in `scripts/test-social.mjs`), `lib/social/posts.ts` en `lib/social/media.ts` (API),
`lib/social/meta/` (Graph-client, login, foutvertaling; `scripts/test-social-meta.mjs`),
`lib/social/koppeling.ts` (versleutelde tokens), `lib/social/plaatsen.ts` (plaatsen + cron),
`lib/social/sync.ts` (externe posts en cijfers), schermen in `components/social/`.
Zonder Meta-instellingen werkt de rest van Social gewoon (posts maken en inplannen), alleen
het plaatsen en de cijfers niet. Vóór migratie 0041 tonen alle schermen een melding.

**0. Database** (één keer)

1. Voer `supabase/UITVOEREN_0041.sql` uit in de SQL Editor van Supabase (alle regels `ok`).
   Daarna `supabase/UITVOEREN_0042.sql` (eigen titel per post; alle regels `ok`).
   Daarna `supabase/UITVOEREN_0043.sql` (beeld van geplaatste posts uit Meta; alle regels `ok`).
   Daarna `supabase/UITVOEREN_0044.sql` (posts verbergen in het overzicht; alle regels `ok`).
   Daarna `supabase/UITVOEREN_0045.sql` (Facebook-posts bij Facebook zelf inplannen; alle regels `ok`).
2. Daarna `supabase/UITVOEREN_0041_cron.sql`, zie stap 3 hieronder.

**Omgevingsvariabelen** (Vercel Production + Preview en `.env.local`; zie ook de tabel bij
"Omgevingsvariabelen"): `META_APP_ID` en `META_APP_SECRET` (verplicht om te plaatsen),
`META_CONFIG_ID` (aanbevolen), `META_GRAPH_VERSION` (optioneel), `SOCIAL_ENCRYPTION_KEY`
(optioneel; leeg = `MAIL_ENCRYPTION_KEY`) en `CRON_SECRET` (bestaat al; ook nodig voor de
5-minuten-planner).

**1. De Meta-app** (één keer, door de eigenaar)

1. Ga naar [developers.facebook.com](https://developers.facebook.com/apps) → **Create app**.
   Kies het type **Business** en koppel de app aan het Business Portfolio van Studio Levant.
2. Voeg de producten **Facebook Login for Business** en **Instagram** (API setup with
   Facebook login) toe.
3. Facebook Login for Business → **Settings** → *Valid OAuth Redirect URIs*:
   `https://<jouw domein>/api/social/meta/callback` en voor lokaal
   `http://localhost:3000/api/social/meta/callback` (exact, zonder `/` erachter).
   Zet *Use Strict Mode for redirect URIs* aan.
4. Facebook Login for Business → **Configurations** → **Create configuration**: tokentype
   **User access token**, en vink deze permissies aan (ook de assets: alle pagina's en
   Instagram-accounts die je wilt gebruiken). Het id van de configuratie is `META_CONFIG_ID`.

   | Permissie | Waarvoor |
   |---|---|
   | `pages_show_list` | je pagina's en de Instagram-accounts eraan tonen |
   | `pages_read_engagement` | pagina-gegevens en posts lezen (ook nodig voor Instagram) |
   | `pages_manage_posts` | op de Facebookpagina plaatsen |
   | `read_insights` | cijfers van de pagina en de posts |
   | `business_management` | pagina's die in een Business Portfolio staan |
   | `instagram_basic` | het Instagram-account en zijn posts lezen |
   | `instagram_content_publish` | op Instagram plaatsen |
   | `instagram_manage_comments` | de eerste reactie onder een Instagrampost |
   | `instagram_manage_insights` | cijfers van Instagram (weergaven, bereik) |

   Elke permissie moet in de app bij een use case op **Ready for testing** staan
   (Gebruiksscenario's → Instagram API / Pagina → Permissions and features → "Add"), anders
   weigert Meta het inlogscherm ("Invalid Scopes"). Neem de varianten **zonder** `business`
   (`instagram_business_…` hoort bij een andere login). `pages_manage_engagement` wordt niet
   gevraagd (trekt `pages_read_user_content` mee); de eerste reactie op Facebook geeft dan een
   waarschuwing.

5. App settings → **Basic**: kopieer *App ID* (`META_APP_ID`) en *App secret*
   (`META_APP_SECRET`). Vul een privacybeleid-URL in. Zet onder **Advanced** *Require App
   Secret* aan (de server stuurt altijd een `appsecret_proof` mee).
6. Gebruik je alleen de eigen accounts van Studio Levant, dan is **Standard access**
   genoeg en is App Review niet nodig: wie koppelt moet wel een rol op de app hebben (App
   roles → Administrator/Developer) en op de pagina inhoud mogen maken (Facebook-toegang
   "Inhoud" of volledige controle). Zet de app daarna op **Live**.
7. Zet de variabelen in Vercel (Production en Preview) en in `.env.local`, en deploy
   opnieuw. Het token wordt versleuteld met `SOCIAL_ENCRYPTION_KEY` (leeg = `MAIL_ENCRYPTION_KEY`).

**2. Koppelen** (in de app): Social → Koppelingen → *Koppelen met Meta*. Je logt in bij
Facebook, kiest de pagina's (en Instagram-accounts) en komt terug met
`?gekoppeld=<aantal>`. Per pagina wordt een Facebook-account opgeslagen, en als er een
Instagram-account aan hangt ook dat. Alleen de page tokens worden bewaard, versleuteld
(AES-256-GCM, gebonden aan platform + id), nooit in de browser of in logs. Opnieuw koppelen
ververst de tokens. Foutcodes in `?fout=`: `niet_ingericht`, `site_url`, `geweigerd`,
`ongeldig`, `scope`, `geen_paginas`, `geen_rechten`, `tabel_ontbreekt`, `meta`, `fout`.

Ontkoppelen (prullenbak bij het account) wist het token en zet het account uit; geplaatste
posts en cijfers blijven. Ook de toegang bij Meta intrekken: Facebook → Instellingen →
Bedrijfsintegraties → de app verwijderen.

Een page token verloopt niet, maar Meta vraagt na 90 dagen zonder login opnieuw om
toestemming ("data access"). De sync controleert elk token (`debug_token`) en zet bij het
account `verloopt_binnenkort` (7 dagen vooraf) of `opnieuw_koppelen`; het scherm toont dat.

**3. Stipt op tijd: bij Facebook zelf, en pg_cron** (één keer, na `UITVOEREN_0041.sql`)

Facebook-posts (tekst, foto, meerdere foto's) worden bij het inplannen meteen bij Facebook
zelf ingepland (`published=false` + `scheduled_publish_time`, `lib/social/fb-planning.ts`,
migratie 0045). Ze staan dus tot op de seconde op tijd online, ook als de planner stilligt.
Dat kan als het tijdstip 10 minuten tot 74 dagen vooruit ligt; wijzigen, annuleren,
verwijderen en "Nu plaatsen" trekken de versie bij Facebook in (en plannen zo nodig opnieuw in).
Na het tijdstip bevestigt de planner (of het openen van de lijst) dat hij er staat en slaat de
link op. In Meta Business Suite zie je ze bij Geplande posts.

Instagram kan dit via de API niet (alleen "nu plaatsen"), net als Facebook-reels. Die plaatst
de planner. Vercel Hobby draait een cron maar één keer per dag; daarom kijkt Supabase zelf
elke minuut in de database of er werk is (`sl_social_planner_nodig()`: een post of herkansing
aan de beurt, een Facebook-post om te bevestigen, een reel om voor te bereiden, een
onderbroken run of een sync die 6 uur oud is). Alleen dan roept hij `GET /api/cron/social`
aan (met `Authorization: Bearer <CRON_SECRET>`), dus een paar tientallen keer per dag in plaats
van 1.440 keer. Opnieuw uitvoeren mag met de placeholders: het secret en adres in Vault blijven
dan staan.

1. Open `supabase/UITVOEREN_0041_cron.sql`, vervang `PLAATS_HIER_JE_CRON_SECRET` door de
   waarde van `CRON_SECRET` en `https://JOUW-DOMEIN` door het adres van de backoffice.
2. Plak het in de **SQL Editor** van Supabase en voer het uit (alle regels "ok"). Het secret
   en het adres staan daarna versleuteld in **Vault**; sla het ingevulde bestand niet op in git.
3. Zodra er werk is (`select public.sl_social_planner_nodig();` geeft `true`), binnen een
   minuut: `select status_code, left(content::text, 200) from net._http_response
   order by created desc limit 5;` moet `200` en `"ok":true` geven.

Elke run (`lib/social/plaatsen.ts`, `verwerkSocialCron`):
- ruimt onderbroken runs op (een post die >15 min op "bezig" staat wordt "mislukt" met de
  vraag te controleren of hij al online staat: nooit blind opnieuw, dubbel plaatsen is erger);
- maakt voor reels die binnen 15 minuten moeten de container al aan (Instagram) of laat de
  video al uploaden (Facebook), zodat Meta hem op tijd verwerkt heeft;
- plaatst alles waarvan het tijdstip is aangebroken (een run die net vóór het tijdstip
  begint, neemt hem al mee; hooguit 5 seconden te vroeg) en kanalen waarvan de herkansing aan
  de beurt is. Een Instagram-post van 19:30 staat er dus rond 19:30–19:31 (een reel soms een
  paar minuten later). Kanalen die bij Facebook zelf zijn ingepland slaat hij over; die worden
  alleen bevestigd;
- haalt eens per 6 uur per account de posts (ook die buiten het dashboard zijn geplaatst,
  als bron "extern") en de cijfers op, en controleert de tokens.

Nooit dubbel: een post én elk kanaal worden geclaimd met een conditionele update (alleen als
de status nog "ingepland" was). Mislukt een kanaal, dan krijgt het een Nederlandse melding
en een herkansing na 5, 15 en 60 minuten; fouten die een herkansing niet oplost (bestand
voldoet niet, toegang ingetrokken) gaan direct naar "mislukt". Een post die meer dan 12 uur
over tijd is (de planner lag stil), wordt niet meer vanzelf geplaatst. Lukt alleen de eerste
reactie niet, dan staat de post er wel en zegt de melding dat je de reactie zelf plaatst.

Limieten van Meta: Instagram 100 posts per 24 uur via de API, Facebook-reels 30 per pagina
per 24 uur. Cijfers: Meta heeft "impressions" vervangen door "views" (weergaven); bereik,
likes, reacties, opslagen, gedeeld en (reels) kijktijd worden per post per dag bewaard.

## Back-ups en keep-alive (migratie 0026)

**Wat er automatisch gebeurt**
- **Keep-alive.** Elke nacht om 03:00 UTC roept Vercel Cron `/api/cron/dagelijks` aan. Die route schrijft eerst een kleine heartbeat-rij, zodat het gratis Supabase-project nooit pauzeert (dat gebeurt na 7 dagen zonder activiteit). Vóór migratie 0026 doet hij een kleine leesquery.
- **Tweede vangnet.** Een GitHub Actions-workflow (`.github/workflows/keepalive.yml`) roept dezelfde route elke 3 dagen aan.
- **Database-back-up.** Eens per 3 dagen maakt dezelfde nachtelijke taak een volledige export van alle eigen tabellen, plus de gebruikers (zonder wachtwoorden) en een overzicht van de storage-bestanden. De export wordt met AES-256-GCM versleuteld (`BACKUP_ENCRYPTION_KEY`) en komt in Google Drive onder `Studio Levant/Back-ups/<jaar>/<datum>.slbak`. Is de laatste geslaagde back-up nog geen 3 dagen oud, dan wordt hij overgeslagen (de keep-alive draait wel elke nacht).
- **Bewaren.** Alleen de nieuwste 3 back-ups blijven staan; komt er een nieuwe bij, dan gaat de oudste naar de prullenbak van Drive (die leegt zichzelf na 30 dagen).
- **Bestanden.** Facturen-PDF's, bonnetjes, social-assets en social-media (de foto's en video's van Social) gaan eens per 3 dagen via `/api/cron/bestanden` naar Drive (04:30 UTC). Alleen nieuwe en gewijzigde bestanden worden gekopieerd, elk apart versleuteld, naar `Studio Levant/Back-ups/Bestanden/<bucket>/`. Een ronde die niet in één keer af komt, gaat de volgende ronde verder.

- **Alleen voor de eigenaar.** De map `Back-ups` (en alles eronder) is onbereikbaar via de Drive-module van de app (`lib/drive/mappen.ts` › `backupIds`): niet zichtbaar in de root, niet te zoeken, downloaden, hernoemen, verwijderen of te vullen (`buiten_root`). In Drive zelf (account van Daniel) staat hij gewoon.

**Status en knoppen.** Op `/beveiliging` › Back-ups (alleen de eigenaar, met 2FA-sessie) zie je:
- de laatste back-up, de laatste bestandensync en de laatste heartbeat;
- de laatste 20 runs;
- de knoppen "Nu back-up maken", "Bestanden nu bijwerken" en "Download laatste (versleuteld)".

Is de laatste back-up mislukt, de laatste geslaagde ouder dan 2 dagen of de heartbeat ouder dan 3 dagen, dan ziet de eigenaar dat op het dashboard.

**Inrichten (eenmalig)**
1. Maak twee geheimen aan met `openssl rand -base64 32`. Zet ze in Vercel (Production) als `BACKUP_ENCRYPTION_KEY` en `CRON_SECRET`, en bewaar ze ook in je wachtwoordmanager. Zonder `BACKUP_ENCRYPTION_KEY` zijn de back-ups onbruikbaar.
2. Zet in GitHub (Settings › Secrets and variables › Actions) twee secrets:
   - `SL_CRON_URL`: `https://sl-dashboard-delta.vercel.app`
   - `SL_CRON_SECRET`: dezelfde waarde als `CRON_SECRET`
3. Deploy opnieuw en voer `supabase/UITVOEREN_0026.sql` uit.
4. Klik op `/beveiliging` op "Nu back-up maken". Controleer daarna lokaal:
   `node --env-file=.env.local scripts/backup-controleren.mjs --drive`
5. Draai de workflow één keer handmatig: Actions › Keep-alive › Run workflow.

Let op: GitHub zet geplande workflows uit na 60 dagen zonder activiteit in de repository. Vercel Cron is daarom de hoofdroute.

**Controleren en terugzetten**
- **Controleren.** `node --env-file=.env.local scripts/backup-controleren.mjs --drive` ontsleutelt de nieuwste back-up en controleert hem; het script print alleen tellingen. Met `--bestand x.slbak` controleer je een gedownload bestand; dat werkt alleen met `BACKUP_ENCRYPTION_KEY`.
- **Droog terugzetten.** `node --env-file=.env.local scripts/backup-herstellen.mjs --bestand x.slbak` is standaard droog: het toont per tabel wat nieuw, gewijzigd en ontbrekend is ten opzichte van de huidige database.
- **Echt terugzetten.** Voeg `--schrijven` toe. Het script maakt dan eerst een versleutelde veiligheidskopie van de huidige stand en vraagt je `HERSTEL <project>` te typen.
- **Extra opties.**
  - `--tabellen a,b`: alleen deze tabellen
  - `--gebruikers`: ontbrekende accounts aanmaken, zonder wachtwoord
  - `--bestanden <map met .slenc>`: storage-bestanden terugzetten
  - `--ook-verwijderen`: rijen die niet in de back-up staan verwijderen
  - `--ander-project`: een back-up van een ander Supabase-project terugzetten

## Mail per gebruiker (Account & mail)

### Meerdere inboxen (migratie 0026)

Je kunt **meerdere inboxen** koppelen (max. 10). In Mail staan ze links onder elkaar, elk met
een eigen kleur, naam en adres, een eigen teller en eigen mappen (openklappen). Bovenaan staat
**Alle inboxen**: de inbox van alle inboxen samen, op datum, met per bericht een kleurstreep
en de naam van de inbox. Bij beantwoorden staat **Van** op de inbox waar het bericht binnenkwam;
bij een nieuwe mail op de inbox die je bekijkt (anders de laatst gebruikte). De rail-badge en
de inbox op het dashboard tellen alle inboxen op.

- **Koppelen**: Account & mail → *Inboxen* → **+ Inbox koppelen**: e-mailadres + wachtwoord
  (servers worden herkend), een naam ("Info") en een kleur. Hetzelfde adres opnieuw koppelen
  werkt de bestaande inbox bij (bv. nieuw wachtwoord).
- **Gedeelde inbox** (bv. `info@studio-levant.nl`): zet hem op **Hele team**. Alle actieve
  teamleden zien hem dan in Mail en kunnen er vanaf mailen; op *Alleen ik* ziet alleen jij
  hem. Het wachtwoord blijft versleuteld op de server; anderen krijgen nooit wachtwoord of
  servers te zien. Wordt de koppelaar gedeactiveerd, dan verdwijnt zijn gedeelde inbox voor
  iedereen. Een adres dat een ander al met het team deelt, kun je niet nog eens koppelen.
- Wie welke inbox ziet, bepaalt de server (`lib/mail/zichtbaarheid.ts`, `lib/mail/mailboxen.ts`);
  elke mail-API krijgt `?mb=<inbox>` en geeft 404 bij een inbox die je niet mag zien.
- Tabel `mailboxen` (0026): RLS aan, géén policies, geen rechten voor `anon`/`authenticated`.
  Wachtwoord: AES-256-GCM met `MAIL_ENCRYPTION_KEY` en het user-id van de koppelaar als AAD
  (zo blijven bestaande koppelingen geldig: 0026 zet `user_mailboxes` één keer over).
- **Vóór 0026** werkt alles zoals eerder: één eigen inbox (`user_mailboxes`), of anders (alleen
  voor Daniel) de standaard-mailbox uit de env. Na 0026 staat die standaard-mailbox als extra
  inbox naast je eigen inboxen (tenzij je hetzelfde adres zelf hebt gekoppeld).
- Elke verbinding met een mailserver gaat via een gecontroleerd openbaar IP-adres (ook na het
  koppelen: geen DNS-rebinding naar interne adressen; `lib/mail/dns.ts`).

### Welke inboxen je ziet

Welke inboxen de app voor je gebruikt (`lib/mail/mailboxen.ts`):

1. **Je eigen mailbox**, gekoppeld met één knop: alleen e-mailadres + wachtwoord, in de
   welkomstflow, op `/mail`, in de inbox-kaart van het dashboard of op **Account & mail**
   (`/account`). De server kiest servers en poorten uit het adres (`lib/mail/providers.ts`):
   `@studio-levant.nl` → Private Email; Gmail en iCloud (met app-wachtwoord); Outlook/Hotmail
   wordt netjes geweigerd (alleen wachtwoord kan daar niet meer); een onbekend domein met een
   MX bij `privateemail.com` → Private Email; anders vul je zelf de servers in (*Andere
   provider?*). **Koppelen** logt eerst echt in met IMAP en SMTP; pas als dat lukt wordt het
   wachtwoord opgeslagen. Handtekening en afzendernaam (standaard je naam) pas je aan op
   `/account`; bij `@studio-levant.nl` ligt de afzendernaam vast ("Info - Studio Levant"). *Ontkoppelen* verwijdert het record (en het wachtwoord).
2. Anders, voor precies één account: hetzelfde adres als `MAIL_USER`, anders het account uit
   `MAIL_ENV_USER_ID`, anders de **oudste** actieve eigenaar (Daniel): de standaard-mailbox
   uit de omgevingsvariabelen (zie hieronder). Een tweede eigenaar krijgt hem nooit.
3. Anders: "niet gekoppeld", met meteen het koppelformulier. Een gewoon teamlid (`lid`) valt
   nooit terug op de standaard-mailbox (getest in `scripts/test-account.mjs`).
4. Daarnaast (0026): de inboxen die een ander actief teamlid op *Hele team* heeft gezet.

**Zo is het beveiligd.**
- Het wachtwoord staat versleuteld in `user_mailboxes.wachtwoord_enc` (migratie 0021):
  AES-256-GCM met de server-sleutel `MAIL_ENCRYPTION_KEY`, een nieuwe willekeurige IV per keer
  en het user-id als AAD (een gekopieerde ciphertext werkt niet bij een ander account). Het
  wachtwoord komt nooit terug naar de browser: het veld is alleen-schrijven ("•••••••• (opgeslagen)";
  leeg laten = behouden). Leeg laten mag alleen als adres, servers én poorten gelijk blijven;
  wijzig je daar iets, dan moet het wachtwoord opnieuw (anders zou een gestolen sessie het
  bewaarde wachtwoord naar een andere server kunnen laten sturen).
- De tabel heeft RLS aan en géén policies, en `anon`/`authenticated` hebben er geen rechten op:
  alleen de server leest hem (service-role, altijd met het eigen user-id).
- Servers worden eerst opgezocht; interne adressen (loopback, privé-netwerk, link-local,
  cloud-metadata) worden geweigerd en de test verbindt met het gecontroleerde adres. Alleen
  poorten 993/143 (IMAP, 143 alleen met STARTTLS) en 465/587 (SMTP). Max. 5 pogingen per 10
  minuten per gebruiker.
- De korte mailcache in de browser (badge, dashboard) heeft een sleutel per gebruiker en
  wordt geleegd bij uitloggen.

**Sleutel instellen** (eenmalig, eigenaar): `openssl rand -base64 32`, en de uitkomst als
`MAIL_ENCRYPTION_KEY` in Vercel (Production en Preview) en in `.env.local`; daarna opnieuw
deployen. Zonder sleutel staat koppelen uit (de pagina zegt dat). Verander je de sleutel,
dan zijn de opgeslagen wachtwoorden onleesbaar: iedereen ziet dan op `/account` "vul het
opnieuw in". (`sleutel_versie` is er voor een latere rotatie.)

## Mail koppelen (Namecheap Private Email)

De standaard-mailbox hieronder (env) is die van Daniel en is alleen bruikbaar voor één
account: hetzelfde adres als `MAIL_USER`, anders `MAIL_ENV_USER_ID`, anders de oudste
eigenaar, en alleen zolang die geen eigen mailbox heeft gekoppeld. Andere teamleden koppelen hun eigen mailbox via
`/account` (zie hierboven).

De inbox van studio-levant.nl staat op `/mail` en als widget op het dashboard; de rail toont
het aantal ongelezen mails. Lezen, zoeken, markeren, archiveren, verwijderen (naar de
prullenbak, nooit definitief), bijlagen downloaden, beantwoorden (met juiste threading),
allen beantwoorden, doorsturen (met de originele bijlagen) en nieuwe mail met bijlagen
(samen max. 4 MB). Vanuit een mail maak je met één klik (of `t`) een taak "Reageren: …"
voor vandaag.

**Koppelen.** Zet in Vercel (en lokaal in `.env.local`), en deploy daarna opnieuw:

| Variabele | Waarde voor Private Email |
|---|---|
| `MAIL_USER` | `info@studio-levant.nl` (het volledige adres) |
| `MAIL_PASSWORD` | het wachtwoord van die mailbox |
| `MAIL_IMAP_HOST` / `MAIL_IMAP_PORT` | `mail.privateemail.com` / `993` (SSL) — standaardwaarden, mag leeg |
| `MAIL_SMTP_HOST` / `MAIL_SMTP_PORT` | `mail.privateemail.com` / `465` (SSL) — standaardwaarden, mag leeg |
| `MAIL_FROM_NAME` | bv. `Studio Levant` |
| `MAIL_HANDTEKENING` | optioneel, bv. `Met vriendelijke groet,\nDaniel\nStudio Levant` |

Zonder `MAIL_USER`/`MAIL_PASSWORD` (en zonder eigen mailbox) tonen `/mail` en het dashboard
een nette uitleg met een link naar `/account`; er komt geen foutmelding. Het wachtwoord
blijft op de server.

**Hoe het werkt.**
- Elke API-route opent één IMAP-sessie en logt daarna uit (geen open verbindingen; past bij
  Vercel). `lib/mail/` bevat de verbinding (`imap.ts`), mappen (`mappen.ts`), berichten
  (`berichten.ts`), sanering (`saneren.ts`), verzenden (`smtp.ts`) en grote bijlagen
  (`opslag.ts`).
- Een bericht wordt met PEEK opgehaald; de app zet het pas op gelezen als het even open
  staat (of nooit, na "Ongelezen").
- Verzonden mail wordt via IMAP `APPEND` in Verzonden bewaard (SMTP doet dat niet zelf).
- **Veilig tonen:** de HTML wordt op de server gesaneerd (geen scripts, iframes, formulieren,
  `on*`-attributen of `javascript:`-links) en daarna getoond in een iframe met `sandbox`
  zonder scripts en zonder same-origin, plus een CSP die alleen inline stijlen en
  `data:`-afbeeldingen toestaat. Externe afbeeldingen (tracking-pixels) laden pas na
  "Tonen". Bijlagen worden altijd als download geserveerd (`nosniff`, HTML/SVG als
  `application/octet-stream`).
- Bijlagen groter dan 4 MB (Vercel-limiet) gaan via de privé-bucket `mail-tmp`
  (migratie `0019_mail_opslag.sql`) en een signed URL van 60 s.
- Sneltoetsen op `/mail`: `j`/`k`, `r`, `a`, `f`, `e`, `#`, `u`, `s`, `t`, `c`, `/`, `⌘ Enter`.

## Facturen

De facturentool werkt precies zoals altijd, alleen onder `/facturen` en binnen de shell.
Oude adressen blijven werken via tijdelijke redirects in `next.config.ts`: `/nieuwe-factuur`,
`/prijsopgaven/…` en `/?jaar=…` gaan naar dezelfde pagina onder `/facturen`. `/klanten/…` is
sinds Klanten & projecten de nieuwe klantpagina (met een link naar de facturen van die klant).


- **Nieuwe factuur** (`/facturen/nieuwe-factuur`): vul klantgegevens en factuurregels in. Typ je een klantnaam die al eerder is gebruikt, dan verschijnt een suggestie — kies die en de overige klantgegevens worden automatisch ingevuld. De middelste kolom (bv. "Periode" of "Aantal") is optioneel.
- **Factuurnummer**: `JJ-NNN`. Het formulier stelt automatisch "hoogste bestaande nummer van dit jaar + 1" voor (verwijder je de laatste factuur, dan komt dat nummer weer vrij), maar je kunt het voor het genereren handmatig aanpassen. Omdat het jaartal in het nummer zit, begint de nummering elk kalenderjaar vanzelf weer bij `001`. De Postgres-functie `create_invoice` bewaakt dat een nummer nooit dubbel wordt gebruikt.
- **Naam factuur** (`invoices.name`): standaard `Factuur JJ-NNN` — verander je het factuurnummer, dan loopt de naam mee tot je hem zelf aanpast. Je kunt er een eigen omschrijving achter typen. De naam wordt **alleen** gebruikt als bestandsnaam van de PDF-download (`Content-Disposition`); op de factuur zelf staat hij niet.
- **Factuurdatum**: standaard vandaag (Nederlandse tijd), maar aanpasbaar — zo kun je ook een oudere factuur met de juiste datum invoeren. Het jaartal in het factuurnummer moet gelijk zijn aan het jaar van de datum; anders zouden het jaaroverzicht en de datum op de PDF elkaar tegenspreken.
- **Btw verlegd** (`invoices.vat_reverse_charged`): bij het aanmaken (en bewerken) van een factuur staat een vinkje "Btw verlegd". Aangevinkt betekent: geen btw op deze factuur. Daaronder kies je wat er in het btw-vakje op de PDF komt (tussen subtotaal en totaal): **Verlegd** of **N.v.t.** (`invoices.vat_reverse_charge_display`, standaard Verlegd). Dat staat er dan in plaats van een bedrag, het totaal is gelijk aan het subtotaal, en `vat_percentage`/`vat_amount` worden 0 opgeslagen. Het losse veld **Reden btw verlegd** (`invoices.vat_reverse_charge_reason`) verschijnt zodra je het vinkje aanzet; die tekst komt als extra regel onderaan de PDF, boven "Betaling van deze factuur…". Laat je hem leeg, dan komt er geen extra regel bij.
- **Aanbetaling** (`invoices.deposit_percentage`): bovenaan het factuurformulier kies je *Reguliere factuur* of *Aanbetaling*. Bij een aanbetaling vul je de **volledige prijzen** van de opdracht in en kies je met een slider het percentage (5% t/m 95%, per 5%). Op de PDF staat elke regel op dat percentage (per regel op centen afgerond, zodat alles precies optelt), met onder de titel "Aanbetaling 30%" en onderaan een regel met het percentage, het totale opdrachtbedrag en het restant dat later voldaan moet worden (beide bedragen altijd excl. btw). `line_items` bewaart de volledige prijzen (zodat bewerken gewoon werkt); `subtotal`, `vat_amount`, `total` en `revenue_subtotal` zijn de bedragen van de aanbetaling — dat is wat er gefactureerd wordt en dus wat meetelt in de omzet. Bij een reguliere factuur is `deposit_percentage` leeg.
- **Restfactuur**: aanbetalingen zonder restfactuur staan op het facturenoverzicht in het blok *Open aanbetalingen*, en in de facturentabel met een label. Met **Restfactuur maken** ontstaat in één klik een gewone factuur voor het resterende deel: zelfde klant, regels en btw-instellingen, datum vandaag en het eerstvolgende factuurnummer. Elke regel krijgt de volledige prijs min wat er op de aanbetaling stond, zodat aanbetaling + restfactuur samen precies de opdracht zijn. Op de PDF staat "Restbetaling 70%" en onderaan een verwijzing naar de aanbetalingsfactuur. De koppeling staat in `invoices.remainder_of_invoice_id` (met `remainder_percentage` en `remainder_of_number` als snapshot voor de PDF); per aanbetaling kan er maar één restfactuur zijn. Verwijder je de restfactuur, dan kun je hem opnieuw maken.
- **Factuur aanpassen**: klik in het overzicht op *Aanpassen* naast een factuur. Je krijgt hetzelfde scherm als bij een nieuwe factuur, maar dan ingevuld met de opgeslagen gegevens; met *Wijzigingen opslaan* worden de factuurgegevens bijgewerkt en wordt de PDF opnieuw gegenereerd. Het blijft dezelfde factuur (zelfde `id`, zelfde plek in het archief) — er komt dus geen tweede regel bij. Verandert het bedrag, dan loopt het jaaroverzicht (aantal en omzet) meteen mee. De nieuwe PDF krijgt een eigen pad in de opslag en de oude wordt daarna verwijderd; downloaden geeft dus altijd de laatste versie, nooit een gecachte oude. De database bewaakt bij het bewerken dezelfde regels als bij het aanmaken: geldig volgnummer, geen dubbel factuurnummer, en het jaartal in het nummer gelijk aan het jaar van de datum.
- **Jaaroverzicht**: het facturenoverzicht toont het aantal facturen en de omzet (excl. btw) van één kalenderjaar. Standaard is dat het nieuwste jaar waarin al een factuur staat — begin januari zie je dus nog het afgelopen jaar, en zodra de eerste factuur van het nieuwe jaar erin staat springt het overzicht mee. Zijn er meerdere jaren, dan verschijnen er jaarknoppen; oude jaren blijven zo altijd terug te vinden. Klanten staan er los van en blijven over de jaren heen bestaan.
- **Omzet per regel** (`invoices.revenue_subtotal`): bij elke factuurregel staat in het formulier een vinkje "Omzet", standaard aan. Uit betekent dat die regel niet meetelt in het omzetcijfer (facturenoverzicht en dashboard-widget) — handig bij een doorlopende post. Dit is puur een interne statistiek: op de factuur en de PDF is er niets van te zien, en `subtotal`/`total` (het echte factuurbedrag) blijven altijd de som van álle regels.
- **Prijsopgaven** (`/facturen/prijsopgaven`, tabel `quotes`): een eigen overzicht, los van de facturen — via *Prijsopgaven* rechtsboven op het facturenoverzicht. Het formulier is hetzelfde als bij een factuur, maar bijna alles is optioneel: nummer (voorstel `PJJ-NNN`, mag je aanpassen of leeg laten), bedrijfsnaam, t.a.v., adres en postcode. Op de PDF staat **Prijsopgave** als titel; wat je leeg laat komt er niet op, en het bankrekeningnummer en de betaalregel vallen weg. Je kunt een bestaande klant uit de lijst kiezen om de velden in te vullen, maar een nieuw ingetypte naam wordt **niet** als klant aangemaakt — een prijsopgave raakt de tabel `clients` nooit. Prijsopgaven tellen niet mee in de omzet of het aantal facturen, en zijn net als facturen aan te passen en te verwijderen. De PDF's staan in dezelfde privé-bucket, in de map `prijsopgaven/`.
- **Terugkerende facturen** (`/facturen/terugkerend`, migratie 0036, tabel `terugkerende_facturen`): via *Terugkerend* rechtsboven op het facturenoverzicht. Voor bijvoorbeeld een onderhoudspakket stel je één keer in: naam, klant (uit Klanten), factuurregels (bedrag excl. btw) en btw, hoe vaak (elke maand, elk kwartaal of elk jaar), op welke dag (1 t/m 28) en de eerstvolgende datum, eventueel een einddatum. Met *Automatisch per e-mail versturen* kies je het adres (Aan, optioneel Cc), de inbox waarvandaan hij gaat (een inbox uit Mail, met de handtekening van die inbox en een kopie in Verzonden), het onderwerp en het bericht. In regels, onderwerp en bericht kun je `{periode}` ("november 2026", "Q4 2026", "2026"), `{maand}`, `{kwartaal}`, `{jaar}`, `{factuurnummer}`, `{bedrag}` (incl. btw) en `{klant}` gebruiken. Het formulier laat onderaan zien wat er gaat gebeuren, met de teksten zoals ze op de eerstvolgende factuur komen.
  - **Aanmaken**: om **9:00 Nederlandse tijd** (zomer- en wintertijd) maakt `/api/cron/facturen` elk sjabloon dat aan de beurt is aan als gewone factuur. Supabase pg_cron kijkt elk kwartier of er een aan de beurt is (`sl_facturen_nodig()`) en roept de route alleen dan aan; instellen met `supabase/UITVOEREN_facturen_cron.sql` (na `UITVOEREN_0041_cron.sql`, niets invullen). Vóór 9:00 maakt geen enkele cron facturen (ook de nachtelijke `/api/cron/dagelijks` niet); mislukt het, dan volgt een uur later een nieuwe poging. De factuur: nummer = hoogste van dat jaar + 1, datum vandaag, klantgegevens zoals ze nu bij de klant staan, PDF zoals altijd. Daarna schuift de datum één periode op. Miste de cron een dag, dan volgt de factuur de volgende keer alsnog. Een periode wordt nooit twee keer gefactureerd: het sjabloon wordt eerst geclaimd (alleen als de datum nog de oude is) en `invoices` heeft een unieke index op (`terugkerend_id`, `terugkerend_periode`). Mislukt het aanmaken, dan gaat de datum terug en staat de fout bij het sjabloon; mislukt alleen het versturen, dan bestaat de factuur wel en kun je hem met één klik (opnieuw) versturen. `invoices.verzonden_op`/`verzonden_aan` leggen vast wanneer en naar wie hij gemaild is.
  - **Beheren**: per sjabloon zie je ritme, de volgende datum en periode, waar hij heen gaat en de facturen die hij maakte (verstuurd of niet). *Pauzeren* stopt het aanmaken; *Hervatten* plant de eerstvolgende datum vanaf vandaag in hetzelfde ritme (gemiste periodes worden niet alsnog gefactureerd). *Nu factureren* maakt de factuur voor de eerstvolgende periode meteen (handig om het te testen). *Bewerken* past alles aan voor de volgende facturen; al gemaakte facturen veranderen niet. *Verwijderen* stopt het sjabloon; de facturen blijven bestaan. In de facturentabel staat bij zo'n factuur het label *Terugkerend*.
  - Alleen de server leest de tabel (RLS aan, geen policies), na de teamcheck. Code: `lib/invoice/terugkerend-kern.ts` (planning en controle, getest in `scripts/test-terugkerend.mjs`), `lib/invoice/terugkerend.ts` (aanmaken en versturen), routes `app/api/terugkerend/`.
- **Betaald of niet** (migratie 0037, alleen met het vinkje Boekhouding): in de facturentabel staat per factuur *Betaald 12 nov 2026*, *Deels betaald · nog € …* of *Niet betaald*. Dat komt uit de boekhouding: een factuur is betaald als er bankregels aan gekoppeld zijn (`bk_koppelingen`) voor het hele bedrag; de betaaldatum is de datum van de laatste gekoppelde bankregel. Een klik op *Niet betaald* opent een venster met de datum (standaard vandaag, niet later) en, bij meer dan één rekening, de rekening; *Boeken* maakt de bankregel voor het openstaande bedrag en koppelt hem meteen (`POST /api/boekhouding/koppelingen/betaald`, hetzelfde als *Ontvangen boeken* bij Openstaand). De **omzet** bovenaan telt alleen helemaal betaalde facturen (`revenue_subtotal`, excl. btw); een deels betaalde factuur telt pas mee als hij helemaal betaald is. Daarnaast staat *Nog te ontvangen* (het openstaande bedrag incl. btw) en onder de omzet wat er in totaal gefactureerd is. Zonder vinkje Boekhouding (of in de demo, of vóór 0027) is er geen betaalkolom en telt de omzet alles wat gefactureerd is.
  - **Betaalcheck**: een week na versturen (`invoices.verzonden_op` bij facturen die de app mailde, anders de factuurdatum) vraagt een pop-up rechtsonder, op elke pagina: *Is factuur 26-023 van SeamX LLC (€ 3.312,25) betaald?* **Ja** → datum (en rekening) kiezen en de betaling wordt geboekt zoals hierboven. **Nee** → over 7 dagen opnieuw vragen (`invoices.betaalcheck_na`; vóór 0037 alleen op dit apparaat onthouden). **Later** (of ×) → weg tot morgen op dit apparaat. Eén vraag tegelijk ("1 van 3"), oudste eerst; alleen facturen die niet helemaal betaald zijn, met een totaal boven € 0 en niet langer dan een jaar geleden verstuurd. Code: `lib/boekhouding/kern/betaalcheck.ts` (regels, getest in `scripts/test-betaalcheck.mjs`), `lib/boekhouding/betaalstatus.ts`, route `app/api/facturen/betaalcheck`, `components/facturen/Betaal*.tsx`.
- **Archief**: facturen staan in de Postgres-tabel `invoices`, de PDF's in een **privé** Supabase Storage-bucket (`invoices`). Downloaden gaat via een kortlevende signed URL, nooit een publieke link.
- **Klanten bewerken/verwijderen**: klik op een klant in het overzicht. Op de klantpagina pas je bedrijfsnaam, contactpersoon, adres en postcode aan, of verwijder je de klant. Een klant met facturen kan niet verwijderd worden — verwijder eerst die facturen, zodat het archief nooit ongemerkt gaten krijgt.
- **Klanten**: automatisch bijgehouden in de tabel `clients`, ge-upsert op bedrijfsnaam. Een factuur bewaart een eigen snapshot van de klantgegevens op het moment van factureren — een latere adreswijziging van de klant verandert oude facturen dus nooit met terugwerkende kracht.
- **Vaste bedrijfsgegevens** (IBAN, KVK, BTW-nummer, adres, BTW-percentage, teksten): staan in [lib/config.ts](lib/config.ts).
- **Login**: Supabase Auth (e-mail/wachtwoord). Nieuwe gebruikers kunnen zich niet zelf registreren — accounts worden handmatig aangemaakt in het Supabase-dashboard.

## Routes

| Route | Inhoud |
|---|---|
| `/` | Dashboard "Vandaag" |
| `/login`, `/wachtwoord-vergeten` | Openbaar; na inloggen terug naar waar je was (`?next=`) |
| `/geen-toegang` | Openbaar, zonder data: voor een account zonder (actief) teamlidmaatschap |
| `/nieuw-wachtwoord`, `/auth/callback`, `POST /auth/uitloggen` | Wachtwoord instellen, inlog-callback, uitloggen |
| `/facturen…` | Facturen, prijsopgaven, klanten |
| `/api/invoices…`, `/api/quotes…`, `/api/clients/search` | Facturen-API (inhoudelijk ongewijzigd; nu met teamlid- en herkomstcontrole) |
| `/agenda` | Agenda & taken (`?dag=`, `?weergave=maand`, `?taak=`, `?afspraak=`, `?lijst=uitgezet`, `?project=<id>`) |
| `/agenda/projecten` | Oud adres: doorverwijzing naar `/projecten` |
| `/klanten`, `/klanten/<id>` | Klanten (`?tab=leads\|actief\|afgerond`, `?nieuw=1` zet de cursor in "Nieuwe klant") en de klantpagina |
| `/projecten`, `/projecten/<id>` | Projecten en de projectpagina |
| `/api/planning` | Strokenplanning: GET alles voor het scherm, POST een reeks wijzigingen (alles of niets) |
| `/api/notities…` | Scratchpad: notities (lijst, maken, wijzigen, naar prullenbak), `/organisatie` (mappen + tags), `/mappen…`, `/tags…`, `/acties` (één actie op meerdere notities), `/prullenbak`, `/<id>/verwijzingen` en `/<id>/bestanden…` |
| `/api/klanten`, `/api/klanten/<id>`, `/api/klanten/<id>/notities…` | Klant maken/wijzigen (niet verwijderen; ook `volgendeStap`/`opvolgenOp`, een statuswijziging komt in de tijdlijn) en klantnotities (503 `tabel_ontbreekt` vóór 0022, `kolom_ontbreekt` voor opvolgen vóór 0025) |
| `/api/dashboard` | Jouw planning voor het dashboard in één verzoek (zelfde gegevens als bij het laden) |
| `/api/agenda`, `/api/taken…` (incl. `?filter=uitgezet`, `/[id]/subtaken…`), `/api/afspraken…` | Agenda-API; alleen jouw taken/afspraken (geen parameter voor die van een ander) (503 `tabel_ontbreekt` vóór de SQL, 403 als je iets van een ander wilt wijzigen) |
| `/api/projecten…`, `/api/team` | Projecten (gedeeld; `?status=lopend\|afgerond\|alle`, met deadline en eigenaren) en de actieve teamleden (alleen naam, initialen, kleur, foto-URL) |
| `/api/account/foto`, `/api/team/foto/<id>` | Je profielfoto uploaden (POST, multipart `foto`) of verwijderen (DELETE), en de foto van een teamlid tonen (503 vóór 0039; 404 zonder foto) |
| `/mail` | Mail (`?map=`, `?uid=`, `?nieuw=1`) |
| `/api/mail/…` | Mail-API (503 `niet_gekoppeld` zonder mail-variabelen) |
| `/boekhouding` | Boekhouding: kerncijfers en de keuze tussen Facturen en Bonnetjes & inkoopfacturen |
| `/boekhouding/bank`, `/bank/importeren`, `/openstaand` | Bank & boekingen (`?rekening=&jaar=&kw=&soort=&status=&q=&open=`), afschrift importeren, openstaand & afletteren |
| `/boekhouding/btw`, `/btw/<jaar>/<kw>` | Btw-aangifte per kwartaal |
| `/boekhouding/activa`, `/activa/<id>` | Activa & afschrijvingen (`?jaar=`, `?activeer=boeking:<id>\|uitgave:<id>`) |
| `/boekhouding/rapporten`, `/rapporten/jaarafsluiting/<jaar>` | Rapporten & jaarrekening (`?jaar=&r=wv\|balans\|vennoten\|proef\|grootboek&code=`), jaarafsluiting |
| `/boekhouding/instellingen` | Bedrijf, bankrekeningen, vennoten, categorieën, memoriaal |
| `/api/boekhouding/…` | Boekhoud-API (teamlid; 401 zonder sessie): `boekingen`, `koppelingen`, `bron-extra`, `import`, `aangiften/<jaar>/<kw>(/betaling)`, `activa`, `memoriaal`, `instellingen(/rekeningen\|vennoten\|grootboek)`, `jaarafsluiting/<jaar>` (eigenaar), `export?soort=boekingen\|journaal\|wv\|balans\|proefbalans\|vennoten\|xaf\|pdf\|aangifte&jaar=&kw=`, `demo/herstel` (409 `periode_vergrendeld` in een vergrendelde periode) |
| `/boekhouding/bonnetjes` | Bonnetjes & inkoopfacturen (`?uitgave=<id>` opent het paneel, `?toevoegen=1`, `?tab=btw`) |
| `/uitgaven` | Oud adres: tijdelijke redirect naar `/boekhouding/bonnetjes` (query gaat mee) |
| `/api/uitgaven/…` | Bonnetjes-API, o.a. `GET ?q=&jaar=&maand=&soort=&door=` (503 `tabel_ontbreekt`/`opslag_ontbreekt` vóór de SQL) |
| `/bestanden` | Bestanden (Google Drive; `?map=<id>` opent een map, `?drive=<uitkomst>` na het koppelen) |
| `/api/drive/…` | Drive-API: `status`, `map` (GET `?id=`/`?klant=`/`?project=`, POST maakt een klant-/projectmap), `mappen`, `bestanden/<id>` (PATCH hernoemen, DELETE prullenbak), `bestanden/<id>/inhoud` (proxy), `upload` + `upload/klaar`, `zoeken?q=`, en voor de eigenaar `koppelen`, `callback`, `ontkoppelen`, `kopieer-bestaande`, `diagnose` (POST: "Test Drive-koppeling") (503 `tabel_ontbreekt`/`niet_ingericht`, 409 `niet_gekoppeld`/`opnieuw_koppelen`) |
| `/account` | Account & mail |
| `/api/account/profiel`, `/api/account/mailbox` | Eigen profiel wijzigen; eigen mailbox ophalen/koppelen/ontkoppelen (nooit het wachtwoord terug) |
| `/api/account/mailboxen`, `/api/account/mailboxen/<id>` | Inboxen: lijst, koppelen (één knop), volgorde, naam/kleur/zichtbaarheid, ontkoppelen (alleen eigen inboxen; nooit wachtwoord of servers terug) |
| `/beveiliging` | Eigenaar: Team & 2FA, Audit-log, Back-ups |
| `/beveiliging/instellen`, `/login/2fa` | 2FA instellen / code invullen bij het inloggen |
| `/api/beveiliging/…` | `2fa/{inschrijven,bevestigen,uitdagen,verwijderen}`, `team` en `team/<id>/2fa` (reset, eigenaar), `audit` (eigenaar), `backup` (POST: nu back-up maken) en `backup/<id>/download` (eigenaar, aal2) |
| `/api/cron/dagelijks`, `/api/cron/bestanden` | Nachtelijke taken (Vercel Cron, GitHub Actions): alleen met `Authorization: Bearer <CRON_SECRET>` (401 zonder of fout, 503 als het secret niet is ingesteld) |
| `/social`, `/social/nieuw`, `/social/<id>`, `/social/analytics`, `/social/koppelingen` | Social: overzicht (`?status=`), editor, analytics en koppelingen (`?gekoppeld=<n>` / `?fout=<code>` na het koppelen) |
| `/api/social/…` | Social-API (teamlid): `posts` (GET `?status=&kanaal=&van=&tot=`, POST), `posts/<id>` (GET/PATCH/DELETE, `?definitief=1`), `posts/<id>/nu`, `posts/<id>/media`, `media/upload-url`, `media/<id>`, `inzichten?van=&tot=`, `accounts`, `accounts/<id>` (DELETE = ontkoppelen), `meta/start`, `meta/callback`, `sync` (503 met de migratiemelding vóór 0041) |
| `/api/cron/social` | De social-planner: elke minuut via Supabase pg_cron (`UITVOEREN_0041_cron.sql`), alleen met `Authorization: Bearer <CRON_SECRET>` |

**Beveiliging.** Alles behalve `/login`, `/wachtwoord-vergeten`, `/geen-toegang`, `/auth/*`,
de logo's, de shell-bestanden en de cron-routes (eigen geheim) zit achter de login, het
teamlidmaatschap en (na 0026) de 2FA-code (zie "Team &
toegang"). `proxy.ts` stuurt niet-ingelogde bezoekers naar `/login` (alle API's
krijgen een JSON-401) en niet-teamleden naar `/geen-toegang`; **elke** pagina,
server action en API-route controleert daarnaast zelf (`lib/auth/team.ts`). Wijzigende
API-verzoeken van een ander domein worden geweigerd. Elke tabel heeft RLS met `is_teamlid()`.
Mail-HTML wordt op de server gesaneerd en in een gesandboxte iframe zonder scripts getoond.
Elk antwoord krijgt `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: same-origin`,
`X-Content-Type-Options: nosniff`, een strikte `Permissions-Policy`, HSTS, COOP en CORP
(`next.config.ts`); pagina's krijgen een CSP met nonce (`proxy.ts`). Zie "Tweestapsverificatie
(2FA) en beveiliging" en `docs/BEVEILIGING.md`.

## Controleren

```bash
npx tsc --noEmit && npm run lint && npm run build
node scripts/rooktest-shell.mjs --alleen-statisch     # rail + teamtoegang overal (statisch)
npx next start -p 3107 &                              # (na de build)
node scripts/rooktest-shell.mjs http://localhost:3107 # alle pagina's -> /login, alle API's JSON-401, koppen
node scripts/test-snelinvoer.mjs                      # herkenning datum/tijd in de taak-popup (incl. zomer-/wintertijd)
node scripts/test-taken.mjs                           # taken op naam: toewijzing, subtaken, projecten, rechten
node scripts/test-uitgaven.mjs                        # uitgaven: bedragen, btw, CSV, uitlezen (nagebootst), ontbrekend/onzeker
node scripts/test-bonnetje-heic.mjs [--claude]        # HEIC → JPEG (server + headless Chrome), foto's voor Claude; --claude: échte testbon
node scripts/test-team.mjs                            # herkomst (CSRF), basis-URL voor mails, teambeheer-scripts
node scripts/test-account.mjs                         # mailkluis (AES-GCM), SSRF-controle, profiel/mailbox-invoer, zoeken
node scripts/test-rls.mjs                             # RLS van 0021–0026 op lokale Postgres (PGlite): per tabel/bucket wie wat mag, 2FA, audit-log
node scripts/test-beveiliging.mjs                     # 2FA-beslisregels, limieten, sessiecookie, CSP, log-maskering, systeemcliënt-allowlist
node scripts/test-backup.mjs                          # back-upformaat (AES-GCM, geknoei/verkeerde sleutel), retentie, export, herstel (nagebootst)
node scripts/test-drive.mjs                           # Google Drive: paden, namen, state (CSRF), token-kluis, Drive-API (nagebootst)
node scripts/test-externals.mjs                       # serverExternalPackages (ook libheif-js) laden zonder require(esm); gebouwde mail-/uitgavenroutes (na build)
node scripts/genereer-sql-editor.mjs --controleer     # SQL-bestanden actueel
node scripts/teamlid-toevoegen.mjs --help             # teambeheer (niet uitvoeren zonder reden)
```

`scripts/test-rls.mjs` (devDependency `@electric-sql/pglite`, geen netwerk, geen Supabase):

- voert 0001–0021 uit met testdata (Daniel, een bevestigde tweede gebruiker, een
  onbevestigd en een anoniem account) — de situatie zoals in Supabase nu — en een tweede
  teamlid met projecten in de oude statussen; daarna `UITVOEREN_0022.sql` twee keer, een
  gepland project en `UITVOEREN_0023.sql` twee keer, en
  `UITVOEREN_0021_TEAM.sql` (2x), `UITVOEREN_IN_SQL_EDITOR.sql` en `UITVOEREN_0020_UITGAVEN.sql`
  opnieuw: elke controleregel `ok`, niets heropend (ook de leesregels voor taken niet), geen
  extra leden. Ook het pad "0021 vóór 0020" wordt getest;
- 0022: welkom-vlag (alleen de eigen, alleen die kolom), wie welke taak/afspraak ziet
  (taak voor een ander, voor twee, privé, projecttaak), klanten/notities/projecteigenaren,
  de omzetting van projectstatussen (ook 0023: gepland → voorbereiding, `status_sinds` en de
  trigger, 0022/0023 opnieuw uitvoeren laat statussen staan), en dat `taak_tellingen`/`project_taak_tellingen`
  precies tellen wat de lijsten tonen (niets van een ander, niets voor niet-teamleden);
- zaaien: alleen bevestigde, niet-anonieme accounts; de oudste wordt eigenaar; bestaande
  taken en afspraken gaan naar hun maker of de eigenaar;
- **niet-teamleden** (ingelogd zonder lidmaatschap, onbevestigd, anoniem, gedeactiveerd, en
  `anon` zonder sessie): op elke tabel in `public` en in elke bucket niets lezen, invoegen,
  wijzigen of verwijderen; de RPC's geweigerd. Enige uitzondering: een gedeactiveerd lid ziet
  zijn eigen (inactieve) regel in `team_members`, voor de melding "geen toegang";
- **teamleden**: alles lezen behalve `user_mailboxes`; gedeelde data schrijven; facturen
  alleen lezen; taken/afspraken van een ander niet wijzigen; niet toewijzen aan
  niet-teamleden; alleen het eigen profiel (niet het e-mailadres), nooit de eigen rol;
  `uitgaven`, `uitgaven-export` en `mail-tmp` alleen via de service-role; na deactiveren
  direct niets meer; een account verwijderen laat facturen staan (maker wordt leeg);
- 0024 (Google Drive): `drive_koppeling` voor niemand behalve de service-role (ook niet voor
  de eigenaar), `drive_mappen`/`drive_kopieen` alleen door de server te schrijven,
  `drive_bestanden` alleen teamleden;
- de controletabel slaat alarm bij een policy zonder teamcheck of een openbare bucket;
- 0026: inboxen één keer overgezet en voor niemand behalve de server leesbaar (ook een gedeelde
  niet); met 2FA-factor op aal1 niets, op aal2 alles, zonder factor niet buitengesloten (tenzij
  streng), noodstop; `audit_log` alleen voor de eigenaar en door niemand te wijzigen;
  `backup_*`, `heartbeat` en `inlog_pogingen` niet voor leden of anon;
- scenario C (de huidige stand, 0001–0025): `UITVOEREN_0026.sql` drie keer, elke regel `ok` met
  per onderdeel een regel; de grote bestanden opnieuw zetten de 2FA-controle niet terug (de losse
  0021 wel, en 0026 herstelt dat); de controle ziet geknoei en toont de noodstop.

## Een module toevoegen

1. Voeg één entry toe aan `MODULES` in `lib/modules.ts` (id, naam, kort label, `href`, icoon,
   `actief: true`, eventueel een `snelactie`). De rail en de snelle acties op
   het dashboard nemen hem automatisch over. Een nieuw icoon voeg je toe in `lib/shell/iconen.ts`.
2. Maak de pagina's in `app/(app)/<module>/`; dan staan ze vanzelf in de shell.
3. Eventueel API-routes in `app/api/<module>/`. Wikkel elke route in `teamlidRoute()` uit
   `lib/auth/team.ts` (of begin met `controleerRoute()`); begin elke pagina met
   `vereisTeamlidPagina()`. De proxy geeft alle `/api/…` zonder sessie al een JSON-401.
4. Eventueel een migratie `supabase/migrations/00NN_<module>.sql` met RLS aan en policies op
   `(select public.is_teamlid())` (nooit `auth.uid() is not null`), idempotent
   geschreven. Voeg hem toe aan `MIGRATIES` in `scripts/genereer-sql-editor.mjs` en genereer
   `UITVOEREN_IN_SQL_EDITOR.sql` opnieuw.

## Deployen op Vercel

1. Zet de code op GitHub (zie "Nieuwe git-remote toevoegen") en importeer de repo in Vercel,
   of koppel hem aan het bestaande project (en domein) van de facturentool. Oude bookmarks
   blijven werken via de redirects.
2. Zet de omgevingsvariabelen hierboven (Production én Preview).
3. Deploy. Vercel herkent Next.js automatisch.
4. Domein: voeg in Vercel bij "Domains" bv. `facturen.studio-levant.nl` (of een nieuw
   subdomein) toe en volg de DNS-instructie (meestal een CNAME bij je DNS-beheerder).

Instellingen:

- Zet **Fluid compute** aan (standaard bij nieuwe projecten). Dan kunnen de cron- en
  back-uproutes tot `maxDuration` 300 seconden duren, ook op het Hobby-plan.
- `vercel.json` geeft de PDF-routes (facturen, prijsopgaven) `memory` 2048 MB (Chromium via
  `@sparticuz/chromium`). Controleer na de eerste build in het Vercel-dashboard (Functions)
  dat deze instellingen zijn toegepast.
- Mail-routes hebben `maxDuration` 30 (`vercel.json`); er blijft geen IMAP-verbinding open.
- **Node-versie:** `package.json` → `"engines": { "node": ">=22.17.0 <25" }`. Vercel kiest
  daarmee de nieuwste toegestane major (24.x); lokaal werkt ook Node 22.
  `@sparticuz/chromium` vraagt `^22.17.0 || >=24`. De bovengrens voorkomt dat een nieuwe
  major (26) vanzelf meekomt.
- **sanitize-html wordt gebundeld, niet als external geladen.** sanitize-html 2.18 is
  CommonJS maar require't htmlparser2 12, dat alleen ESM is. Als `serverExternalPackages`
  faalde dat op Vercel met `Failed to load external module sanitize-html…: ERR_REQUIRE_ESM`
  (alle mailroutes). Turbopack bundelt hem nu en lost dat zelf op, ongeacht de Node-versie.
  imapflow, mailparser en nodemailer blijven external: die laadt Turbopack met `import()`
  (eigen ESM-build) en ze laden ook zonder require(esm). `node scripts/test-externals.mjs`
  controleert dit (na `npm run build` ook de gebouwde mailroutes, zonder require(esm)).
  `libheif-js` (HEIC voor bonnetjes) is ook external: CommonJS zonder ESM-afhankelijkheden,
  de wasm zit als base64 in `wasm-bundle.js` (geen los bestand om mee te tracen). De
  prebuilt `sharp` kan geen HEIC lezen (geen HEVC-decoder) en wordt daarom niet gebruikt.

**Een gratis Supabase-project pauzeert na 1 week inactiviteit.** Daarom schrijft de
nachtelijke Vercel Cron (`vercel.json` → `/api/cron/dagelijks`, 03:00 UTC) een heartbeat, met
GitHub Actions als reserve (zie "Back-ups en keep-alive"). Zet `CRON_SECRET` in Vercel; anders
weigert de route. Toch gepauzeerd? Zet het project weer aan in het Supabase-dashboard en kijk
in Vercel › Settings › Cron Jobs of de cron draait.

## Nieuwe git-remote toevoegen


Deze map is gekopieerd uit de facturen-repo; de oude `origin` is bewust verwijderd,
zodat een push nooit per ongeluk in de facturen-repo belandt. Maak een nieuwe (lege)
repo aan, bijvoorbeeld op GitHub, en koppel die:

```bash
git remote add origin git@github.com:<account>/studio-levant-dashboard.git
git push -u origin dashboard
```

## Bekende beperkingen


- **Mail:** de link in een taak die met "Taak maken" uit een mail is gemaakt werkt niet meer
  zodra die mail naar een andere map is verplaatst (het uid verandert dan).
- **Agenda:** geen herhalende afspraken (bewust, voor nu).
- **Bonnetjes:** een HEIC die al vóór deze versie is geüpload, wordt pas omgezet (en
  getoond) na **Opnieuw automatisch uitlezen**. Bedragen in andere valuta worden niet
  omgerekend. Het btw-overzicht is een indicatie.
- **Bestanden:** bekijken/downloaden loopt via de server (gestreamd); heel grote downloads
  kunnen tegen de tijdslimiet van een Vercel-functie (60 s) aanlopen. Uploaden heeft die
  grens niet (rechtstreeks naar Google). Mappen slepen (een hele map uploaden) en bestanden
  verplaatsen tussen mappen kan (nog) niet in het dashboard; doe dat in Google Drive zelf.
