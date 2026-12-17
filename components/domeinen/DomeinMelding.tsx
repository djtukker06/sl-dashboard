'use client';

import { useEffect, useState } from 'react';
import type { Domein } from '@/lib/domeinen/kern';
import { DOMEINEN_EVENT } from './DomeinKnop';

// Domeincheck (migratie 0047): zodra een gevolgd domein vrij is, staat rechtsonder (bij de
// betaalcheck) een opvallende melding. "Weghalen" stopt het volgen van dat domein (geregeld of
// niet meer nodig); "Later" verbergt hem alleen tot het tabblad dicht gaat, want een vrij
// domein kan zo weer weg zijn.

const LATER_SLEUTEL = 'sl-domeinen-later';

function verborgen(): string[] {
  try {
    return JSON.parse(sessionStorage.getItem(LATER_SLEUTEL) ?? '[]') as string[];
  } catch {
    return [];
  }
}

export function DomeinMelding() {
  const [vrij, setVrij] = useState<Domein[]>([]);
  const [bezig, setBezig] = useState(false);

  useEffect(() => {
    let weg = false;
    const laden = async () => {
      try {
        const res = await fetch('/api/domeinen', { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as { domeinen?: Domein[] };
        const later = verborgen();
        if (!weg) setVrij((data.domeinen ?? []).filter((d) => d.status === 'vrij' && !later.includes(d.id)));
      } catch {
        /* geen verbinding: volgende keer */
      }
    };
    const t = setTimeout(laden, 0);
    window.addEventListener(DOMEINEN_EVENT, laden);
    return () => {
      weg = true;
      clearTimeout(t);
      window.removeEventListener(DOMEINEN_EVENT, laden);
    };
  }, []);

  const huidig = vrij[0];
  if (!huidig) return null;

  function later() {
    try {
      sessionStorage.setItem(LATER_SLEUTEL, JSON.stringify([...verborgen(), ...vrij.map((d) => d.id)]));
    } catch {
      /* geen opslag: alleen voor deze pagina */
    }
    setVrij([]);
  }

  async function weghalen() {
    setBezig(true);
    await fetch(`/api/domeinen?id=${huidig.id}`, { method: 'DELETE' }).catch(() => null);
    setVrij((l) => l.slice(1));
    setBezig(false);
    window.dispatchEvent(new CustomEvent(DOMEINEN_EVENT));
  }

  const titelId = `domein-${huidig.id}`;
  return (
    <aside className="betaalcheck dc-melding" role="alert" aria-labelledby={titelId}>
      <div className="betaalcheck-kop">
        <span className="bh-label">Domeincheck{vrij.length > 1 ? ` · 1 van ${vrij.length}` : ''}</span>
        <button type="button" className="betaalcheck-sluit" onClick={later} aria-label="Later" title="Later">
          &times;
        </button>
      </div>
      <p id={titelId} className="betaalcheck-vraag">
        <strong className="dc-melding-domein">{huidig.domein}</strong> is vrij!
      </p>
      <p className="betaalcheck-sub">
        {huidig.detail ? `${huidig.detail.charAt(0).toUpperCase()}${huidig.detail.slice(1)}. ` : 'Niet meer geregistreerd. '}
        Registreer hem snel bij je registrar.
      </p>
      <div className="betaal-form-knoppen">
        <button type="button" className="db-knop db-knop-primair" onClick={weghalen} disabled={bezig} title="Niet meer volgen">
          {bezig ? 'Bezig…' : 'Geregeld, weghalen'}
        </button>
        <button type="button" className="ag-link-knop" onClick={later} disabled={bezig}>
          Later
        </button>
      </div>
    </aside>
  );
}
