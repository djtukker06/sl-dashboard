'use client';

import { useEffect, useRef, useState } from 'react';
import type { Domein } from '@/lib/domeinen/kern';

// Domeincheck (migratie 0047): knop "Domeinen" in de kop van het dashboard. Opent een klein
// venster om bezette domeinen te volgen; de server controleert ze elke 3 uur (RDAP) en
// DomeinMelding laat rechtsonder zien wanneer er één vrijkomt.

export const DOMEINEN_EVENT = 'sl-domeinen-gewijzigd';

const tijd = (iso: string | null) =>
  iso ? new Intl.DateTimeFormat('nl-NL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Amsterdam' }).format(new Date(iso)) : null;

function statusLabel(d: Domein) {
  if (d.status === 'vrij') return { tekst: 'Vrij', klasse: 'is-betaald' };
  if (d.status === 'bezet') return d.detail ? { tekst: 'In opheffing', klasse: 'is-deels' } : { tekst: 'Bezet', klasse: '' };
  return { tekst: 'Nog niet gecontroleerd', klasse: '' };
}

export function DomeinKnop() {
  const venster = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [domeinen, setDomeinen] = useState<Domein[] | null>(null);
  const [invoer, setInvoer] = useState('');
  const [bezig, setBezig] = useState(false);
  const [fout, setFout] = useState<string | null>(null);

  async function laden() {
    try {
      const res = await fetch('/api/domeinen', { cache: 'no-store' });
      const data = (await res.json().catch(() => ({}))) as { domeinen?: Domein[]; migratie?: boolean; error?: string };
      if (!res.ok) throw new Error(data.error);
      setDomeinen(data.domeinen ?? []);
      if (data.migratie === false) setFout('De domeincheck werkt pas na migratie 0047 (supabase/UITVOEREN_0047.sql).');
    } catch (e) {
      setFout(e instanceof Error && e.message ? e.message : 'Laden mislukt.');
    }
  }

  useEffect(() => {
    // Laden in een callback, niet synchroon in het effect.
    const t = setTimeout(laden, 0);
    const opnieuw = () => void laden();
    window.addEventListener(DOMEINEN_EVENT, opnieuw);
    return () => {
      clearTimeout(t);
      window.removeEventListener(DOMEINEN_EVENT, opnieuw);
    };
  }, []);

  function gewijzigd() {
    window.dispatchEvent(new CustomEvent(DOMEINEN_EVENT));
  }

  async function toevoegen(e: React.FormEvent) {
    e.preventDefault();
    if (!invoer.trim() || bezig) return;
    setBezig(true);
    setFout(null);
    try {
      const res = await fetch('/api/domeinen', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ domein: invoer })
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setFout(data.error ?? 'Toevoegen mislukt.');
        return;
      }
      setInvoer('');
      gewijzigd();
    } catch {
      setFout('Geen verbinding. Probeer het opnieuw.');
    } finally {
      setBezig(false);
    }
  }

  async function weghalen(d: Domein) {
    setFout(null);
    setDomeinen((l) => l?.filter((x) => x.id !== d.id) ?? l);
    const res = await fetch(`/api/domeinen?id=${d.id}`, { method: 'DELETE' }).catch(() => null);
    if (!res?.ok) setFout(`${d.domein} weghalen mislukt.`);
    gewijzigd();
  }

  const vrij = domeinen?.filter((d) => d.status === 'vrij').length ?? 0;

  return (
    <>
      <button
        type="button"
        className={`db-knop${vrij ? ' dc-knop-vrij' : ''}`}
        title="Bezette domeinen volgen: je krijgt een melding zodra er één vrijkomt"
        onClick={() => {
          setOpen(true);
          venster.current?.showModal();
        }}
      >
        Domeinen{vrij ? ` · ${vrij} vrij` : domeinen?.length ? ` (${domeinen.length})` : ''}
      </button>
      <dialog
        ref={venster}
        className="betaal-venster dc-venster"
        aria-labelledby="dc-titel"
        onClose={() => setOpen(false)}
        onClick={(e) => {
          if (e.target === e.currentTarget) venster.current?.close();
        }}
      >
        {open && (
          <div className="betaal-venster-inhoud">
            <div className="betaalcheck-kop">
              <h3 id="dc-titel" className="betaal-titel">
                Domeincheck
              </h3>
              <button type="button" className="betaalcheck-sluit" onClick={() => venster.current?.close()} aria-label="Sluiten">
                &times;
              </button>
            </div>
            <p className="betaal-sub">Zet hier een bezet domein. Elke 3 uur kijken we of hij nog geregistreerd is; komt hij vrij, dan zie je dat meteen in beeld.</p>
            <form className="dc-form" onSubmit={toevoegen}>
              <input
                className="ag-veld"
                value={invoer}
                onChange={(e) => setInvoer(e.target.value)}
                placeholder="voorbeeld.nl"
                aria-label="Domein"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                autoFocus
              />
              <button type="submit" className="db-knop db-knop-primair" disabled={bezig || !invoer.trim()}>
                {bezig ? 'Controleren…' : 'Volgen'}
              </button>
            </form>
            {fout && (
              <p className="betaal-fout" role="alert">
                {fout}
              </p>
            )}
            {domeinen && domeinen.length > 0 && (
              <ul className="dc-lijst">
                {domeinen.map((d) => {
                  const s = statusLabel(d);
                  const wanneer = tijd(d.gecontroleerd_op);
                  return (
                    <li key={d.id}>
                      <span className="dc-naam">
                        <strong>{d.domein}</strong>
                        {wanneer && <small>gecontroleerd {wanneer}</small>}
                      </span>
                      <span className={`betaal-pill ${s.klasse}`} title={d.detail ?? undefined}>
                        {s.tekst}
                      </span>
                      <button type="button" className="betaalcheck-sluit" onClick={() => weghalen(d)} aria-label={`${d.domein} niet meer volgen`} title="Niet meer volgen">
                        &times;
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </dialog>
    </>
  );
}
