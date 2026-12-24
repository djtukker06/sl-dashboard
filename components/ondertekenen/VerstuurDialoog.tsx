'use client';

import Link from 'next/link';
import { useState } from 'react';
import { CrmDialoog } from '@/components/crm/CrmDialoog';
import type { Afzender } from '@/lib/ondertekenen/model';
import { Kies } from '@/components/Kies';
import { tekenApi } from './client';
import { LinkVeld } from './LinkVeld';

const DAGEN = [7, 14, 30];

export function VerstuurDialoog({
  id,
  naam,
  email,
  afzenders,
  opnieuw,
  codeVast,
  openPlekken,
  onSluit,
  onKlaar
}: {
  id: string;
  naam: string;
  email: string;
  afzenders: Afzender[];
  /** Dezelfde link nog eens sturen in plaats van de eerste keer versturen. */
  opnieuw: boolean;
  /** Bij opnieuw: of dit document een code vraagt (ligt vast sinds het versturen). */
  codeVast: boolean;
  /** Hoeveel plekken met voorbeeldtekst of een leeg screenshotvak er nog in staan. */
  openPlekken: number;
  onSluit: () => void;
  onKlaar: (melding: string) => void;
}) {
  const heeftInbox = afzenders.length > 0;
  const [mailen, setMailen] = useState(heeftInbox);
  const [mailboxId, setMailboxId] = useState(afzenders[0]?.id ?? '');
  const [bericht, setBericht] = useState('');
  const [dagen, setDagen] = useState(14);
  const [code, setCode] = useState(opnieuw ? codeVast : heeftInbox);
  const [bezig, setBezig] = useState(false);
  const [fout, setFout] = useState('');
  const [klaar, setKlaar] = useState<{ url: string; mailFout: string | null } | null>(null);

  async function verstuur(e: React.FormEvent) {
    e.preventDefault();
    if (bezig) return;
    setBezig(true);
    setFout('');
    try {
      const r = await tekenApi<{ url: string; mailFout: string | null }>(`/api/documenten/${id}/versturen`, 'POST', {
        mailboxId: mailen || code ? mailboxId || null : null,
        mailen,
        bericht,
        dagen,
        code,
        opnieuw
      });
      if (mailen && !r.mailFout) onKlaar(`Verstuurd naar ${email}.`);
      else setKlaar(r);
    } catch (err) {
      setFout(err instanceof Error ? err.message : 'Er ging iets mis.');
    } finally {
      setBezig(false);
    }
  }

  if (klaar) {
    return (
      <CrmDialoog titel="De link is klaar" onSluit={() => onKlaar('')}>
        {klaar.mailFout && (
          <p className="ag-fout" role="alert">
            De e-mail is niet verstuurd: {klaar.mailFout} Het document staat wel klaar; deel de link zelf of stuur hem later opnieuw.
          </p>
        )}
        <p className="dc-dialoog-tekst">Deel deze persoonlijke link alleen met {naam}. Wie de link heeft, kan het document openen{code ? ' zodra de code uit de e-mail klopt' : ''}.</p>
        <LinkVeld url={klaar.url} />
        <div className="kp-form-acties">
          <button type="button" className="db-knop db-knop-primair" onClick={() => onKlaar('')}>
            Klaar
          </button>
        </div>
      </CrmDialoog>
    );
  }

  return (
    <CrmDialoog titel={opnieuw ? 'Opnieuw sturen' : 'Versturen ter ondertekening'} onSluit={onSluit}>
      <form className="kp-form" onSubmit={verstuur}>
        <p className="dc-naar">
          <strong>{naam}</strong>
          <span>{email}</span>
        </p>
        {!opnieuw && openPlekken > 0 && (
          <p className="dc-let-op">
            Er {openPlekken === 1 ? 'staat' : 'staan'} nog {openPlekken} {openPlekken === 1 ? 'plek' : 'plekken'} met voorbeeldtekst in. De ontvanger ziet tekst tussen [haken] precies zo; lege screenshotvakken laten we weg.{' '}
            <Link href={`/documenten/${id}/bewerken`}>Document afmaken</Link>
          </p>
        )}
        <div className="dc-veld">
          <span id="dc-hoe">Hoe verstuur je de link?</span>
          <div className="ag-segment" role="group" aria-labelledby="dc-hoe">
            <button type="button" className={mailen ? 'is-aan' : ''} aria-pressed={mailen} disabled={!heeftInbox} onClick={() => setMailen(true)}>
              Per e-mail
            </button>
            <button type="button" className={mailen ? '' : 'is-aan'} aria-pressed={!mailen} onClick={() => setMailen(false)}>
              Ik deel hem zelf
            </button>
          </div>
          {!heeftInbox && (
            <p className="dc-hint">
              Mailen kan zodra je een inbox hebt gekoppeld via <Link href="/account">Account &amp; mail</Link>.
            </p>
          )}
        </div>
        {heeftInbox && (mailen || code) && (
          <label className="dc-veld">
            <span>Vanuit inbox</span>
            <Kies className="ag-veld" value={mailboxId} onChange={(e) => setMailboxId(e.target.value)}>
              {afzenders.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label} ({a.email})
                </option>
              ))}
            </Kies>
          </label>
        )}
        {mailen && (
          <label className="dc-veld">
            <span>
              Persoonlijk bericht <em>(optioneel)</em>
            </span>
            <textarea className="ag-veld" rows={3} maxLength={2000} value={bericht} onChange={(e) => setBericht(e.target.value)} />
          </label>
        )}
        <div className="dc-veld">
          <span id="dc-geldig">Link geldig</span>
          <div className="ag-segment" role="group" aria-labelledby="dc-geldig">
            {DAGEN.map((d) => (
              <button key={d} type="button" className={dagen === d ? 'is-aan' : ''} aria-pressed={dagen === d} onClick={() => setDagen(d)}>
                {d} dagen
              </button>
            ))}
          </div>
        </div>
        {!opnieuw && heeftInbox && (
          <label className="dc-vink">
            <input type="checkbox" checked={code} onChange={(e) => setCode(e.target.checked)} />
            <span>
              <strong>Vraag een code per e-mail</strong>
              <small>De ontvanger ziet het document pas na een code die naar {email} gaat. Zo weet je dat die persoon echt bij dit adres kan.</small>
            </span>
          </label>
        )}
        {!opnieuw && <p className="dc-hint">Na versturen ligt de tekst vast. Iets wijzigen kan dan alleen met een nieuwe versie.</p>}
        {fout && (
          <p className="ag-fout" role="alert">
            {fout}
          </p>
        )}
        <div className="kp-form-acties">
          <button type="button" className="db-knop" onClick={onSluit}>
            Annuleren
          </button>
          <button type="submit" className="db-knop db-knop-primair" disabled={bezig}>
            {bezig ? 'Bezig…' : mailen ? 'Versturen' : 'Link maken'}
          </button>
        </div>
      </form>
    </CrmDialoog>
  );
}
