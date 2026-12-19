'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { uitgavenApi } from '@/lib/uitgaven/client';
import type { Uitgave } from '@/lib/uitgaven/model';
import { UgIcoon } from './Iconen';

// "Met telefoon": op de laptop een QR-code met een eenmalige link (15 min). Scan je die met de
// telefoon, dan maak je daar de foto (/bon/<token>). Dit venster vraagt elke 2 seconden of de
// foto er is, leest hem dan uit en geeft het bonnetje door (onKlaar): de laptop opent het
// boekingsformulier. Sluiten maakt de link ongeldig.

const ELKE_MS = 2000;

type Fase =
  | { soort: 'laden' }
  | { soort: 'wacht'; id: string; url: string; svg: string; fotos: number }
  | { soort: 'uitlezen' }
  | { soort: 'verlopen' }
  | { soort: 'fout'; tekst: string };

export function TelefoonScan({ onKlaar, onSluit }: { onKlaar: (u: Uitgave) => void; onSluit: () => void }) {
  const [fase, setFase] = useState<Fase>({ soort: 'laden' });
  const [poging, setPoging] = useState(0);
  const [gekopieerd, setGekopieerd] = useState(false);
  const scanId = useRef<string | null>(null);
  const klaar = useRef(false);
  const callbacks = useRef({ onKlaar });
  useEffect(() => {
    callbacks.current = { onKlaar };
  });

  // Link maken en de QR-code tekenen.
  useEffect(() => {
    let actief = true;
    uitgavenApi
      .scan()
      .then(async ({ id, url }) => {
        scanId.current = id;
        const svg = await QRCode.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#232323', light: '#ffffff' } });
        if (actief) setFase({ soort: 'wacht', id, url, svg, fotos: 0 });
      })
      .catch((e: Error) => actief && setFase({ soort: 'fout', tekst: e.message || 'Kon geen link maken.' }));
    return () => {
      actief = false;
    };
  }, [poging]);

  // Wachten op de telefoon.
  const wachtId = fase.soort === 'wacht' ? fase.id : null;
  useEffect(() => {
    if (!wachtId) return;
    let actief = true;
    let timer = 0;
    async function kijk() {
      try {
        const s = await uitgavenApi.scanStatus(wachtId!);
        if (!actief) return;
        if (s.status === 'klaar' && s.uitgaveId) {
          klaar.current = true;
          setFase({ soort: 'uitlezen' });
          let u: Uitgave;
          try {
            u = (await uitgavenApi.uitlezen(s.uitgaveId)).uitgave;
          } catch {
            // Uitlezen is een extraatje: het concept staat er, de gebruiker vult zelf in.
            u = (await uitgavenApi.uitgave(s.uitgaveId)).uitgave;
          }
          if (actief) callbacks.current.onKlaar(u);
          return;
        }
        if (s.status === 'verlopen' || s.status === 'geannuleerd') {
          setFase({ soort: 'verlopen' });
          return;
        }
        setFase((f) => (f.soort === 'wacht' && f.fotos !== s.fotos ? { ...f, fotos: s.fotos } : f));
      } catch {
        // Tijdelijk geen verbinding: gewoon opnieuw proberen.
      }
      if (actief) timer = window.setTimeout(kijk, ELKE_MS);
    }
    timer = window.setTimeout(kijk, ELKE_MS);
    return () => {
      actief = false;
      window.clearTimeout(timer);
    };
  }, [wachtId]);

  const sluit = useCallback(() => {
    if (scanId.current && !klaar.current) void uitgavenApi.scanAnnuleer(scanId.current).catch(() => {});
    onSluit();
  }, [onSluit]);

  useEffect(() => {
    const toets = (e: KeyboardEvent) => {
      if (e.key === 'Escape') sluit();
    };
    document.addEventListener('keydown', toets);
    return () => document.removeEventListener('keydown', toets);
  }, [sluit]);

  async function kopieer(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setGekopieerd(true);
      window.setTimeout(() => setGekopieerd(false), 2000);
    } catch {
      /* niet toegestaan */
    }
  }

  return (
    <>
      <div className="ag-paneel-achter" onClick={sluit} aria-hidden="true" />
      <div className="ug-dialoog ug-scan" role="dialog" aria-modal="true" aria-label="Bonnetje fotograferen met je telefoon">
        <header className="ug-dialoog-kop">
          <p className="db-label">Foto met je telefoon</p>
          <button type="button" className="ag-icoonknop" aria-label="Sluiten" onClick={sluit}>
            <UgIcoon naam="kruis" />
          </button>
        </header>
        <div className="ug-dialoog-inhoud">
          {fase.soort === 'laden' && <p className="ug-dialoog-uitleg">QR-code maken…</p>}
          {fase.soort === 'wacht' && (
            <>
              <div className="ug-scan-qr" aria-label="QR-code" role="img" dangerouslySetInnerHTML={{ __html: fase.svg }} />
              <ol className="ug-scan-stappen">
                <li>Scan de code met de camera van je telefoon.</li>
                <li>Maak een foto van het bonnetje en tik op “Versturen naar laptop”.</li>
                <li>Hier gaat het vanzelf verder: de bon wordt uitgelezen en je kunt hem boeken.</li>
              </ol>
              <p className="ug-scan-wacht" role="status">
                <span className="ug-ai-stip" aria-hidden="true" /> {fase.fotos ? 'Foto wordt verstuurd…' : 'Wachten op je telefoon…'}
              </p>
              <p className="ag-uitleg ug-dialoog-uitleg">
                Werkt scannen niet?{' '}
                <button type="button" className="ag-link-knop" onClick={() => kopieer(fase.url)}>
                  {gekopieerd ? 'Link gekopieerd' : 'Kopieer de link'}
                </button>{' '}
                en stuur hem naar je telefoon. De link werkt één keer en verloopt na 15 minuten.
              </p>
            </>
          )}
          {fase.soort === 'uitlezen' && (
            <p className="ug-scan-wacht" role="status">
              <span className="ug-ai-stip" aria-hidden="true" /> Foto ontvangen. Wordt uitgelezen…
            </p>
          )}
          {(fase.soort === 'verlopen' || fase.soort === 'fout') && (
            <>
              <p className={fase.soort === 'fout' ? 'ag-fout' : 'ug-dialoog-uitleg'}>
                {fase.soort === 'fout' ? fase.tekst : 'Deze code is verlopen.'}
              </p>
              <div className="ug-dialoog-knoppen">
                <button
                  type="button"
                  className="db-knop db-knop-primair"
                  onClick={() => {
                    setFase({ soort: 'laden' });
                    setPoging((p) => p + 1);
                  }}
                >
                  Nieuwe code
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </>
  );
}
