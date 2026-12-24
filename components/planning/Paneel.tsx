'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { agendaApi } from '@/lib/agenda/client';
import type { Project, ProjectStatus } from '@/lib/agenda/types';
import { BORD_STATUSSEN, PROJECT_STATUS_LABEL } from '@/lib/crm/projectstatus';
import {
  FASE_NAMEN,
  PLAN_KLEUREN,
  TRAJECTEN,
  dagNr,
  feestdagen,
  kortDag,
  lengteTekst,
  maandagNr,
  nrDag,
  overlapt,
  periodeTekst,
  plaatsTraject,
  weekNr,
  weekTekst,
  wekenVan,
  type Botsing,
  type Dicht,
  type PlanTaak,
  type Strook,
  type Traject
} from '@/lib/planning/kern';
import { useToast } from '@/components/agenda/Toast';
import { Voortgang } from '@/components/crm/StatusPil';
import { Avatar } from '@/components/team/Avatar';
import { useTeam } from '@/components/team/TeamProvider';
import { Kies, SuggestieVeld } from '@/components/Kies';
import type { Regel } from './model';

// Het paneel naast het bord: een strook, een project of een week. Elk veld slaat meteen op.

export function Paneel({ titel, onSluit, children }: { titel: string; onSluit: () => void; children: React.ReactNode }) {
  return (
    <aside className="pl-paneel" aria-label={titel}>
      <header className="pl-paneel-kop">
        <h2>{titel}</h2>
        <button type="button" className="ag-icoonknop" aria-label="Sluiten" onClick={onSluit}>
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
            <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </button>
      </header>
      <div className="pl-paneel-inhoud">{children}</div>
    </aside>
  );
}

/** Tekstveld dat bij verlaten (of Enter) opslaat, en niet overschreven wordt terwijl je typt. */
function TekstVeld({
  waarde,
  onBewaar,
  regels,
  suggesties,
  autoFocus,
  ...rest
}: { waarde: string; onBewaar: (v: string) => void; regels?: number; suggesties?: readonly string[] } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value'>) {
  const [tekst, setTekst] = useState(waarde);
  const [basis, setBasis] = useState(waarde);
  const veld = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const laatste = useRef({ tekst, waarde, onBewaar });
  if (basis !== waarde) {
    setBasis(waarde);
    setTekst(waarde);
  }
  useEffect(() => {
    laatste.current = { tekst, waarde, onBewaar };
  });
  // Paneel dicht of een andere strook gekozen terwijl het veld nog openstond: toch opslaan.
  useEffect(
    () => () => {
      const l = laatste.current;
      if (l.tekst.trim() !== l.waarde) l.onBewaar(l.tekst.trim());
    },
    []
  );
  useEffect(() => {
    if (autoFocus) veld.current?.focus({ preventScroll: true });
  }, [autoFocus]);
  const klaar = () => {
    if (tekst.trim() !== waarde) onBewaar(tekst.trim());
  };
  const props = { ref: veld, className: 'ag-veld', value: tekst, onBlur: klaar };
  return regels ? (
    <textarea {...props} rows={regels} maxLength={rest.maxLength} placeholder={rest.placeholder} aria-label={rest['aria-label']} onChange={(e) => setTekst(e.target.value)} />
  ) : suggesties ? (
    <SuggestieVeld {...rest} {...props} suggesties={suggesties} onChange={(e) => setTekst(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
  ) : (
    <input {...rest} {...props} onChange={(e) => setTekst(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
  );
}

/** Wie: avatar-chips; mag ook niemand zijn. */
export function WieKiezer({ waarde, onChange }: { waarde: string[]; onChange: (ids: string[]) => void }) {
  const { leden, mijnId } = useTeam();
  const opties = leden.filter((l) => l.actief || waarde.includes(l.id)).sort((a, b) => Number(b.id === mijnId) - Number(a.id === mijnId));
  return (
    <div className="tk-wie" role="group" aria-label="Wie">
      {opties.map((l) => {
        const aan = waarde.includes(l.id);
        return (
          <button
            key={l.id}
            type="button"
            className={`tk-wie-chip${aan ? ' is-aan' : ''}`}
            aria-pressed={aan}
            style={{ '--sl-avatar-kleur': l.kleur } as CSSProperties}
            onClick={() => onChange(aan ? waarde.filter((x) => x !== l.id) : [...waarde, l.id])}
          >
            <Avatar className="tk-wie-avatar" initialen={l.initialen} foto={l.foto} aria-hidden />
            <span className="tk-wie-naam">{l.voornaam || l.naam}</span>
          </button>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------------
// Strook
// ---------------------------------------------------------------------------------
export function StrookPaneel({
  strook: s,
  regel,
  botsingen,
  zelfdeRij,
  taken,
  dicht,
  vandaag,
  titelFocus,
  naamVan,
  onWijzig,
  onPeriode,
  onDupliceer,
  onVerwijder,
  onOpenStrook,
  onOpenRegel,
  onTaak,
  onNieuweTaak,
  onSluit
}: {
  strook: Strook;
  regel: Regel | null;
  botsingen: Botsing[];
  zelfdeRij: Strook[];
  taken: PlanTaak[];
  dicht: Dicht[];
  vandaag: string;
  titelFocus: boolean;
  naamVan: (s: Strook) => string;
  onWijzig: (d: Partial<Strook>) => void;
  onPeriode: (van: string, tot: string) => void;
  onDupliceer: () => void;
  onVerwijder: () => void;
  onOpenStrook: (id: string) => void;
  onOpenRegel: () => void;
  onTaak: (id: string) => void;
  onNieuweTaak: () => void;
  onSluit: () => void;
}) {
  const { perId } = useTeam();
  const mijlpaal = s.soort === 'mijlpaal';
  const project = regel?.project ?? null;
  const w = wekenVan(s, dicht);
  const deadline = project?.deadline && project.status !== 'afgerond' ? project.deadline : null;
  const teLaat = deadline && !s.klaar && s.tot > deadline ? dagNr(s.tot) - dagNr(deadline) : 0;
  const naast = zelfdeRij.filter((x) => x.id !== s.id && x.soort === 'strook' && !mijlpaal && overlapt(x, s) && !botsingen.some((b) => b.strook.id === x.id));
  const inPeriode = taken.filter((t) => t.projectId === project?.id && t.datum <= s.tot && (t.datum >= s.van || t.datum < vandaag));

  function zetVan(van: string) {
    if (!van) return;
    // Begin verzetten verschuift de strook; de lengte blijft.
    onPeriode(van, mijlpaal ? van : nrDag(dagNr(van) + dagNr(s.tot) - dagNr(s.van)));
  }
  function zetWeken(n: number) {
    onPeriode(s.van, nrDag(maandagNr(dagNr(s.van)) + n * 7 - 1));
  }

  return (
    <Paneel titel={mijlpaal ? 'Mijlpaal' : 'Strook'} onSluit={onSluit}>
      <div className="pl-bijproject">
        <i className="pl-stip" data-kleur={regel?.kleur ?? undefined} />
        <button type="button" className="pl-tekstknop" onClick={onOpenRegel}>
          {regel?.naam ?? 'Project'}
        </button>
        {regel?.sub && <span className="kp-zacht pl-bijsub">{regel.sub}</span>}
        {project && (
          <Link className="db-kaart-link" href={`/projecten/${project.id}`}>
            Project →
          </Link>
        )}
      </div>

      <div className="ag-label">
        <span>Naam</span>
        <TekstVeld waarde={s.titel} onBewaar={(titel) => onWijzig({ titel })} maxLength={120} placeholder={mijlpaal ? 'Bijv. Live' : 'Bijv. Ontwerp'} aria-label="Naam" suggesties={FASE_NAMEN} autoFocus={titelFocus} />
        {!s.titel && !mijlpaal && (
          <div className="tk-snel">
            {FASE_NAMEN.slice(0, 6).map((f) => (
              <button key={f} type="button" className="tk-snel-knop" onMouseDown={(e) => e.preventDefault()} onClick={() => onWijzig({ titel: f })}>
                {f}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="ag-segment pl-soort" role="group" aria-label="Soort">
        {(['strook', 'mijlpaal'] as const).map((x) => (
          <button
            key={x}
            type="button"
            className={s.soort === x ? 'is-aan' : ''}
            aria-pressed={s.soort === x}
            onClick={() => s.soort !== x && onWijzig(x === 'mijlpaal' ? { soort: x, van: s.tot, tot: s.tot, voorlopig: s.voorlopig } : { soort: x, van: nrDag(maandagNr(dagNr(s.van))), tot: nrDag(maandagNr(dagNr(s.van)) + 6) })}
          >
            {x === 'strook' ? 'Periode' : 'Mijlpaal'}
          </button>
        ))}
      </div>

      <div className="ag-velden-2">
        <label className="ag-label">
          {mijlpaal ? 'Datum' : `Van · wk ${weekNr(dagNr(s.van))}`}
          <input className="ag-veld" type="date" value={s.van} min="2000-01-01" max="2100-12-31" onChange={(e) => zetVan(e.target.value)} />
        </label>
        {!mijlpaal && (
          <label className="ag-label">
            {`T/m · wk ${weekNr(dagNr(s.tot))}`}
            <input className="ag-veld" type="date" value={s.tot} min={s.van} max="2100-12-31" onChange={(e) => e.target.value >= s.van && onPeriode(s.van, e.target.value)} />
          </label>
        )}
      </div>
      {!mijlpaal && (
        <div className="pl-lengte">
          <span>
            {lengteTekst(s.van, s.tot)}
            {w.werk < w.totaal && ` · ${w.werk} ${w.werk === 1 ? 'werkweek' : 'werkweken'}`}
          </span>
          <div className="tk-snel">
            {[1, 2, 4, 8].map((n) => (
              <button key={n} type="button" className="tk-snel-knop" onClick={() => zetWeken(n)}>
                {n} wk
              </button>
            ))}
          </div>
        </div>
      )}

      {(botsingen.length > 0 || teLaat > 0) && (
        <ul className="pl-meldingen">
          {teLaat > 0 && (
            <li>
              Loopt {teLaat === 1 ? '1 dag' : `${teLaat} dagen`} door na de deadline ({kortDag(deadline!)}).
            </li>
          )}
          {botsingen.map((b) => (
            <li key={b.strook.id}>
              {b.personen.map((id) => perId.get(id)?.voornaam || perId.get(id)?.naam || 'Iemand').join(' en ')} {b.personen.length > 1 ? 'staan' : 'staat'} in {weekTekst(b.van, b.tot)} ook op{' '}
              <button type="button" className="pl-tekstknop" onClick={() => onOpenStrook(b.strook.id)}>
                {naamVan(b.strook)}
              </button>
              .
            </li>
          ))}
        </ul>
      )}

      <div className="ag-label">
        <span>Wie</span>
        <WieKiezer waarde={s.personen} onChange={(personen) => onWijzig({ personen })} />
      </div>

      <div className="pl-vinken">
        <label className="ag-schakel">
          <input type="checkbox" checked={s.voorlopig} onChange={(e) => onWijzig({ voorlopig: e.target.checked })} />
          Voorlopig
        </label>
        <label className="ag-schakel">
          <input type="checkbox" checked={s.klaar} onChange={(e) => onWijzig({ klaar: e.target.checked })} />
          Klaar
        </label>
      </div>

      <div className="ag-label">
        <span>Notitie</span>
        <TekstVeld waarde={s.notitie} onBewaar={(notitie) => onWijzig({ notitie })} regels={3} maxLength={2000} placeholder="Waar wacht het op, wat is afgesproken?" aria-label="Notitie" />
      </div>

      {project && (
        <section className="pl-sectie">
          <header>
            <h3 className="db-label">Taken in deze periode</h3>
            <button type="button" className="db-knop db-knop-klein" onClick={onNieuweTaak}>
              + Taak
            </button>
          </header>
          {inPeriode.length === 0 ? (
            <p className="kp-leeg">Geen open taken met een datum.</p>
          ) : (
            <ul className="pl-taken">
              {inPeriode.slice(0, 8).map((t) => (
                <li key={t.id}>
                  <button type="button" onClick={() => onTaak(t.id)}>
                    <span>{t.titel}</span>
                    <small className={t.datum < vandaag ? 'is-telaat' : ''}>{kortDag(t.datum, vandaag)}</small>
                  </button>
                </li>
              ))}
              {inPeriode.length > 8 && <li className="kp-leeg">en nog {inPeriode.length - 8}</li>}
            </ul>
          )}
        </section>
      )}

      {naast.length > 0 && <p className="pl-uitleg">Loopt tegelijk met {naast.map(naamVan).join(', ')}.</p>}

      <div className="pl-acties">
        <button type="button" className="db-knop" onClick={onDupliceer}>
          Dupliceren
        </button>
        <button type="button" className="db-knop kp-knop-verwijder" onClick={onVerwijder}>
          Verwijderen
        </button>
      </div>
    </Paneel>
  );
}

// ---------------------------------------------------------------------------------
// Project (regel)
// ---------------------------------------------------------------------------------
export function RegelPaneel({
  regel,
  dicht,
  volgende,
  onNaam,
  onKleur,
  onStrook,
  onTraject,
  onOpenStrook,
  onVolgorde,
  onVerwijder,
  onProject,
  onKoppelen,
  onSluit
}: {
  regel: Regel;
  dicht: Dicht[];
  /** Eerste vrije maandag na de laatste strook. */
  volgende: string;
  /** Eigen naam op het bord; leeg = de naam uit het CRM. */
  onNaam: (naam: string) => void;
  onKleur: (k: (typeof PLAN_KLEUREN)[number]) => void;
  onStrook: () => void;
  onTraject: (t: Traject, vanaf: string) => void;
  onOpenStrook: (id: string) => void;
  onVolgorde: (richting: -1 | 1) => void;
  onVerwijder: () => void;
  onProject: (p: Project) => void;
  onKoppelen: () => void;
  onSluit: () => void;
}) {
  const toast = useToast();
  const { project, rij, stroken } = regel;
  const [traject, setTraject] = useState('');
  const [vanaf, setVanaf] = useState(volgende);
  const gekozen = TRAJECTEN.find((t) => t.id === traject);
  const eind = stroken.length ? stroken.reduce((a, s) => (s.tot > a ? s.tot : a), stroken[0].tot) : null;

  async function wijzig(d: { status?: ProjectStatus; deadline?: string | null }) {
    if (!project) return;
    onProject({ ...project, ...d });
    try {
      onProject((await agendaApi.wijzigProject(project.id, d)).project);
    } catch (e) {
      onProject(project);
      toast(e instanceof Error ? e.message : 'Niet gelukt.', { fout: true });
    }
  }

  return (
    <Paneel titel={regel.naam} onSluit={onSluit}>
      {!project && rij && (
        <div className="pl-koppel">
          <p>
            <strong>Nog niet aan een project gekoppeld.</strong> Koppel deze rij, dan zie je hier de status, deadline en taken, en staat de planning ook op de project- en klantpagina.
          </p>
          <button type="button" className="db-knop db-knop-primair" onClick={onKoppelen}>
            Koppelen
          </button>
        </div>
      )}
      {project && (
        <>
          <div className="pl-bijproject">
            <Link href={`/projecten/${project.id}`}>{project.naam}</Link>
            {project.klantId ? (
              <Link className="db-kaart-link" href={`/klanten/${project.klantId}`}>
                Klant →
              </Link>
            ) : (
              <span className="kp-zacht pl-geenklant">Geen klant</span>
            )}
          </div>
          <div className="ag-velden-2">
            <label className="ag-label">
              Status
              <Kies className="ag-veld" value={project.status} onChange={(e) => void wijzig({ status: e.target.value as ProjectStatus })}>
                {BORD_STATUSSEN.map((s) => (
                  <option key={s} value={s}>
                    {PROJECT_STATUS_LABEL[s]}
                  </option>
                ))}
              </Kies>
            </label>
            <label className="ag-label">
              Deadline
              <input className="ag-veld" type="date" value={project.deadline ?? ''} onChange={(e) => void wijzig({ deadline: e.target.value || null })} />
            </label>
          </div>
          {eind && eind !== project.deadline && (
            <button type="button" className="pl-tekstknop pl-links" onClick={() => void wijzig({ deadline: eind })}>
              Deadline op het einde van de planning zetten ({kortDag(eind)})
            </button>
          )}
          {project.totaalTaken > 0 && (
            <div className="pl-lengte">
              <span>Taken</span>
              <Voortgang open={project.openTaken} totaal={project.totaalTaken} />
            </div>
          )}
        </>
      )}

      {rij && (
        <div className="ag-label">
          <span>Naam in de planning</span>
          <TekstVeld key={rij.eigenNaam ? 'eigen' : 'crm'} waarde={rij.eigenNaam || !project ? rij.naam : ''} onBewaar={onNaam} maxLength={120} placeholder={project ? (project.klantNaam ?? project.naam) : 'Naam'} aria-label="Naam in de planning" />
        </div>
      )}
      {rij && (
        <div className="ag-label">
          <span>Kleur</span>
          <div className="sp-kleuren pl-kleuren">
            {PLAN_KLEUREN.map((k) => (
              <button key={k} type="button" className="sp-kleur" data-kleur={k} aria-label={k} title={k} aria-pressed={rij.kleur === k} onClick={() => onKleur(k)} />
            ))}
          </div>
        </div>
      )}

      <section className="pl-sectie">
        <header>
          <h3 className="db-label">Stroken</h3>
          <button type="button" className="db-knop db-knop-klein" onClick={onStrook}>
            + Strook
          </button>
        </header>
        {stroken.length === 0 ? (
          <p className="kp-leeg">Nog niets ingepland. Voeg een strook toe, of plan hieronder meteen een heel traject.</p>
        ) : (
          <ul className="pl-taken">
            {stroken.map((s) => (
              <li key={s.id}>
                <button type="button" onClick={() => onOpenStrook(s.id)}>
                  <span className={s.klaar ? 'is-klaar' : ''}>
                    {s.klaar ? '✓ ' : s.soort === 'mijlpaal' ? '◆ ' : ''}
                    {s.titel || lengteTekst(s.van, s.tot)}
                  </span>
                  <small>{s.soort === 'mijlpaal' ? kortDag(s.van) : weekTekst(s.van, s.tot)}</small>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="pl-sectie">
        <header>
          <h3 className="db-label">Heel traject inplannen</h3>
        </header>
        <div className="ag-velden-2">
          <label className="ag-label">
            Traject
            <Kies className="ag-veld" value={traject} onChange={(e) => setTraject(e.target.value)}>
              <option value="">Kies…</option>
              {TRAJECTEN.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.naam}
                </option>
              ))}
            </Kies>
          </label>
          <label className="ag-label">
            Vanaf
            <input className="ag-veld" type="date" value={vanaf} onChange={(e) => e.target.value && setVanaf(e.target.value)} />
          </label>
        </div>
        {gekozen && (
          <>
            <TrajectVoorbeeld traject={gekozen} vanaf={vanaf} dicht={dicht} />
            <button
              type="button"
              className="db-knop db-knop-primair pl-links"
              onClick={() => {
                onTraject(gekozen, vanaf);
                setTraject('');
              }}
            >
              Fases toevoegen
            </button>
          </>
        )}
      </section>

      {rij && (
        <div className="pl-acties">
          <button type="button" className="db-knop" onClick={() => onVolgorde(-1)}>
            Omhoog
          </button>
          <button type="button" className="db-knop" onClick={() => onVolgorde(1)}>
            Omlaag
          </button>
          <button type="button" className="db-knop kp-knop-verwijder" onClick={onVerwijder}>
            Uit planning halen
          </button>
        </div>
      )}
    </Paneel>
  );
}

export function TrajectVoorbeeld({ traject, vanaf, dicht }: { traject: Traject; vanaf: string; dicht: Dicht[] }) {
  return (
    <ul className="pl-fases">
      {plaatsTraject(traject, vanaf, dicht).map((f) => (
        <li key={f.titel}>
          <span>
            {f.soort === 'mijlpaal' ? '◆ ' : ''}
            {f.titel}
          </span>
          <small>{f.soort === 'mijlpaal' ? kortDag(f.van) : `${weekTekst(f.van, f.tot)} · ${periodeTekst(f.van, f.tot)}`}</small>
        </li>
      ))}
    </ul>
  );
}

// ---------------------------------------------------------------------------------
// Week: feestdagen en dicht
// ---------------------------------------------------------------------------------
export function WeekPaneel({
  maandag,
  dicht,
  stroken,
  naamVan,
  onDicht,
  onWijzig,
  onOpen,
  onOpenStrook,
  onSluit
}: {
  maandag: number;
  dicht: Dicht[];
  stroken: Strook[];
  naamVan: (s: Strook) => string;
  onDicht: (van: string, tot: string, reden: string) => void;
  onWijzig: (d: Dicht, nieuw: Partial<Dicht> | null) => void;
  onOpen: (maandag: number) => void;
  onOpenStrook: (id: string) => void;
  onSluit: () => void;
}) {
  const van = nrDag(maandag);
  const tot = nrDag(maandag + 6);
  const [eind, setEind] = useState(tot);
  const [reden, setReden] = useState('');
  const hier = dicht.filter((d) => overlapt(d, { van, tot }));
  const anders = dicht.filter((d) => !hier.includes(d) && d.tot >= van).sort((a, b) => (a.van < b.van ? -1 : 1));
  const feest = [...feestdagen(Number(van.slice(0, 4))), ...(van.slice(0, 4) !== tot.slice(0, 4) ? feestdagen(Number(tot.slice(0, 4))) : [])].filter(([nr]) => nr >= maandag && nr < maandag + 7);
  const lopend = stroken.filter((s) => overlapt(s, { van, tot }));

  return (
    <Paneel titel={`Week ${weekNr(maandag)}`} onSluit={onSluit}>
      <p className="pl-weekperiode">
        {periodeTekst(van, tot)} {tot.slice(0, 4)}
      </p>
      {feest.length > 0 && (
        <ul className="pl-taken pl-feesten">
          {feest.map(([nr, naam]) => (
            <li key={nr}>
              <span>{naam}</span>
              <small>{kortDag(nrDag(nr))}</small>
            </li>
          ))}
        </ul>
      )}

      {hier.map((d) => (
        <section key={d.id} className="pl-sectie">
          <header>
            <h3 className="db-label">Dicht</h3>
            <button type="button" className="db-knop db-knop-klein" onClick={() => onWijzig(d, null)}>
              Weer open
            </button>
          </header>
          <div className="ag-label">
            <span>Reden</span>
            <TekstVeld waarde={d.reden} onBewaar={(r) => onWijzig(d, { reden: r })} maxLength={80} placeholder="Vakantie" aria-label="Reden" />
          </div>
          <div className="ag-velden-2">
            <label className="ag-label">
              Van
              <input className="ag-veld" type="date" value={d.van} max={d.tot} onChange={(e) => e.target.value && e.target.value <= d.tot && onWijzig(d, { van: e.target.value })} />
            </label>
            <label className="ag-label">
              T/m
              <input className="ag-veld" type="date" value={d.tot} min={d.van} onChange={(e) => e.target.value >= d.van && onWijzig(d, { tot: e.target.value })} />
            </label>
          </div>
        </section>
      ))}

      {hier.length === 0 && (
        <form
          className="pl-sectie"
          onSubmit={(e) => {
            e.preventDefault();
            onDicht(van, eind >= van ? eind : tot, reden);
          }}
        >
          <header>
            <h3 className="db-label">Dicht zetten</h3>
          </header>
          <div className="tk-snel">
            {['Vakantie', 'Bouwvak', 'Kerst'].map((r) => (
              <button key={r} type="button" className={`tk-snel-knop${reden === r ? ' is-aan' : ''}`} onClick={() => setReden(r)}>
                {r}
              </button>
            ))}
          </div>
          <div className="ag-velden-2">
            <label className="ag-label">
              Reden
              <input className="ag-veld" value={reden} maxLength={80} placeholder="Vakantie" onChange={(e) => setReden(e.target.value)} />
            </label>
            <label className="ag-label">
              Dicht t/m
              <input className="ag-veld" type="date" value={eind} min={van} onChange={(e) => e.target.value && setEind(e.target.value)} />
            </label>
          </div>
          <p className="pl-uitleg">Een week dat jullie dicht zijn is gearceerd, telt niet als werkweek en een nieuw traject slaat hem over.</p>
          <button type="submit" className="db-knop db-knop-primair pl-links">
            Dicht zetten
          </button>
        </form>
      )}

      <section className="pl-sectie">
        <header>
          <h3 className="db-label">Loopt deze week</h3>
          <span className="kp-kop-teller">{lopend.length || ''}</span>
        </header>
        {lopend.length === 0 ? (
          <p className="kp-leeg">Niets ingepland.</p>
        ) : (
          <ul className="pl-taken">
            {lopend.map((s) => (
              <li key={s.id}>
                <button type="button" onClick={() => onOpenStrook(s.id)}>
                  <span>{naamVan(s)}</span>
                  <small>{s.soort === 'mijlpaal' ? kortDag(s.van) : weekTekst(s.van, s.tot)}</small>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {anders.length > 0 && (
        <section className="pl-sectie">
          <header>
            <h3 className="db-label">Later dicht</h3>
          </header>
          <ul className="pl-taken">
            {anders.map((d) => (
              <li key={d.id}>
                <button type="button" onClick={() => onOpen(maandagNr(dagNr(d.van)))}>
                  <span>{d.reden || 'Dicht'}</span>
                  <small>{periodeTekst(d.van, d.tot)}</small>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </Paneel>
  );
}
