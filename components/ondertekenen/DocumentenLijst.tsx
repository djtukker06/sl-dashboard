'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import type { DocumentRegel } from '@/lib/ondertekenen/model';
import { momentDatum } from '@/lib/ondertekenen/tekst';
import { DocStatus } from './DocStatus';

const FILTERS = [
  { id: 'alles', label: 'Alles', past: () => true },
  { id: 'open', label: 'Wacht op handtekening', past: (d: DocumentRegel) => d.status === 'verzonden' || d.status === 'bekeken' },
  { id: 'ondertekend', label: 'Ondertekend', past: (d: DocumentRegel) => d.status === 'ondertekend' },
  { id: 'concept', label: 'Concepten', past: (d: DocumentRegel) => d.status === 'concept' },
  { id: 'gesloten', label: 'Verlopen of ingetrokken', past: (d: DocumentRegel) => d.status === 'verlopen' || d.status === 'ingetrokken' }
] as const;

function datumRegel(d: DocumentRegel): string {
  if (d.ondertekendOp) return `Ondertekend ${momentDatum(d.ondertekendOp)}`;
  if (d.status === 'verlopen') return `Verlopen ${momentDatum(d.verlooptOp!)}`;
  if (d.status === 'verzonden' || d.status === 'bekeken') return `Geldig t/m ${momentDatum(d.verlooptOp!)}`;
  return `Gemaakt ${momentDatum(d.aangemaaktOp)}`;
}

export function DocumentenLijst({ documenten }: { documenten: DocumentRegel[] }) {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['id']>('alles');
  const [q, setQ] = useState('');

  const gevonden = useMemo(() => {
    const z = q.trim().toLowerCase();
    return z ? documenten.filter((d) => [d.titel, d.ontvangerNaam, d.ontvangerEmail, d.klant?.naam].some((t) => t?.toLowerCase().includes(z))) : documenten;
  }, [documenten, q]);
  const zichtbaar = gevonden.filter(FILTERS.find((f) => f.id === filter)!.past);

  if (!documenten.length) {
    return (
      <div className="dc-leeg">
        <p className="db-melding-titel">Nog geen documenten</p>
        <p className="db-melding-tekst">Maak een overeenkomst uit een sjabloon en stuur hem ter ondertekening. De ontvanger tekent online, zonder account.</p>
        <Link href="/documenten/nieuw" className="db-knop db-knop-primair">
          Nieuw document
        </Link>
      </div>
    );
  }

  return (
    <>
      <div className="dc-balk">
        <div className="dc-filters" role="group" aria-label="Filter op status">
          {FILTERS.map((f) => {
            const n = gevonden.filter(f.past).length;
            return (
              <button key={f.id} type="button" className={`kp-chip${filter === f.id ? ' is-aan' : ''}`} aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>
                {f.label} <span className="dc-teller">{n}</span>
              </button>
            );
          })}
        </div>
        <input type="search" className="ag-veld dc-zoek" placeholder="Zoek op bedrijf of naam" aria-label="Zoeken" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      {zichtbaar.length === 0 ? (
        <p className="kp-leeg">Geen documenten gevonden.</p>
      ) : (
        <ul className="dc-lijst">
          {zichtbaar.map((d) => (
            <li key={d.id} className="dc-rij">
              <Link href={`/documenten/${d.id}`} className="dc-rij-link">
                <span className="dc-rij-hoofd">
                  <span className="dc-rij-titel">{d.titel}</span>
                  <span className="dc-rij-sub">{[d.ontvangerNaam, d.ontvangerEmail].filter(Boolean).join(', ') || 'Ontvanger nog niet ingevuld'}</span>
                </span>
                <span className="dc-rij-datum">{datumRegel(d)}</span>
                <DocStatus status={d.status} />
              </Link>
              {d.status === 'ondertekend' ? (
                <a className="ag-icoonknop dc-rij-actie" href={`/api/documenten/${d.id}/pdf?download=1`} aria-label={`PDF van ${d.titel} downloaden`} title="PDF downloaden">
                  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M12 4v11M7.5 11 12 15.5 16.5 11M5 20h14" />
                  </svg>
                </a>
              ) : (
                <span className="dc-rij-actie" aria-hidden="true" />
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
