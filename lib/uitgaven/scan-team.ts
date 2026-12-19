import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import type { SupabaseClient } from '@supabase/supabase-js';
import { deelUrl } from '@/lib/auth/site';
import { tabelOntbreekt } from '@/lib/db/ontbreekt';
import { dbFout, UitgavenFout } from './api';
import { lanIpv4, scanBasis, scanStatus, SCAN_MINUTEN, type ScanStatus } from './scan-kern';

// De laptopkant van "bonnetje fotograferen met de telefoon": een scanlink maken (QR-code) en
// vragen of hij al klaar is. Via de gebruikerscliënt met RLS (migratie 0050): een teamlid ziet
// alleen zijn eigen scans. De telefoonkant staat in scan-publiek.ts.

export const SCAN_NIET_INGERICHT = 'Foto via de telefoon is nog niet ingericht: voer supabase/UITVOEREN_0050.sql uit in de Supabase SQL editor.';

function nietIngericht(error: unknown): never {
  if (tabelOntbreekt(error)) throw new UitgavenFout(503, SCAN_NIET_INGERICHT, 'niet_ingericht');
  throw dbFout(error);
}

/** Lokaal: het IP-adres van deze computer in het eigen netwerk (voor de QR-code). */
function lanIp(): string | null {
  if (process.env.NODE_ENV !== 'development') return null;
  return lanIpv4(Object.values(networkInterfaces()).flatMap((l) => l ?? []));
}

export async function maakScan(sb: SupabaseClient, userId: string, verzoekUrl: string): Promise<{ id: string; url: string; verlooptOp: string }> {
  // Eigen scans van meer dan een dag oud opruimen (best effort).
  await sb.from('expense_scans').delete().eq('created_by', userId).lt('created_at', new Date(Date.now() - 86_400_000).toISOString());

  const token = randomBytes(32).toString('base64url');
  const verlooptOp = new Date(Date.now() + SCAN_MINUTEN * 60_000).toISOString();
  const { data, error } = await sb
    .from('expense_scans')
    .insert({ token_hash: createHash('sha256').update(token, 'utf8').digest('hex'), created_by: userId, expires_at: verlooptOp })
    .select('id')
    .single();
  if (error) nietIngericht(error);
  const basis = scanBasis(process.env.VERCEL_ENV === 'production' ? deelUrl() : null, verzoekUrl, lanIp());
  return { id: (data as { id: string }).id, url: `${basis}/bon/${token}`, verlooptOp };
}

export async function scanStatusVan(sb: SupabaseClient, id: string): Promise<{ status: ScanStatus; uitgaveId: string | null; fotos: number }> {
  const { data, error } = await sb.from('expense_scans').select('status, expense_id, file_count, expires_at').eq('id', id).maybeSingle();
  if (error) nietIngericht(error);
  if (!data) throw new UitgavenFout(404, 'Deze scan bestaat niet (meer).');
  const r = data as { status: string; expense_id: string | null; file_count: number; expires_at: string };
  const status = scanStatus(r.status, r.expires_at, Date.now());
  return { status, uitgaveId: status === 'klaar' ? r.expense_id : null, fotos: r.file_count };
}

export async function annuleerScan(sb: SupabaseClient, id: string): Promise<void> {
  const { error } = await sb.from('expense_scans').update({ status: 'geannuleerd' }).eq('id', id).eq('status', 'wacht');
  if (error) nietIngericht(error);
}
