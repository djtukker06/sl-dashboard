import 'server-only';
import { NextResponse } from 'next/server';
import { herkomstWeigering, isUuid, teamlidRoute, type Teamlid } from '@/lib/auth/team';
import { eigenHerkomst, isWijzigend } from '@/lib/auth/herkomst';
import { DriveFout } from '@/lib/drive/kern';
import { logFout } from '@/lib/log';
import { TekenFout } from './fout';
import type { VerstuurInvoer } from './repo';
import { schoneRegel } from './kern';

// Gedeelde stukken voor /api/documenten/** (team) en /api/ondertekenen/** (ontvanger).

const KOP = { 'Cache-Control': 'private, no-store' } as const;
const MAX_BODY = 400_000;

export const json = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: KOP });

function foutAntwoord(e: unknown) {
  if (e instanceof TekenFout) return json({ error: e.message, code: e.code, ...(e.velden ? { velden: e.velden } : {}) }, e.status);
  if (e instanceof DriveFout) return json({ error: e.message, code: e.code }, e.status);
  logFout('[ondertekenen]', e);
  return json({ error: 'Er ging iets mis. Probeer het opnieuw.', code: 'fout' }, 500);
}

export async function leesBody(request: Request): Promise<Record<string, unknown>> {
  const ongeldig = new TekenFout(400, 'Ongeldige invoer.');
  if (!(request.headers.get('content-type') ?? '').includes('application/json')) throw ongeldig;
  if (Number(request.headers.get('content-length') || 0) > MAX_BODY) throw ongeldig;
  const tekst = await request.text();
  if (tekst.length > MAX_BODY) throw ongeldig;
  let b: unknown = null;
  try {
    b = JSON.parse(tekst);
  } catch {
    throw ongeldig;
  }
  if (!b || typeof b !== 'object' || Array.isArray(b)) throw ongeldig;
  return b as Record<string, unknown>;
}

type IdCtx = { params: Promise<{ id: string }> };

type SjabloonCtx = { params: Promise<{ id: string }> };

/** Teamroute op één sjabloon: teamlid, geldig id, nette fouten. */
export function sjabloonRoute(fn: (request: Request, id: string, lid: Teamlid) => Promise<Response>) {
  return teamlidRoute<SjabloonCtx>(
    async (request, ctx, lid) => {
      try {
        const { id } = await ctx.params;
        if (!/^[a-z0-9-]{1,60}$/.test(id)) throw new TekenFout(404, 'Dit sjabloon bestaat niet (meer).', 'niet_gevonden');
        return await fn(request, id, lid);
      } catch (e) {
        return foutAntwoord(e);
      }
    },
    { label: 'sjablonen' }
  );
}

/** Teamroute op één document: teamlid, geldig id, nette fouten. */
export function documentRoute(fn: (request: Request, id: string, lid: Teamlid) => Promise<Response>) {
  return teamlidRoute<IdCtx>(
    async (request, ctx, lid) => {
      try {
        const { id } = await ctx.params;
        if (!isUuid(id)) throw new TekenFout(404, 'Dit document bestaat niet (meer).', 'niet_gevonden');
        return await fn(request, id, lid);
      } catch (e) {
        return foutAntwoord(e);
      }
    },
    { label: 'documenten' }
  );
}

/** Openbare route van de ontvanger: herkomstcontrole; het token controleert lib/ondertekenen/publiek.ts. */
export function ontvangerRoute(fn: (request: Request, token: string) => Promise<Response>) {
  return async (request: Request, ctx: { params: Promise<{ token: string }> }): Promise<Response> => {
    try {
      if (isWijzigend(request.method) && !eigenHerkomst(request)) return herkomstWeigering();
      const antwoord = await fn(request, (await ctx.params).token);
      antwoord.headers.set('X-Robots-Tag', 'noindex, nofollow');
      return antwoord;
    } catch (e) {
      return foutAntwoord(e);
    }
  };
}

export const teamFout = foutAntwoord;

const DAGEN = new Set([7, 14, 30, 60]);

export function leesVerstuur(b: Record<string, unknown>): VerstuurInvoer {
  const dagen = Number(b.dagen);
  if (!DAGEN.has(dagen)) throw new TekenFout(400, 'Kies hoe lang de link geldig is.');
  const mailboxId = typeof b.mailboxId === 'string' && b.mailboxId ? b.mailboxId.slice(0, 60) : null;
  if (mailboxId && mailboxId !== 'env' && !isUuid(mailboxId)) throw new TekenFout(400, 'Onbekende inbox.');
  // Meerdere regels mogen; per regel opgeschoond.
  const bericht = (typeof b.bericht === 'string' ? b.bericht : '')
    .slice(0, 4000)
    .split(/\r?\n/)
    .map((r) => schoneRegel(r, 1000))
    .join('\n')
    .trim()
    .slice(0, 2000);
  return { mailboxId, mailen: b.mailen === true, bericht, dagen, code: b.code !== false };
}

/** Als stroom: een antwoord in één stuk mag op Vercel maar 4,5 MB zijn, en een document met
 *  screenshots is al snel groter. */
export function pdfAntwoord(pdf: Buffer, koppen: HeadersInit): Response {
  return new Response(new Blob([new Uint8Array(pdf)]).stream(), { headers: { ...Object.fromEntries(new Headers(koppen)), 'Content-Length': String(pdf.length) } });
}
