'use client';

import { useEffect, useRef, useState } from 'react';
import { KLEUR_LABEL, KLEUREN, type Kleur, type NotitieMap, type NotitieTag } from '@/lib/notities/kern';

// Kleine stukken die overal in de Scratchpad terugkomen: iconen, het map-icoon in zijn kleur, een
// tag, een kleurstip, en een knop met een klein venster eronder.

const PADEN = {
  map: 'M3.5 7a2 2 0 0 1 2-2h3.6a2 2 0 0 1 1.5.7l1.1 1.3h6.8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z',
  alles: 'M4.5 6.5h15M4.5 12h15M4.5 17.5h9',
  pin: 'M9 3.5h6l-1 5 3.5 3.5v1.5h-11V12L10 8.5zM12 13.5V20',
  persoon: 'M12 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM5 20c.6-3.6 3.4-5.5 7-5.5s6.4 1.9 7 5.5',
  slot: 'M7 10.5h10a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-5.5a2 2 0 0 1 2-2zM8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5',
  inbox: 'M4 13.5 6.5 5h11L20 13.5V18a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18zM4 13.5h5a3 3 0 0 0 6 0h5',
  prullenbak: 'M4.5 7h15M9.5 7V4.5h5V7M6.5 7l.8 12a1.5 1.5 0 0 0 1.5 1.5h6.4a1.5 1.5 0 0 0 1.5-1.5l.8-12M10 11v5.5M14 11v5.5',
  zoek: 'M11 17.5a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM16 16l4.5 4.5',
  plus: 'M12 5v14M5 12h14',
  meer: 'M5.5 12h.01M12 12h.01M18.5 12h.01',
  pijl: 'm9 6 6 6-6 6',
  tag: 'M4 5.5A1.5 1.5 0 0 1 5.5 4h6l8 8a1.5 1.5 0 0 1 0 2.1l-5.4 5.4a1.5 1.5 0 0 1-2.1 0l-8-8zM8.5 8.5h.01',
  klant: 'M4.5 20V6.5l7-2.5v16M11.5 9.5l8 2V20M3 20h18M7.5 9v.01M7.5 12.5v.01M7.5 16v.01M15.5 14v.01M15.5 17v.01',
  project: 'M4.5 5h4v14h-4zM10.5 5h4v9h-4zM16.5 5h3v11h-3z',
  kleur: 'M12 4c4.7 0 8.5 3.2 8.5 7.2 0 2.7-2 4.3-4.4 4.3h-1.6c-1.2 0-1.9.9-1.5 2 .4 1.3-.2 2.5-1.5 2.5C7 20 3.5 16.5 3.5 12S7.3 4 12 4zM8 11.5h.01M11 8h.01M15.5 8.8h.01',
  verplaats: 'M4 12h12M11.5 7.5 16 12l-4.5 4.5M20 5v14',
  kopie: 'M8.5 8.5h11v11h-11zM15.5 8.5v-4h-11v11h4',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  taak: 'M4.5 4.5h15v15h-15zM8.5 12.2l2.5 2.5 4.7-5',
  potlood: 'm5 19 .8-3.5L15.6 5.7a1.5 1.5 0 0 1 2.1 0l.6.6a1.5 1.5 0 0 1 0 2.1L8.5 18.2z',
  terug: 'M5 9.5h9a5 5 0 0 1 0 10H9M8.5 6 5 9.5 8.5 13',
  kaarten: 'M4.5 4.5h6v6h-6zM13.5 4.5h6v6h-6zM4.5 13.5h6v6h-6zM13.5 13.5h6v6h-6z',
  lijst: 'M8.5 6.5h11M8.5 12h11M8.5 17.5h11M4.5 6.5h.01M4.5 12h.01M4.5 17.5h.01',
  bord: 'M4.5 4.5h4v15h-4zM10 4.5h4v10h-4zM15.5 4.5h4v12.5h-4z',
  vink: 'm5 12.5 4.5 4.5L19 7.5'
} as const;
export type IcoonNaam = keyof typeof PADEN;

export function Icoon({ naam, maat = 16, dik = 1.6 }: { naam: IcoonNaam; maat?: number; dik?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={maat} height={maat} fill="none" stroke="currentColor" strokeWidth={naam === 'meer' ? 2.6 : dik} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PADEN[naam]} />
    </svg>
  );
}

/** De emoji van een map, anders een mapje in de kleur van de map. */
export function MapIcoon({ map, maat = 16 }: { map: Pick<NotitieMap, 'emoji' | 'kleur'>; maat?: number }) {
  if (map.emoji) return <span style={{ fontSize: maat, lineHeight: 1 }}>{map.emoji}</span>;
  return (
    <span className="sp-mapicoon" data-kleur={map.kleur ?? undefined}>
      <Icoon naam="map" maat={maat + 1} />
    </span>
  );
}

export function Stip({ kleur }: { kleur: Kleur | null }) {
  return <span className="sp-stip" data-kleur={kleur ?? undefined} aria-hidden="true" />;
}

export function TagChip({ tag, onWeg, onKlik }: { tag: Pick<NotitieTag, 'naam' | 'kleur'>; onWeg?: () => void; onKlik?: () => void }) {
  return (
    <span className="sp-tag" data-kleur={tag.kleur}>
      {onKlik ? (
        <button type="button" className="sp-tag-naam" onClick={onKlik} title={`Alle notities met “${tag.naam}”`}>
          {tag.naam}
        </button>
      ) : (
        <span className="sp-tag-naam">{tag.naam}</span>
      )}
      {onWeg && (
        <button type="button" className="sp-tag-weg" onClick={onWeg} aria-label={`Tag ${tag.naam} weghalen`}>
          ×
        </button>
      )}
    </span>
  );
}

/** Rij met kleuren; null = geen kleur. */
export function KleurRij({ waarde, onKies, metGeen = true }: { waarde: Kleur | null; onKies: (k: Kleur | null) => void; metGeen?: boolean }) {
  return (
    <div className="sp-kleuren" role="group" aria-label="Kleur">
      {metGeen && (
        <button type="button" className="sp-kleur is-geen" aria-pressed={waarde === null} title="Geen kleur" aria-label="Geen kleur" onClick={() => onKies(null)} />
      )}
      {KLEUREN.map((k) => (
        <button key={k} type="button" className="sp-kleur" data-kleur={k} aria-pressed={waarde === k} title={KLEUR_LABEL[k]} aria-label={KLEUR_LABEL[k]} onClick={() => onKies(k)} />
      ))}
    </div>
  );
}

/** Een knop met een klein venster eronder; sluit bij een klik ernaast of Esc. */
export function Pop({
  knop,
  label,
  klasse = 'sp-meta-knop',
  popKlasse = '',
  children
}: {
  knop: React.ReactNode;
  /** Naam voor schermlezers en tooltip. */
  label: string;
  klasse?: string;
  popKlasse?: string;
  children: (sluit: () => void) => React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const doos = useRef<HTMLDivElement>(null);
  const knopRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const buiten = (e: PointerEvent) => {
      if (doos.current && !doos.current.contains(e.target as Node)) setOpen(false);
    };
    const toets = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      setOpen(false);
      knopRef.current?.focus();
    };
    document.addEventListener('pointerdown', buiten);
    document.addEventListener('keydown', toets);
    return () => {
      document.removeEventListener('pointerdown', buiten);
      document.removeEventListener('keydown', toets);
    };
  }, [open]);

  return (
    <div className="sp-menu" ref={doos}>
      <button ref={knopRef} type="button" className={klasse} aria-haspopup="dialog" aria-expanded={open} aria-label={label} title={label} onClick={() => setOpen((o) => !o)}>
        {knop}
      </button>
      {open && (
        <div className={`sp-pop ${popKlasse}`} role="dialog" aria-label={label}>
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

/** Naam ter plekke wijzigen (map of tag): Enter of ernaast klikken bewaart, Esc niet. */
export function NaamVeld({ waarde, max, label, klasse = '', onKlaar }: { waarde: string; max: number; label: string; klasse?: string; onKlaar: (naam: string | null) => void }) {
  const [t, setT] = useState(waarde);
  const klaar = useRef(false);
  const einde = (naam: string | null) => {
    if (klaar.current) return;
    klaar.current = true;
    const schoon = naam?.trim();
    onKlaar(schoon && schoon !== waarde ? schoon : null);
  };
  return (
    <input
      className={`sp-naamveld ${klasse}`}
      value={t}
      maxLength={max}
      aria-label={label}
      autoFocus
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setT(e.target.value)}
      onBlur={() => einde(t)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') einde(t);
        else if (e.key === 'Escape') einde(null);
      }}
    />
  );
}
