import 'server-only';
import { NextResponse } from 'next/server';
import { herkomstWeigering, isUuid, teamlidRoute, type Teamlid } from '@/lib/auth/team';
import { eigenHerkomst, isWijzigend } from '@/lib/auth/herkomst';
import { logFout } from '@/lib/log';
import { DeelFout } from './kern';

// Gedeelde stukken voor /api/delen/** (team) en /api/veilig/** (klant).

const KOP = { 'Cache-Control': 'private, no-store' } as const;
const MAX_BODY = 100_000;

export const json = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: KOP });

function foutAntwoord(e: unknown) {
  if (e instanceof DeelFout) return json({ error: e.message, code: e.code }, e.status);
  logFout('[delen]', e);
  return json({ error: 'Er ging iets mis. Probeer het opnieuw.', code: 'fout' }, 500);
}

export async function leesBody(request: Request): Promise<Record<string, unknown>> {
  const ongeldig = new DeelFout(400, 'Ongeldige invoer.');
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

/** Teamroute: teamlid (en herkomst bij wijzigen), nette fouten. */
export function teamDeelRoute(fn: (request: Request, lid: Teamlid) => Promise<Response>) {
  return teamlidRoute<unknown>(
    async (request, _ctx, lid) => {
      try {
        return await fn(request, lid);
      } catch (e) {
        return foutAntwoord(e);
      }
    },
    { label: 'delen' }
  );
}

type IdCtx = { params: Promise<{ id: string }> };

/** Teamroute op één deellink. */
export function deelLinkRoute(fn: (request: Request, id: string, lid: Teamlid) => Promise<Response>) {
  return teamlidRoute<IdCtx>(
    async (request, ctx, lid) => {
      try {
        const { id } = await ctx.params;
        if (!isUuid(id)) throw new DeelFout(404, 'Deze deellink bestaat niet (meer).', 'niet_gevonden');
        return await fn(request, id, lid);
      } catch (e) {
        return foutAntwoord(e);
      }
    },
    { label: 'delen' }
  );
}

/** Openbare route van de klant: herkomstcontrole; het token controleert lib/delen/publiek.ts. */
export function klantRoute(fn: (request: Request, token: string) => Promise<Response>) {
  return async (request: Request, ctx: { params: Promise<{ token: string }> }): Promise<Response> => {
    try {
      if (isWijzigend(request.method) && !eigenHerkomst(request)) return herkomstWeigering();
      const antwoord = await fn(request, (await ctx.params).token);
      antwoord.headers.set('X-Robots-Tag', 'noindex, nofollow');
      return antwoord;
    } catch (e) {
      const a = foutAntwoord(e);
      a.headers.set('X-Robots-Tag', 'noindex, nofollow');
      return a;
    }
  };
}
