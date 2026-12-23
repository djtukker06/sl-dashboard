'use client';

import { useState } from 'react';
import { normaliseer, TAG_NAAM_MAX, type NotitieTag } from '@/lib/notities/kern';
import { volgendeKleur } from '@/lib/notities/ordenen';
import { Icoon, TagChip } from './Bouwstenen';
import { useScratchpad } from './ScratchpadContext';

/** Tags aan- en uitvinken, of ter plekke een nieuwe maken (typen + Enter). */
export function TagKiezer({ gekozen, onWissel }: { gekozen: string[]; onWissel: (tag: NotitieTag, aan: boolean) => void }) {
  const { tags, maakTag, tagMenu } = useScratchpad();
  const [q, setQ] = useState('');
  const [bezig, setBezig] = useState(false);
  const [actief, setActief] = useState(0);
  const naam = q.replace(/^#+/, '').trim();
  const term = normaliseer(naam);
  const lijst = tags.filter((t) => normaliseer(t.naam).includes(term));
  const kanMaken = naam.length > 0 && !tags.some((t) => normaliseer(t.naam) === term);
  const aantal = lijst.length + (kanMaken ? 1 : 0);
  const nu = Math.min(actief, Math.max(0, aantal - 1));

  async function maak() {
    if (bezig || !kanMaken) return;
    setBezig(true);
    const t = await maakTag(naam);
    setBezig(false);
    if (!t) return;
    setQ('');
    onWissel(t, true);
  }

  return (
    <div className="sp-tagkiezer">
      <input
        className="ag-veld"
        autoFocus
        value={q}
        maxLength={TAG_NAAM_MAX + 1}
        placeholder="Zoek of maak een tag…"
        aria-label="Zoek of maak een tag"
        onChange={(e) => {
          setQ(e.target.value);
          setActief(0);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            if (aantal) setActief((nu + (e.key === 'ArrowDown' ? 1 : aantal - 1)) % aantal);
          } else if (e.key === 'Enter') {
            e.preventDefault();
            const t = lijst[nu];
            if (t) onWissel(t, !gekozen.includes(t.id));
            else void maak();
          }
        }}
      />
      <div className="sp-tagkiezer-lijst" role="listbox" aria-label="Tags" aria-multiselectable="true">
        {lijst.map((t, i) => {
          const aan = gekozen.includes(t.id);
          return (
            <div key={t.id} className={`sp-tagkiezer-rij${i === nu ? ' is-actief' : ''}`} onContextMenu={(e) => tagMenu(e, t)} onPointerMove={() => i !== nu && setActief(i)}>
              <button type="button" role="option" aria-selected={aan} className="sp-tagkiezer-optie" onClick={() => onWissel(t, !aan)}>
                <span className="sp-vink" aria-hidden="true">
                  {aan && <Icoon naam="vink" maat={13} dik={2.4} />}
                </span>
                <TagChip tag={t} />
              </button>
            </div>
          );
        })}
        {kanMaken && (
          <button type="button" className={`sp-tagkiezer-optie sp-tagkiezer-nieuw${nu === lijst.length ? ' is-actief' : ''}`} disabled={bezig} onClick={() => void maak()}>
            <Icoon naam="plus" maat={14} /> Maak <TagChip tag={{ naam, kleur: volgendeKleur(tags) }} />
          </button>
        )}
        {!aantal && <p className="sp-palet-leeg">Nog geen tags. Typ een naam om er een te maken.</p>}
      </div>
    </div>
  );
}
