'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { leesHandtekening, schoneRegel } from '@/lib/ondertekenen/kern';
import type { Inhoud } from '@/lib/ondertekenen/model';
import { tekenApi, TekenApiFout } from './client';
import { HandtekeningVeld, type Tekening } from './HandtekeningVeld';
import { OtKop, OtVoet } from './Kader';
import { Papier } from './Papier';

type Fouten = { naam?: string; handtekening?: string; akkoord?: string; algemeen?: string };

export function Ondertekenen({ token, inhoud, sha256, naam: startNaam, akkoord: verklaring, geldigTot }: { token: string; inhoud: Inhoud; sha256: string; naam: string; akkoord: string; geldigTot: string }) {
  const router = useRouter();
  const [naam, setNaam] = useState(startNaam);
  const [wijze, setWijze] = useState<'getekend' | 'getypt'>('getekend');
  const [tekening, setTekening] = useState<Tekening>({ breedte: 400, hoogte: 180, lijnen: [] });
  const [akkoord, setAkkoord] = useState(false);
  const [fouten, setFouten] = useState<Fouten>({});
  const [bezig, setBezig] = useState(false);
  const [inBeeld, setInBeeld] = useState(true);
  const paneel = useRef<HTMLElement>(null);
  const zetTekening = useCallback((t: Tekening) => {
    setTekening(t);
    if (t.lijnen.length) setFouten((f) => ({ ...f, handtekening: undefined }));
  }, []);

  // "Bekeken" pas als de pagina echt op het scherm staat.
  useEffect(() => {
    tekenApi(`/api/ondertekenen/${token}/bekeken`, 'POST').catch(() => {});
  }, [token]);

  // Op de telefoon: een vaste knop naar het tekendeel, zolang dat nog niet in beeld is.
  useEffect(() => {
    if (!paneel.current) return;
    const io = new IntersectionObserver(([e]) => setInBeeld(e.isIntersecting || e.boundingClientRect.top < 0), { rootMargin: '0px 0px -20% 0px' });
    io.observe(paneel.current);
    return () => io.disconnect();
  }, []);

  async function onderteken(e: React.FormEvent) {
    e.preventDefault();
    if (bezig) return;
    const schoon = schoneRegel(naam, 120);
    const handtekening = wijze === 'getypt' ? { soort: 'getypt' as const } : { soort: 'getekend' as const, ...tekening };
    const f: Fouten = {};
    if (schoon.length < 2) f.naam = 'Vul je volledige naam in.';
    if (wijze === 'getekend' && !leesHandtekening(handtekening, schoon)) f.handtekening = tekening.lijnen.length ? 'Deze handtekening is te klein. Teken hem iets groter.' : 'Zet je handtekening in het vak.';
    if (!akkoord) f.akkoord = 'Vink aan dat je akkoord gaat.';
    setFouten(f);
    if (Object.keys(f).length) return;

    setBezig(true);
    try {
      await tekenApi(`/api/ondertekenen/${token}/ondertekenen`, 'POST', { naam: schoon, akkoord: true, sha256, handtekening });
      window.scrollTo(0, 0);
      router.refresh();
    } catch (err) {
      const fout = err instanceof TekenApiFout ? err : null;
      // Het document is intussen van stand veranderd (of de sessie verlopen): toon de juiste pagina.
      if (fout && ['code_nodig', 'ondertekend', 'ingetrokken', 'verlopen'].includes(fout.code)) {
        router.refresh();
        return;
      }
      setFouten({ algemeen: fout?.message ?? 'Er ging iets mis. Probeer het opnieuw.' });
      setBezig(false);
    }
  }

  return (
    <div className="ot">
      <OtKop rechts={`Geldig t/m ${geldigTot}`} />
      <main className="ot-werk">
        <div className="ot-document">
          <Papier inhoud={inhoud} beeldPad={`/api/ondertekenen/${token}/beeld`} />
        </div>
        <aside className="ot-paneel" id="tekenen" ref={paneel}>
          <form noValidate onSubmit={onderteken} aria-busy={bezig}>
            <h2>Ondertekenen</h2>
            <label className="ot-veld">
              <span>Je volledige naam</span>
              <input
                value={naam}
                maxLength={120}
                autoComplete="name"
                aria-invalid={Boolean(fouten.naam)}
                aria-describedby={fouten.naam ? 'ot-naamfout' : undefined}
                onChange={(e) => {
                  setNaam(e.target.value);
                  setFouten((f) => ({ ...f, naam: undefined }));
                }}
              />
              {fouten.naam && (
                <small id="ot-naamfout" className="ot-veldfout" role="alert">
                  {fouten.naam}
                </small>
              )}
            </label>

            <div className="ot-veld">
              <div className="ot-veldkop">
                <span id="ot-hand">Handtekening</span>
                {wijze === 'getekend' && tekening.lijnen.length > 0 && (
                  <button type="button" className="ot-tekstknop" onClick={() => setTekening((t) => ({ ...t, lijnen: [] }))}>
                    Wissen
                  </button>
                )}
              </div>
              <div className="ot-keuze" role="group" aria-labelledby="ot-hand">
                <button type="button" aria-pressed={wijze === 'getekend'} onClick={() => setWijze('getekend')}>
                  Tekenen
                </button>
                <button
                  type="button"
                  aria-pressed={wijze === 'getypt'}
                  onClick={() => {
                    setWijze('getypt');
                    setFouten((f) => ({ ...f, handtekening: undefined }));
                  }}
                >
                  Typen
                </button>
              </div>
              {wijze === 'getekend' ? (
                <>
                  <HandtekeningVeld tekening={tekening} zet={zetTekening} fout={Boolean(fouten.handtekening)} />
                  {!fouten.handtekening && <small className="ot-hint">Teken met je vinger, pen of muis.</small>}
                </>
              ) : (
                <>
                  <div className="ot-tekenvak ot-getypt">{schoneRegel(naam, 120) || ' '}</div>
                  <small className="ot-hint">Je naam geldt als je handtekening.</small>
                </>
              )}
              {fouten.handtekening && (
                <small className="ot-veldfout" role="alert">
                  {fouten.handtekening}
                </small>
              )}
            </div>

            <label className="ot-akkoord">
              <input
                type="checkbox"
                checked={akkoord}
                aria-invalid={Boolean(fouten.akkoord)}
                onChange={(e) => {
                  setAkkoord(e.target.checked);
                  setFouten((f) => ({ ...f, akkoord: undefined }));
                }}
              />
              <span>{verklaring}</span>
            </label>
            {fouten.akkoord && (
              <small className="ot-veldfout" role="alert">
                {fouten.akkoord}
              </small>
            )}

            {fouten.algemeen && (
              <p className="ot-fout" role="alert">
                {fouten.algemeen}
              </p>
            )}
            <button type="submit" className="ot-knop" disabled={bezig}>
              {bezig ? 'Bezig met ondertekenen…' : 'Document ondertekenen'}
            </button>
            <p className="ot-klein">
              Bij het ondertekenen leggen we je naam, het tijdstip, je IP-adres en je apparaat vast als bewijs. Je handtekening en het document worden versleuteld opgeslagen.
            </p>
          </form>
        </aside>
      </main>
      <OtVoet />
      {!inBeeld && (
        <div className="ot-spring">
          <a className="ot-knop" href="#tekenen">
            Naar ondertekenen
          </a>
        </div>
      )}
    </div>
  );
}
