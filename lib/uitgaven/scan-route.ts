import 'server-only';
import { herkomstWeigering } from '@/lib/auth/team';
import { eigenHerkomst } from '@/lib/auth/herkomst';
import { logFout } from '@/lib/log';
import { fout, UitgavenFout } from './api';

// Wrapper voor de openbare telefoonroutes (/api/bon-scan/<token>/*): alleen POST vanaf de eigen
// site (herkomstcontrole); het token controleert scan-publiek.ts. Nette foutmeldingen.
export function scanRoute(fn: (request: Request, token: string) => Promise<Response>) {
  return async (request: Request, ctx: { params: Promise<{ token: string }> }): Promise<Response> => {
    if (!eigenHerkomst(request)) return herkomstWeigering();
    try {
      const antwoord = await fn(request, (await ctx.params).token);
      antwoord.headers.set('X-Robots-Tag', 'noindex, nofollow');
      return antwoord;
    } catch (e) {
      if (e instanceof UitgavenFout) return fout(e.status, e.message, e.code);
      logFout('[bon-scan]', e);
      return fout(500, 'Er ging iets mis. Probeer het opnieuw.');
    }
  };
}
