import { cronRoute } from '@/lib/auth/cron';
import { tabelOntbreekt } from '@/lib/db/ontbreekt';
import { controleerEnBewaar } from '@/lib/domeinen/check';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

// Domeincheck (migratie 0047): elke 3 uur alle gevolgde domeinen controleren (RDAP).
// Aangeroepen door Supabase pg_cron + pg_net, alleen als er domeinen zijn
// (supabase/UITVOEREN_0047.sql; Vercel Hobby kan maar 1× per dag). Vangnet: /api/cron/dagelijks.
// Alleen met "Authorization: Bearer <CRON_SECRET>" (lib/auth/cron.ts).
export const GET = cronRoute('domeinen', async (_request, { service }) => {
  try {
    return { status: 'ok', ...(await controleerEnBewaar(service)) };
  } catch (e) {
    if (tabelOntbreekt(e)) return { status: 'migratie_ontbreekt' };
    throw e;
  }
});
