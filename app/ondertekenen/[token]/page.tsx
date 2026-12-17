import type { Metadata, Viewport } from 'next';
import { cookies } from 'next/headers';
import { bedrijf } from '@/lib/config';
import { logFout } from '@/lib/log';
import { cookieNaam, paginaStand, type PaginaStand } from '@/lib/ondertekenen/publiek';
import { momentDatum, momentTekst } from '@/lib/ondertekenen/tekst';
import { CodeStap } from '@/components/ondertekenen/CodeStap';
import { Ondertekenen } from '@/components/ondertekenen/Ondertekenen';
import { Kader } from '@/components/ondertekenen/Kader';
import './ondertekenen.css';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Document ondertekenen · Studio Levant',
  description: 'Bekijk en onderteken je document van Studio Levant.',
  robots: { index: false, follow: false, nocache: true },
  referrer: 'no-referrer'
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#232323', colorScheme: 'light' };

// De openbare ondertekenpagina: geen account, het token in de link is de toegang (plus
// standaard een code per e-mail). Alles wat hier getoond wordt, komt uit paginaStand(), die
// het token en de codesessie controleert; zonder geldige toegang komt er geen inhoud mee.
export default async function OndertekenPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  let stand: PaginaStand | { soort: 'storing' };
  try {
    stand = await paginaStand(token, (await cookies()).get(cookieNaam(token))?.value);
  } catch (e) {
    logFout('[ondertekenen] pagina', e);
    stand = { soort: 'storing' };
  }

  switch (stand.soort) {
    case 'tekenen':
      return <Ondertekenen token={token} inhoud={stand.inhoud} sha256={stand.sha256} naam={stand.naam} akkoord={stand.akkoord} geldigTot={momentDatum(stand.verlooptOp)} />;
    case 'code':
      return (
        <Kader>
          <CodeStap token={token} titel={stand.titel} email={stand.email} ondertekend={stand.ondertekend} />
        </Kader>
      );
    case 'klaar':
      return (
        <Kader>
          <svg className="ot-vink" viewBox="0 0 56 56" width="56" height="56" aria-hidden="true">
            <circle cx="28" cy="28" r="27" />
            <path d="M17 29l8 8 15-17" />
          </svg>
          <h1>Ondertekend</h1>
          <p>
            Het document “{stand.titel}” is ondertekend op {momentTekst(stand.ondertekendOp)}.
          </p>
          {stand.ophaalbaar ? (
            <>
              {stand.email && <p>Je krijgt het ondertekende exemplaar ook per e-mail op {stand.email}.</p>}
              <a className="ot-knop" href={`/api/ondertekenen/${token}/pdf`}>
                Download je exemplaar
              </a>
              <p className="ot-klein">Downloaden via deze link kan tot 30 dagen na ondertekenen.</p>
            </>
          ) : (
            <p>
              Het exemplaar is niet meer via deze link op te halen. Vraag een kopie aan via <a href={`mailto:${bedrijf.email}`}>{bedrijf.email}</a>.
            </p>
          )}
        </Kader>
      );
    default:
      return (
        <Kader>
          <h1>{MELDING[stand.soort].titel}</h1>
          <p>{MELDING[stand.soort].tekst}</p>
          <p>
            Neem contact op via <a href={`mailto:${bedrijf.email}`}>{bedrijf.email}</a>.
          </p>
        </Kader>
      );
  }
}

const MELDING = {
  onbekend: { titel: 'Deze link werkt niet', tekst: 'Controleer of je de hele link uit de e-mail hebt geopend. Misschien is er intussen een nieuwe link gestuurd.' },
  ingetrokken: { titel: 'Dit document is ingetrokken', tekst: 'Studio Levant heeft dit document ingetrokken. Je hoeft niets te doen.' },
  verlopen: { titel: 'Deze link is verlopen', tekst: 'Je kunt het document niet meer openen. Studio Levant kan de link opnieuw voor je activeren.' },
  storing: { titel: 'Even niet beschikbaar', tekst: 'Het document kan nu niet worden geladen. Ververs de pagina over een paar minuten.' }
} as const;
