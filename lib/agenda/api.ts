import { NextResponse, after } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { controleerRoute, type Teamlid } from '@/lib/auth/team';
import { AgendaFout, type AgendaBron } from './repo';
import { logFout } from '@/lib/log';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { slTerughalen, syncSlVoorTeam } from '@/lib/apple-agenda/sl-sync';

// Gedeelde stukken voor de agenda-API-routes (/api/agenda, /api/taken, /api/afspraken).

const GEEN_CACHE = { 'Cache-Control': 'private, no-store' };

export function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: GEEN_CACHE });
}

export function fout(status: number, error: string, code?: string) {
  return json(code ? { error, code } : { error }, status);
}

/**
 * Eerste stap van elke agenda-route: sessie + teamlidmaatschap controleren (lib/auth/team.ts)
 * en bij wijzigende verzoeken de herkomst. Geeft de gebruikerscliënt (RLS) en het teamlid
 * terug, of een kant-en-klaar 401/403/503-antwoord.
 */
export async function metSessie(
  request: Request
): Promise<{ sb: SupabaseClient; lid: Teamlid; bron: AgendaBron } | { antwoord: NextResponse }> {
  const c = await controleerRoute(request);
  if ('antwoord' in c) return c;
  slNaVerzoek(request.method, c.lid);
  return { sb: c.lid.sb, lid: c.lid, bron: bronVan(c.lid) };
}

/**
 * De agenda "Studio Levant" in iCloud bijhouden (lib/apple-agenda/sl-sync.ts), na het antwoord:
 * na een wijziging voor het hele team (een afspraak kan van meer mensen zijn), bij lezen
 * hooguit eens per minuut terughalen wat je op je iPhone veranderde.
 */
function slNaVerzoek(method: string, lid: Teamlid) {
  if (lid.overgang) return;
  const wijziging = method !== 'GET' && method !== 'HEAD';
  const service = createServiceRoleClient(lid.bewijs);
  after(() => (wijziging ? syncSlVoorTeam(service) : slTerughalen(service, lid.userId)));
}

/** De databasebron voor de agenda-repo: gebruikerscliënt (RLS), wie, en of 0021 er is. */
export function bronVan(lid: Teamlid): AgendaBron {
  return { sb: lid.sb, userId: lid.userId, team: !lid.overgang };
}

/** Vangt fouten af tot een nette JSON-fout (503 tabel_ontbreekt vóór de migratie). */
export function foutAntwoord(e: unknown) {
  if (e instanceof AgendaFout) return fout(e.status, e.message, e.code);
  logFout('[agenda]', e);
  return fout(500, 'Er ging iets mis. Probeer het opnieuw.');
}

/** Leest de JSON-body; ongeldige JSON geeft null. */
export async function leesBody<T>(request: Request): Promise<T | null> {
  try {
    const b = await request.json();
    return b && typeof b === 'object' && !Array.isArray(b) ? (b as T) : null;
  } catch {
    return null;
  }
}
