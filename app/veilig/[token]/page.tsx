import type { Metadata, Viewport } from 'next';
import { bedrijf } from '@/lib/config';
import { logFout } from '@/lib/log';
import { veiligStand, type VeiligStand } from '@/lib/delen/publiek';
import { momentTekst } from '@/lib/ondertekenen/tekst';
import { Kader } from '@/components/ondertekenen/Kader';
import { VeiligOpenen } from '@/components/delen/VeiligOpenen';
import '../../ondertekenen/[token]/ondertekenen.css';
import './veilig.css';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Gedeelde gegevens · Studio Levant',
  description: 'Open de gegevens die Studio Levant veilig met je heeft gedeeld.',
  robots: { index: false, follow: false, nocache: true },
  referrer: 'no-referrer'
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#232323', colorScheme: 'light' };

// De openbare pagina van Wachtwoorden delen: geen account. Deze pagina toont nooit inhoud: die
// komt pas na de juiste code één keer van de server (versleuteld) en wordt in de browser
// geopend met de sleutel achter de # van de link (components/delen/VeiligOpenen.tsx).
export default async function VeiligPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  let stand: VeiligStand;
  try {
    stand = await veiligStand(token);
  } catch (e) {
    logFout('[delen] pagina', e);
    stand = { soort: 'storing' };
  }

  if (stand.soort === 'open') {
    return (
      <Kader>
        <VeiligOpenen token={token} salt={stand.salt} iteraties={stand.iteraties} geldigTot={momentTekst(stand.verlooptOp)} pogingenOver={stand.pogingenOver} />
      </Kader>
    );
  }
  const m = MELDING[stand.soort];
  return (
    <Kader>
      <h1>{m.titel}</h1>
      <p>{m.tekst}</p>
      <p>
        Vragen? Mail naar <a href={`mailto:${bedrijf.email}`}>{bedrijf.email}</a>.
      </p>
    </Kader>
  );
}

const MELDING = {
  onbekend: { titel: 'Deze link werkt niet', tekst: 'Controleer of je de hele link hebt geopend. Een link die al is gebruikt of verwijderd, werkt ook niet meer.' },
  geopend: {
    titel: 'Deze link is al geopend',
    tekst: 'De gegevens zijn één keer bekeken en daarna meteen verwijderd. Heb jij ze niet geopend? Laat het Studio Levant direct weten, dan passen we het wachtwoord aan.'
  },
  verlopen: { titel: 'Deze link is verlopen', tekst: 'De gegevens zijn verwijderd. Vraag Studio Levant om een nieuwe link.' },
  ingetrokken: { titel: 'Deze link is ingetrokken', tekst: 'Studio Levant heeft deze link ingetrokken en de gegevens verwijderd.' },
  geblokkeerd: { titel: 'Deze link is geblokkeerd', tekst: 'Er is te vaak een onjuiste code ingevuld. Daarom zijn de gegevens verwijderd. Vraag Studio Levant om een nieuwe link.' },
  storing: { titel: 'Even niet beschikbaar', tekst: 'De pagina kan nu niet worden geladen. Ververs de pagina over een paar minuten. De gegevens blijven gewoon bewaard.' }
} as const;
