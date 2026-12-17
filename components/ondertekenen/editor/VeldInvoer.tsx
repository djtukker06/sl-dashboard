'use client';

import type { VeldDef } from '@/lib/ondertekenen/model';
import { normaliseerBedrag } from '@/lib/ondertekenen/tekst';

/** Het invoerveld van één documentveld in het zijpaneel. */
export function VeldInvoer({ def, waarde, fout, zet, klaar }: { def: VeldDef; waarde: string; fout?: string; zet: (w: string) => void; klaar: () => void }) {
  const id = `dc-${def.id}`;
  if (def.soort === 'keuze') {
    return (
      <div className="dc-veld" id={id} tabIndex={-1}>
        <span id={`${id}-label`}>{def.label}</span>
        <div className="ag-segment" role="group" aria-labelledby={`${id}-label`}>
          {def.opties!.map((o) => (
            <button key={o.waarde} type="button" className={waarde === o.waarde ? 'is-aan' : ''} aria-pressed={waarde === o.waarde} onClick={() => zet(o.waarde)}>
              {o.label}
            </button>
          ))}
        </div>
      </div>
    );
  }
  return (
    <div className="dc-veld">
      <label htmlFor={id}>
        {def.label}
        {!def.verplicht && <em> (optioneel)</em>}
      </label>
      <div className={def.soort === 'bedrag' ? 'dc-bedrag' : undefined}>
        <input
          id={id}
          aria-invalid={Boolean(fout)}
          aria-describedby={fout ? `${id}-hulp` : undefined}
          className="ag-veld"
          type={def.soort === 'datum' ? 'date' : def.soort === 'email' ? 'email' : 'text'}
          inputMode={def.soort === 'bedrag' ? 'decimal' : undefined}
          autoComplete="off"
          maxLength={def.soort === 'datum' ? undefined : (def.max ?? 200)}
          placeholder={def.placeholder}
          value={waarde}
          onChange={(e) => zet(e.target.value)}
          onBlur={() => {
            const b = def.soort === 'bedrag' ? normaliseerBedrag(waarde) : null;
            if (b && b !== waarde) zet(b);
            klaar();
          }}
        />
      </div>
      {fout && (
        <p id={`${id}-hulp`} className="dc-veldfout">
          {fout}
        </p>
      )}
    </div>
  );
}
