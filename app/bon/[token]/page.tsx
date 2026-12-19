import type { Metadata, Viewport } from 'next';
import { logFout } from '@/lib/log';
import { scanStand, type ScanStand } from '@/lib/uitgaven/scan-publiek';
import { MAX_SCAN_FOTOS } from '@/lib/uitgaven/scan-kern';
import { TelefoonUpload } from '@/components/uitgaven/TelefoonUpload';
import './bon.css';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Bonnetje fotograferen · Studio Levant',
  robots: { index: false, follow: false, nocache: true },
  referrer: 'no-referrer'
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#232323', colorScheme: 'dark' };

// De telefoonpagina achter de QR-code op de laptop ("Bonnetje inscannen" → "Met telefoon").
// Geen account: het token in de link is de toegang (15 min, één keer). Zonder geldig token
// toont de pagina alleen een melding.
export default async function BonScanPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  let stand: ScanStand | { soort: 'storing' };
  try {
    stand = await scanStand(token);
  } catch (e) {
    logFout('[bon-scan] pagina', e);
    stand = { soort: 'storing' };
  }

  return (
    <div className="bs">
      <header className="bs-kop">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/banner-licht.png" width={104} height={38} alt="Studio Levant" />
      </header>
      <main className="bs-midden">
        {stand.soort === 'open' ? (
          <TelefoonUpload token={token} max={MAX_SCAN_FOTOS} />
        ) : stand.soort === 'klaar' ? (
          <div className="bs-kaart">
            <h1>Verstuurd</h1>
            <p>De foto staat op je laptop. Ga daar verder met boeken.</p>
          </div>
        ) : stand.soort === 'ongeldig' ? (
          <div className="bs-kaart">
            <h1>Link verlopen</h1>
            <p>Deze link is verlopen of al gebruikt. Klik op de laptop opnieuw op “Met telefoon” voor een nieuwe QR-code.</p>
          </div>
        ) : (
          <div className="bs-kaart">
            <h1>Even niet bereikbaar</h1>
            <p>Probeer het over een paar minuten opnieuw.</p>
          </div>
        )}
      </main>
    </div>
  );
}
