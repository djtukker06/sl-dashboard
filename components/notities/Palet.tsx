'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icoon } from './Bouwstenen';

// Zoekvenster met een lijst eronder (⌘K / Ctrl+K, en "Verplaatsen naar…"): typen filtert, ↑ ↓ kiest,
// Enter opent, Esc sluit. De ouder levert per zoekterm de opties.

export interface PaletOptie {
  id: string;
  label: string;
  /** Kleine tekst erachter of eronder. */
  sub?: string;
  icoon?: React.ReactNode;
  /** Inspringen (mappen in mappen). */
  diepte?: number;
  gekozen?: boolean;
  uit?: boolean;
  doe: () => void;
}
export interface PaletSectie {
  kop?: string;
  opties: PaletOptie[];
}

export function Palet({
  label,
  plaatshouder,
  secties,
  onZoek,
  onSluit,
  leeg,
  bezig = false,
  voet
}: {
  label: string;
  plaatshouder: string;
  secties: (q: string) => PaletSectie[];
  onZoek?: (q: string) => void;
  onSluit: () => void;
  leeg: string;
  bezig?: boolean;
  voet?: React.ReactNode;
}) {
  const id = useId();
  const [q, setQ] = useState('');
  const [actief, setActief] = useState(0);
  const lijst = useRef<HTMLDivElement>(null);
  const invoer = useRef<HTMLInputElement>(null);
  const groepen = useMemo(() => secties(q.trim()).filter((s) => s.opties.length), [secties, q]);
  const plat = groepen.flatMap((g) => g.opties);
  const nu = Math.min(actief, Math.max(0, plat.length - 1));

  // Focus erin, en bij sluiten terug naar waar hij was.
  useEffect(() => {
    const terug = document.activeElement;
    invoer.current?.focus();
    return () => {
      if (terug instanceof HTMLElement && document.contains(terug)) terug.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    lijst.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [nu, q]);

  const kies = (o: PaletOptie | undefined) => {
    if (!o || o.uit) return;
    onSluit();
    o.doe();
  };

  return createPortal(
    <div className="sp-palet-laag" onPointerDown={(e) => e.target === e.currentTarget && onSluit()}>
      <div className="sp-palet" role="dialog" aria-modal="true" aria-label={label}>
        <div className="sp-palet-kop">
          <Icoon naam="zoek" maat={17} />
          <input
            ref={invoer}
            className="sp-palet-veld"
            value={q}
            maxLength={120}
            placeholder={plaatshouder}
            aria-label={label}
            role="combobox"
            aria-expanded="true"
            aria-controls={`${id}-lijst`}
            aria-activedescendant={plat[nu] ? `${id}-${nu}` : undefined}
            onChange={(e) => {
              setQ(e.target.value);
              setActief(0);
              onZoek?.(e.target.value.trim());
            }}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                if (plat.length) setActief((nu + (e.key === 'ArrowDown' ? 1 : plat.length - 1)) % plat.length);
              } else if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault();
                kies(plat[nu]);
              } else if (e.key === 'Escape') {
                e.preventDefault();
                onSluit();
              } else if (e.key === 'Tab') e.preventDefault();
            }}
          />
          <button type="button" className="sp-palet-sluit" onClick={onSluit}>
            Esc
          </button>
        </div>
        <div className="sp-palet-lijst" id={`${id}-lijst`} role="listbox" aria-label={label} ref={lijst} aria-busy={bezig}>
          {plat.length === 0 && <p className="sp-palet-leeg">{bezig ? 'Zoeken…' : leeg}</p>}
          {groepen.map((g, gi) => (
            <div key={g.kop ?? gi} role="group" aria-label={g.kop}>
              {g.kop && <p className="sp-slash-kop">{g.kop}</p>}
              {g.opties.map((o) => {
                const i = plat.indexOf(o);
                return (
                  <button
                    key={o.id}
                    id={`${id}-${i}`}
                    type="button"
                    role="option"
                    tabIndex={-1}
                    aria-selected={i === nu}
                    aria-disabled={o.uit || undefined}
                    className="sp-palet-optie"
                    style={o.diepte ? { paddingLeft: 10 + o.diepte * 18 } : undefined}
                    onPointerMove={() => i !== nu && setActief(i)}
                    onClick={() => kies(o)}
                  >
                    <span className="sp-item-icoon" aria-hidden="true">
                      {o.icoon}
                    </span>
                    <span className="sp-palet-tekst">
                      <span className="sp-palet-label">{o.label}</span>
                      {o.sub && <span className="sp-palet-sub">{o.sub}</span>}
                    </span>
                    {o.gekozen && <Icoon naam="vink" maat={15} />}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
        {voet && <p className="sp-palet-voet">{voet}</p>}
      </div>
    </div>,
    document.body
  );
}
