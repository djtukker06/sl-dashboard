'use client';

import { useMemo, useState } from 'react';
import type { Project } from '@/lib/agenda/types';
import { FASE_NAMEN, TRAJECTEN, dagNr, maandagNr, nrDag, past, periodeTekst, weekTekst, type Dicht, type Rij, type Traject } from '@/lib/planning/kern';
import { CrmDialoog, crmApi } from '@/components/crm/CrmDialoog';
import { Kies } from '@/components/Kies';
import { TrajectVoorbeeld, WieKiezer } from './Paneel';

/** Wat er bij "+ Strook" al vaststaat (bv. getekend op de regel van een persoon). */
export interface StrookStart {
  van: string;
  tot: string;
  personen: string[];
  projectId?: string | null;
}

export interface StrookKeuze {
  /** 'p:<project>' of een rij-id. */
  sleutel: string;
  traject: Traject | null;
  titel: string;
  van: string;
  tot: string;
  personen: string[];
}

/** "+ Strook": project, losse strook of heel traject, begin en lengte. */
export function NieuweStrook({
  start,
  opties,
  dicht,
  onMaak,
  onSluit
}: {
  start: StrookStart;
  opties: { sleutel: string; naam: string; sub: string; ingepland: boolean }[];
  dicht: Dicht[];
  onMaak: (k: StrookKeuze) => void;
  onSluit: () => void;
}) {
  const [sleutel, setSleutel] = useState(opties.find((o) => o.sleutel === `p:${start.projectId}`)?.sleutel ?? '');
  const [traject, setTraject] = useState('');
  const [titel, setTitel] = useState('');
  const [van, setVan] = useState(start.van);
  const [weken, setWeken] = useState(Math.max(1, Math.round((dagNr(start.tot) - dagNr(start.van) + 1) / 7)));
  const [personen, setPersonen] = useState(start.personen);
  const [fout, setFout] = useState('');
  const t = TRAJECTEN.find((x) => x.id === traject) ?? null;
  // Zolang begin en lengte niet zijn aangepast blijft precies staan wat je tekende.
  const oorspronkelijk = van === start.van && weken === Math.max(1, Math.round((dagNr(start.tot) - dagNr(start.van) + 1) / 7));
  const tot = oorspronkelijk ? start.tot : nrDag(maandagNr(dagNr(van)) + weken * 7 - 1);

  return (
    <CrmDialoog titel="Inplannen" onSluit={onSluit}>
      <form
        className="kp-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (!sleutel) return setFout('Kies een project.');
          onMaak({ sleutel, traject: t, titel: titel.replace(/\s+/g, ' ').trim(), van, tot, personen });
        }}
      >
        <label className="ag-label">
          Project
          <Kies className="ag-veld" value={sleutel} onChange={(e) => setSleutel(e.target.value)}>
            <option value="">Kies een project…</option>
            {[true, false].map((ingepland) => {
              const deel = opties.filter((o) => o.ingepland === ingepland);
              return deel.length ? (
                <optgroup key={String(ingepland)} label={ingepland ? 'In de planning' : 'Nog niet ingepland'}>
                  {deel.map((o) => (
                    <option key={o.sleutel} value={o.sleutel}>
                      {o.naam}
                      {o.sub && o.sub !== o.naam ? ` · ${o.sub}` : ''}
                    </option>
                  ))}
                </optgroup>
              ) : null;
            })}
          </Kies>
        </label>
        <label className="ag-label">
          Wat
          <Kies className="ag-veld" value={traject} onChange={(e) => setTraject(e.target.value)}>
            <option value="">Eén strook</option>
            {TRAJECTEN.map((x) => (
              <option key={x.id} value={x.id}>
                Heel traject: {x.naam}
              </option>
            ))}
          </Kies>
        </label>
        {!t && (
          <div className="ag-label">
            <span>Naam (optioneel)</span>
            <input className="ag-veld" aria-label="Naam" value={titel} maxLength={120} placeholder="Bijv. Ontwerp" onChange={(e) => setTitel(e.target.value)} />
            <div className="tk-snel">
              {FASE_NAMEN.map((f) => (
                <button key={f} type="button" className={`tk-snel-knop${titel === f ? ' is-aan' : ''}`} onClick={() => setTitel(f)}>
                  {f}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="kp-form-rij">
          <label className="ag-label">
            Vanaf
            <input className="ag-veld" type="date" value={van} min="2000-01-01" max="2100-12-31" onChange={(e) => e.target.value && setVan(e.target.value)} />
          </label>
          {!t && (
            <label className="ag-label">
              Aantal weken
              <input className="ag-veld" type="number" min={1} max={104} value={weken} onChange={(e) => setWeken(Math.min(104, Math.max(1, Number(e.target.value) || 1)))} />
            </label>
          )}
        </div>
        {t ? (
          <TrajectVoorbeeld traject={t} vanaf={van} dicht={dicht} />
        ) : (
          <p className="kp-uitleg">
            {weekTekst(van, tot)} · {periodeTekst(van, tot)}
          </p>
        )}
        <div className="ag-label">
          <span>Wie (optioneel)</span>
          <WieKiezer waarde={personen} onChange={setPersonen} />
        </div>
        {fout && (
          <p className="ag-fout" role="alert">
            {fout}
          </p>
        )}
        <div className="kp-form-acties">
          <button type="button" className="db-knop" onClick={onSluit}>
            Annuleren
          </button>
          <button type="submit" className="db-knop db-knop-primair">
            Inplannen
          </button>
        </div>
      </form>
    </CrmDialoog>
  );
}

const NIEUW = 'nieuw';
const NIEUW_KLANT = 'nieuw-klant';

/**
 * Rijen zonder project (bv. uit de oude strokenplanning) in één keer koppelen: aan een bestaand
 * project, of aan een nieuw project (bij de gevonden klant, een nieuwe klant of zonder klant).
 */
export function Koppelen({
  rijen,
  projecten,
  bezet,
  klanten,
  onKoppel,
  onSluit
}: {
  rijen: Rij[];
  projecten: Project[];
  /** Projecten die al een rij hebben. */
  bezet: Set<string>;
  klanten: Record<string, string>;
  /** Koppelt en geeft pas terug als het is opgeslagen. */
  onKoppel: (paren: { rij: Rij; project: Project }[]) => Promise<void>;
  onSluit: () => void;
}) {
  const vrij = useMemo(() => projecten.filter((p) => !bezet.has(p.id)), [projecten, bezet]);
  const kansen = (r: Rij) =>
    vrij
      .map((p) => ({ p, score: past(r, p) + (p.status === 'afgerond' ? -0.5 : 0) }))
      .sort((a, b) => b.score - a.score || a.p.naam.localeCompare(b.p.naam, 'nl'));
  const [keuze, setKeuze] = useState<Record<string, string>>(() => {
    const gebruikt = new Set<string>();
    return Object.fromEntries(
      rijen.map((r) => {
        const [a, b] = kansen(r).filter((x) => x.score > 0 && !gebruikt.has(x.p.id));
        // Alleen vooraf invullen als er één duidelijk de beste is.
        if (a && (!b || a.score > b.score)) {
          gebruikt.add(a.p.id);
          return [r.id, a.p.id];
        }
        return [r.id, !a && r.klantId && klanten[r.klantId] ? NIEUW : ''];
      })
    );
  });
  const [bezig, setBezig] = useState(false);
  const [fout, setFout] = useState('');
  const gekozen = rijen.filter((r) => keuze[r.id]);
  const dubbel = gekozen.some((r) => gekozen.some((x) => x.id !== r.id && keuze[x.id] === keuze[r.id] && !keuze[r.id].startsWith(NIEUW)));

  async function koppel(e: React.FormEvent) {
    e.preventDefault();
    if (dubbel) return setFout('Eén project kan maar bij één rij horen.');
    setBezig(true);
    setFout('');
    const paren: { rij: Rij; project: Project }[] = [];
    let melding = '';
    for (const r of gekozen) {
      const k = keuze[r.id];
      if (!k.startsWith(NIEUW)) {
        const p = vrij.find((x) => x.id === k);
        if (p) paren.push({ rij: r, project: p });
        continue;
      }
      try {
        const klant = k === NIEUW_KLANT ? { klantNaam: r.naam } : { klantId: r.klantId && klanten[r.klantId] ? r.klantId : null };
        const { project } = await crmApi<{ project: Project }>('/api/projecten', 'POST', { naam: r.naam, status: 'voorbereiding', ...klant });
        paren.push({ rij: r, project });
      } catch (err) {
        melding = `${r.naam}: ${err instanceof Error ? err.message : 'niet gelukt.'}`;
        break;
      }
    }
    // Wat wel lukte (ook net gemaakte projecten) altijd koppelen.
    try {
      if (paren.length) await onKoppel(paren);
    } catch (err) {
      melding = err instanceof Error ? err.message : 'Koppelen mislukt.';
    }
    setBezig(false);
    if (melding) setFout(melding);
    else onSluit();
  }

  return (
    <CrmDialoog titel="Rijen aan projecten koppelen" onSluit={onSluit}>
      <form className="kp-form" onSubmit={koppel}>
        <p className="kp-uitleg">Deze rijen hangen nog niet aan een project. Waar één project duidelijk past, is het al ingevuld. Controleer het even.</p>
        <ul className="pl-koppellijst">
          {rijen.map((r) => {
            const klant = r.klantId ? klanten[r.klantId] : null;
            const lijst = kansen(r);
            const goed = lijst.filter((x) => x.score > 0);
            const rest = lijst.filter((x) => x.score <= 0);
            const optie = ({ p }: { p: Project }) => (
              <option key={p.id} value={p.id}>
                {p.klantNaam && p.klantNaam !== p.naam ? `${p.klantNaam} · ` : ''}
                {p.naam}
                {p.status === 'afgerond' ? ' (afgerond)' : ''}
              </option>
            );
            return (
              <li key={r.id}>
                <span className="pl-koppelnaam">
                  <i className="pl-stip" data-kleur={r.kleur} />
                  {r.naam}
                </span>
                <Kies className="ag-veld" aria-label={`Project voor ${r.naam}`} value={keuze[r.id] ?? ''} onChange={(e) => setKeuze({ ...keuze, [r.id]: e.target.value })}>
                  <option value="">Nu niet</option>
                  <optgroup label="Nieuw project">
                    <option value={NIEUW}>{klant ? `Nieuw project bij ${klant}` : 'Nieuw project, zonder klant'}</option>
                    {!klant && <option value={NIEUW_KLANT}>Nieuw project en nieuwe klant</option>}
                  </optgroup>
                  {goed.length > 0 && <optgroup label="Past waarschijnlijk">{goed.map(optie)}</optgroup>}
                  {rest.length > 0 && <optgroup label="Andere projecten">{rest.map(optie)}</optgroup>}
                </Kies>
              </li>
            );
          })}
        </ul>
        {fout && (
          <p className="ag-fout" role="alert">
            {fout}
          </p>
        )}
        <div className="kp-form-acties">
          <button type="button" className="db-knop" onClick={onSluit}>
            Later
          </button>
          <button type="submit" className="db-knop db-knop-primair" disabled={bezig || !gekozen.length}>
            {bezig ? 'Bezig…' : gekozen.length === 1 ? '1 rij koppelen' : `${gekozen.length} rijen koppelen`}
          </button>
        </div>
      </form>
    </CrmDialoog>
  );
}
