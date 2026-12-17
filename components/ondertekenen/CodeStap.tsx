'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { tekenApi, TekenApiFout } from './client';

const WACHT = 45;

export function CodeStap({ token, titel, email, ondertekend }: { token: string; titel: string; email: string; ondertekend: boolean }) {
  const router = useRouter();
  const [verstuurd, setVerstuurd] = useState(false);
  const [code, setCode] = useState('');
  const [bezig, setBezig] = useState<'' | 'sturen' | 'controleren'>('');
  const [fout, setFout] = useState('');
  const [wacht, setWacht] = useState(0);
  const veld = useRef<HTMLInputElement>(null);
  const wachtend = wacht > 0;

  useEffect(() => {
    if (!wachtend) return;
    const t = setInterval(() => setWacht((w) => Math.max(0, w - 1)), 1000);
    return () => clearInterval(t);
  }, [wachtend]);

  useEffect(() => {
    if (verstuurd) veld.current?.focus();
  }, [verstuurd]);

  async function stuur() {
    if (bezig) return;
    setBezig('sturen');
    setFout('');
    try {
      await tekenApi(`/api/ondertekenen/${token}/code`, 'POST');
      setVerstuurd(true);
      setCode('');
      setWacht(WACHT);
    } catch (e) {
      // Net al een code gestuurd (bv. na verversen): die kan hier gewoon worden ingevuld.
      if (e instanceof TekenApiFout && e.code === 'net_verstuurd') {
        setVerstuurd(true);
        setWacht(WACHT);
      }
      setFout(e instanceof Error ? e.message : 'Er ging iets mis.');
    } finally {
      setBezig('');
      veld.current?.focus();
    }
  }

  async function controleer(waarde: string) {
    if (bezig) return;
    if (waarde.length !== 6) {
      setFout('Vul de 6 cijfers uit de e-mail in.');
      return;
    }
    setBezig('controleren');
    setFout('');
    try {
      await tekenApi(`/api/ondertekenen/${token}/verifieer`, 'POST', { code: waarde });
      router.refresh();
    } catch (e) {
      setFout(e instanceof Error ? e.message : 'Er ging iets mis.');
      setCode('');
      setBezig('');
      // Na het heractiveren van het veld.
      setTimeout(() => veld.current?.focus(), 0);
    }
  }

  return (
    <>
      <h1>{ondertekend ? 'Haal je exemplaar op' : 'Er staat een document voor je klaar'}</h1>
      <p>
        {ondertekend
          ? `Het document “${titel}” is ondertekend. Bevestig je e-mailadres om je exemplaar te downloaden.`
          : `Studio Levant vraagt je om het document “${titel}” te ondertekenen. Bevestig eerst je e-mailadres, zodat alleen jij het document kunt zien.`}
      </p>
      {!verstuurd ? (
        <>
          <button type="button" className="ot-knop" disabled={Boolean(bezig)} onClick={() => void stuur()}>
            {bezig ? 'Versturen…' : 'Stuur me een code'}
          </button>
          <p className="ot-klein">De code gaat naar {email}.</p>
        </>
      ) : (
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void controleer(code);
          }}
        >
          <label className="ot-veld">
            <span>Code uit de e-mail aan {email}</span>
            <input
              ref={veld}
              className="ot-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              readOnly={bezig === 'controleren'}
              aria-invalid={Boolean(fout)}
              aria-describedby={fout ? 'ot-codefout' : undefined}
              onChange={(e) => {
                const c = e.target.value.replace(/\D/g, '').slice(0, 6);
                setCode(c);
                if (c.length === 6 && c !== code) void controleer(c);
              }}
            />
          </label>
          <button type="submit" className="ot-knop" disabled={Boolean(bezig)}>
            {bezig === 'controleren' ? 'Controleren…' : 'Document openen'}
          </button>
          <p className="ot-klein">
            Geen mail ontvangen? Kijk ook bij ongewenste e-mail.{' '}
            <button type="button" className="ot-tekstknop" disabled={wachtend || Boolean(bezig)} onClick={() => void stuur()}>
              {wachtend ? `Nieuwe code over ${wacht} s` : 'Stuur een nieuwe code'}
            </button>
          </p>
        </form>
      )}
      {fout && (
        <p id="ot-codefout" className="ot-fout" role="alert">
          {fout}
        </p>
      )}
    </>
  );
}
