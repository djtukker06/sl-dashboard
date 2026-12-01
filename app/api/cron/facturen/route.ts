import { cronRoute } from '@/lib/auth/cron';
import { verwerkTerugkerend } from '@/lib/invoice/terugkerend';
import { isVerstuurTijd } from '@/lib/invoice/terugkerend-kern';
import { vandaagNL } from '@/lib/invoice/nummer';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

// Terugkerende facturen om 9:00 Nederlandse tijd aanmaken en (als dat is ingesteld) versturen.
// Aangeroepen door Supabase pg_cron + pg_net, alleen als er een factuur aan de beurt is
// (supabase/UITVOEREN_facturen_cron.sql; Vercel Hobby kan maar 1× per dag en niet stipt).
// Alleen met "Authorization: Bearer <CRON_SECRET>" (lib/auth/cron.ts). Vóór 9:00 doet hij niets.
export const GET = cronRoute('facturen', async (_request, { service }) => {
  if (!isVerstuurTijd(new Date())) return { status: 'te_vroeg' };
  return { status: 'ok', facturen: await verwerkTerugkerend(service, vandaagNL()) };
});
