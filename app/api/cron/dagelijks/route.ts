import { cronRoute } from '@/lib/auth/cron';
import { logFout } from '@/lib/log';
import { dbBackupNodig, heartbeat, maakDbBackup, opruimen } from '@/lib/backup/run';
import { verwerkTerugkerend, type Uitkomst } from '@/lib/invoice/terugkerend';
import { vandaagNL } from '@/lib/invoice/nummer';
import { isVerstuurTijd } from '@/lib/invoice/terugkerend-kern';
import { syncSlVoorTeam } from '@/lib/apple-agenda/sl-sync';
import { controleerEnBewaar } from '@/lib/domeinen/check';
import { tabelOntbreekt } from '@/lib/db/ontbreekt';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

// Dagelijkse taak (Vercel Cron 03:00 UTC; GitHub Actions elke 3 dagen als vangnet, ?bron=github).
// Alleen met "Authorization: Bearer <CRON_SECRET>" (lib/auth/cron.ts).
//   1. keep-alive: altijd eerst een kleine schrijfactie (heartbeat), zodat het gratis
//      Supabase-project nooit pauzeert. Werkt ook vóór migratie 0026 (dan een leesquery);
//   2. opruimen: heartbeat, inlogpogingen, oude audit-regels;
//   3. database-back-up eens per 3 dagen: alleen als de laatste geslaagde ouder is dan ~3 dagen
//      (anders overgeslagen). De keep-alive (stap 1) blijft wél elke nacht draaien;
//   4. terugkerende facturen (0036): die gaan om 9:00 Nederlandse tijd via /api/cron/facturen
//      (Supabase pg_cron). Hier alleen na 9:00, dus de nachtrun (03:00 UTC) en de GitHub-run
//      (06:17 UTC) slaan ze over: nooit meer 's nachts een factuur.
//   5. vangnetten: Studio Levant-agenda, verlopen deellinks (0051), domeincheck.
export const GET = cronRoute('dagelijks', async (_request, { service, bron }) => {
  const hb = await heartbeat(service, bron);
  await opruimen(service);

  let backup: Record<string, unknown>;
  try {
    const nodig = await dbBackupNodig(service);
    if (nodig === 'migratie_ontbreekt') backup = { status: 'migratie_ontbreekt' };
    else if (!nodig) backup = { status: 'overgeslagen', reden: 'laatste back-up is nog geen 3 dagen oud' };
    else {
      const r = await maakDbBackup(service, { bron });
      backup = { status: r.status, bestand: r.bestand, grootte: r.grootte, reden: r.reden };
    }
  } catch (e) {
    // De heartbeat is al gelukt; een back-upfout staat in backup_runs/de logs.
    logFout('[cron] back-up', e);
    backup = { status: 'mislukt' };
  }

  let facturen: Uitkomst[] | { status: 'mislukt' | 'na_9_uur' };
  try {
    facturen = isVerstuurTijd(new Date()) ? await verwerkTerugkerend(service, vandaagNL()) : { status: 'na_9_uur' };
  } catch (e) {
    logFout('[cron] terugkerende facturen', e);
    facturen = { status: 'mislukt' };
  }
  // Vangnet: de agenda "Studio Levant" in iCloud bij iedereen gelijktrekken (0046).
  await syncSlVoorTeam(service).catch((e) => logFout('[cron] Studio Levant-agenda', e));
  // Wachtwoorden delen (0051): verlopen deellinks sluiten, zodat hun versleutelde inhoud weg is.
  // (Het overzicht en de openbare pagina doen dit ook zelf; dit is het vangnet.)
  const delen = await service.rpc('deel_opruimen');
  if (delen.error && !tabelOntbreekt(delen.error)) logFout('[cron] deellinks opruimen', delen.error);
  // Vangnet voor de domeincheck (0047; normaal elke 3 uur via /api/cron/domeinen).
  await controleerEnBewaar(service).catch((e) => {
    if (!tabelOntbreekt(e)) logFout('[cron] domeinen', e);
  });

  return { status: backup.status === 'mislukt' ? 'backup_mislukt' : 'ok', heartbeat: hb, backup, facturen };
});
