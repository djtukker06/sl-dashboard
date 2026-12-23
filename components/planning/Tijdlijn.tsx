'use client';

import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  MAAND_KORT,
  MAAND_LANG,
  banen,
  dagNr,
  feestdagen,
  kortDag,
  latere,
  lengteTekst,
  maandagNr,
  nrDag,
  periodeTekst,
  schuif,
  weekDicht,
  weekNr,
  weekTekst,
  weekdag,
  type Botsing,
  type Dicht,
  type PlanTaak,
  type Strook
} from '@/lib/planning/kern';
import type { TeamProfiel } from '@/lib/team/types';
import { Persoon } from '@/components/team/Persoon';
import { useContextMenu, type MenuRegel } from '@/components/shell/ContextMenu';
import { xVan, type Regel, type Schaal, type Selectie, type Zoom } from './model';

// Het bord zelf: maanden en weken bovenaan, per regel een spoor met stroken, onderaan hoeveel er
// per week loopt. Slepen (verplaatsen, korter/langer, op een andere regel), tekenen op een leeg
// stuk en de toetsen op een strook zitten hier; opslaan doet PlanningApp.

const BAAN_H = 34;
const RAND = 9;
const DAGLETTER = ['m', 'd', 'w', 'd', 'v', 'z', 'z'];

interface Sleep {
  soort: 'schuif' | 'links' | 'rechts' | 'teken';
  sleutel: string;
  /** Regel waar de strook nu boven hangt. */
  naar: string;
  strook: Strook | null;
  van: number;
  tot: number;
  dy: number;
  muis: { x: number; y: number };
}

export interface TijdlijnProps {
  regels: Regel[];
  /** Kop boven de regels die nog niet in de planning staan. */
  nietIngepland: number;
  schaal: Schaal;
  zoom: Zoom;
  naamBreedte: number;
  vandaag: string;
  dicht: Dicht[];
  taken: PlanTaak[];
  botsingen: Map<string, Botsing[]>;
  selectie: Selectie;
  meeschuiven: boolean;
  perId: Map<string, TeamProfiel>;
  perPersoon: boolean;
  titelVan: (s: Strook) => string;
  naamVan: (s: Strook) => string;
  kleurVan: (s: Strook) => string;
  bordRef: React.RefObject<HTMLDivElement | null>;
  onKies: (s: Selectie) => void;
  onZet: (s: Strook, van: string, tot: string, naarSleutel: string, uitSleutel: string) => void;
  onTeken: (sleutel: string, van: string, tot: string) => void;
  onVerwijder: (s: Strook) => void;
  onVolgorde: (sleutel: string, voor: string | null) => void;
  onTaak: (id: string) => void;
  menuVan: (s: Strook) => MenuRegel[];
  onSleept: (bezig: boolean) => void;
}

/** Geschatte breedte van een label in px (12.5px Manrope). */
const labelBreedte = (t: string) => Math.ceil(t.length * 6.9) + 14;

export function Tijdlijn(p: TijdlijnProps) {
  const { regels, schaal, zoom, naamBreedte, dicht, bordRef } = p;
  const menu = useContextMenu();
  const [sleep, setSleep] = useState<Sleep | null>(null);
  const sleepRef = useRef<Sleep | null>(null);
  const [sleeptRegel, setSleeptRegel] = useState<string | null>(null);
  const [voor, setVoor] = useState<string | null>(null);
  const negeerKlik = useRef(false);
  const breedte = (schaal.eind - schaal.start + 1) * schaal.ppd;
  const laatsteProps = useRef(p);
  useEffect(() => {
    laatsteProps.current = p;
  });

  function zet(s: Sleep | null) {
    sleepRef.current = s;
    setSleep(s);
  }

  /** Begin van een sleepactie; de rest loopt via window tot loslaten of Esc. */
  function begin(e: React.PointerEvent<HTMLElement>, soort: Sleep['soort'], sleutel: string, strook: Strook | null) {
    if (e.button !== 0 || sleepRef.current) return;
    const bord = bordRef.current;
    if (!bord) return;
    const spoor = (e.currentTarget.closest('.pl-spoor') ?? e.currentTarget) as HTMLElement;
    const x0 = e.clientX;
    const y0 = e.clientY;
    const scroll0 = bord.scrollLeft;
    const pointer = e.pointerId;
    const touch = e.pointerType !== 'mouse';
    const week = zoom !== 'maand';
    const { start, eind, ppd } = schaal;
    const nrBij = (clientX: number) => start + (clientX - spoor.getBoundingClientRect().left) / ppd;
    const vak = (nr: number) => (week ? maandagNr(Math.floor(nr)) : Math.floor(nr));
    const stap = week ? 7 : 1;
    const oud = strook ? { van: dagNr(strook.van), tot: dagNr(strook.tot) } : { van: vak(nrBij(x0)), tot: vak(nrBij(x0)) + stap - 1 };
    let bezig = false;
    negeerKlik.current = false;
    if (!strook) e.preventDefault();

    const beweeg = (ev: PointerEvent) => {
      if (ev.pointerId !== pointer) return;
      if (!bezig) {
        if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < (touch ? 8 : 4)) return;
        bezig = true;
        laatsteProps.current.onSleept(true);
        document.body.classList.add(soort === 'schuif' ? 'pl-sleept' : 'pl-rekt');
      }
      // Tegen de rand: het bord schuift mee.
      const r = bord.getBoundingClientRect();
      if (ev.clientX > r.right - 40) bord.scrollLeft += 16;
      else if (ev.clientX < r.left + naamBreedte + 30) bord.scrollLeft -= 16;

      const dagen = (ev.clientX - x0 + bord.scrollLeft - scroll0) / ppd;
      // Alt: op de dag nauwkeurig, ook in de weekweergaven.
      const eenheid = ev.altKey ? 1 : stap;
      let { van, tot } = oud;
      let naar = sleutel;
      if (soort === 'schuif') {
        const d = Math.min(Math.max(Math.round(dagen / eenheid) * eenheid, start - van), eind - tot);
        van += d;
        tot += d;
        const doel = document
          .elementsFromPoint(ev.clientX, ev.clientY)
          .map((el) => (el as HTMLElement).closest?.('[data-regel]') as HTMLElement | null)
          .find(Boolean);
        naar = doel?.dataset.regel ?? sleutel;
      } else if (soort === 'rechts') {
        const rand = tot + 1 + dagen;
        const raster = eenheid === 1 ? Math.round(rand) : start + Math.round((rand - start) / 7) * 7;
        tot = Math.min(eind, Math.max(eenheid === 1 ? van : maandagNr(van) + 6, raster - 1));
      } else if (soort === 'links') {
        const rand = van + dagen;
        const raster = eenheid === 1 ? Math.round(rand) : start + Math.round((rand - start) / 7) * 7;
        van = Math.max(start, Math.min(eenheid === 1 ? tot : maandagNr(tot), raster));
      } else {
        const nu = Math.min(eind, Math.max(start, vak(nrBij(ev.clientX))));
        van = Math.min(oud.van, nu);
        tot = Math.max(oud.van, nu) + stap - 1;
      }
      zet({ soort, sleutel, naar, strook, van, tot, dy: soort === 'schuif' && naar !== sleutel ? ev.clientY - y0 : 0, muis: { x: ev.clientX, y: ev.clientY } });
    };

    const klaar = (door: boolean) => {
      window.removeEventListener('pointermove', beweeg);
      window.removeEventListener('pointerup', los);
      window.removeEventListener('pointercancel', stop);
      window.removeEventListener('keydown', toets, true);
      document.body.classList.remove('pl-sleept', 'pl-rekt');
      const s = sleepRef.current;
      zet(null);
      if (bezig) {
        negeerKlik.current = true;
        setTimeout(() => (negeerKlik.current = false), 0);
        laatsteProps.current.onSleept(false);
      }
      if (!door) return;
      const nu = laatsteProps.current;
      if (s && s.strook) nu.onZet(s.strook, nrDag(s.van), nrDag(s.tot), s.naar, s.sleutel);
      else if (s) nu.onTeken(s.sleutel, nrDag(s.van), nrDag(s.tot));
    };
    const los = (ev: PointerEvent) => ev.pointerId === pointer && klaar(true);
    const stop = (ev: PointerEvent) => ev.pointerId === pointer && klaar(false);
    const toets = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape' || !bezig) return;
      ev.preventDefault();
      ev.stopPropagation();
      klaar(false);
    };
    window.addEventListener('pointermove', beweeg);
    window.addEventListener('pointerup', los);
    window.addEventListener('pointercancel', stop);
    window.addEventListener('keydown', toets, true);
  }

  function strookToets(e: React.KeyboardEvent, s: Strook, sleutel: string) {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (d && !e.metaKey && !e.ctrlKey) {
      e.preventDefault();
      const dagen = d * (zoom === 'maand' || e.altKey ? 1 : 7);
      if (e.shiftKey) {
        if (s.soort === 'mijlpaal') return;
        const tot = nrDag(dagNr(s.tot) + dagen);
        if (tot >= s.van) p.onZet(s, s.van, tot, sleutel, sleutel);
      } else {
        const n = schuif(s, dagen);
        p.onZet(s, n.van, n.tot, sleutel, sleutel);
      }
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      p.onKies({ soort: 'strook', id: s.id });
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      p.onVerwijder(s);
    }
  }

  // Stroken die tijdens het slepen meeschuiven ("latere stroken meeschuiven").
  const mee = useMemo(() => {
    if (!sleep?.strook || !p.meeschuiven || sleep.naar !== sleep.sleutel) return { ids: new Set<string>(), dagen: 0 };
    const dagen = sleep.tot - dagNr(sleep.strook.tot);
    const regel = regels.find((r) => r.sleutel === sleep.sleutel);
    return { ids: new Set(dagen && regel ? latere(sleep.strook, regel.stroken).map((x) => x.id) : []), dagen };
  }, [sleep, p.meeschuiven, regels]);

  const eersteNiet = regels.findIndex((r) => r.soort === 'project');

  return (
    <div className="pl-bord" ref={bordRef} tabIndex={-1}>
      <div className="pl-vel" style={{ width: naamBreedte + breedte }}>
        <Kop {...p} breedte={breedte} />
        <div className="pl-lijf">
          <Lagen schaal={schaal} zoom={zoom} dicht={dicht} vandaag={p.vandaag} naamBreedte={naamBreedte} breedte={breedte} />
          {regels.map((r, i) => (
            <div key={r.sleutel} className="pl-regelblok">
              {i === eersteNiet && (
                <div className="pl-tussenkop">
                  <p>
                    Nog niet ingepland <b>{p.nietIngepland}</b>
                    <small>Teken een strook om een project in te plannen</small>
                  </p>
                </div>
              )}
              <Spoor
                {...p}
                regel={r}
                breedte={breedte}
                sleep={sleep && (sleep.sleutel === r.sleutel || sleep.naar === r.sleutel) ? sleep : null}
                mee={mee}
                begin={begin}
                toets={strookToets}
                klikMag={() => !negeerKlik.current}
                rechtsklik={(e, s) => menu(e, p.menuVan(s))}
                volgorde={{
                  sleept: sleeptRegel,
                  voor,
                  start: setSleeptRegel,
                  boven: setVoor,
                  los: () => {
                    if (sleeptRegel && voor && voor !== sleeptRegel) p.onVolgorde(sleeptRegel, voor === 'eind' ? null : voor);
                    setSleeptRegel(null);
                    setVoor(null);
                  }
                }}
              />
            </div>
          ))}
          <div className="pl-rest" style={{ width: naamBreedte }} />
        </div>
        <Voet regels={regels} schaal={schaal} naamBreedte={naamBreedte} breedte={breedte} dicht={dicht} />
      </div>
      {sleep && (
        <div className="pl-tip" style={{ left: Math.min(sleep.muis.x + 14, window.innerWidth - 230), top: Math.max(8, sleep.muis.y - 48) }} aria-hidden="true">
          <b>{sleep.strook?.soort === 'mijlpaal' ? kortDag(nrDag(sleep.van)) : weekTekst(nrDag(sleep.van), nrDag(sleep.tot))}</b>
          {sleep.strook?.soort !== 'mijlpaal' && ` · ${periodeTekst(nrDag(sleep.van), nrDag(sleep.tot))} · ${lengteTekst(nrDag(sleep.van), nrDag(sleep.tot))}`}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------------
// Kop: maanden, weken en (in de maandweergave) dagen
// ---------------------------------------------------------------------------------
const Kop = memo(function Kop({ schaal, zoom, naamBreedte, breedte, vandaag, dicht, selectie, onKies }: TijdlijnProps & { breedte: number }) {
  const { start, eind, ppd } = schaal;
  const vandaagNr = dagNr(vandaag);
  const maanden: { nr: number; tot: number; label: string }[] = [];
  for (let nr = start; nr <= eind; ) {
    const [j, m] = nrDag(nr).split('-').map(Number);
    const volgende = Math.min(eind + 1, dagNr(m === 12 ? `${j + 1}-01-01` : `${j}-${String(m + 1).padStart(2, '0')}-01`));
    const px = (volgende - nr) * ppd;
    const naam = px > 92 ? MAAND_LANG[m - 1] : MAAND_KORT[m - 1];
    maanden.push({ nr, tot: volgende, label: px < 26 ? '' : m === 1 || nr === start ? `${naam} ${px > 60 ? j : `’${String(j).slice(2)}`}` : naam });
    nr = volgende;
  }
  const feest = new Map<number, string>();
  for (let j = Number(nrDag(start).slice(0, 4)); j <= Number(nrDag(eind).slice(0, 4)); j++) for (const [nr, naam] of feestdagen(j)) feest.set(nr, naam);
  const weken: number[] = [];
  for (let m = start; m <= eind; m += 7) weken.push(m);

  return (
    <div className="pl-kop">
      <div className="pl-koprij">
        <div className="pl-hoek" style={{ width: naamBreedte }} />
        <div className="pl-maanden" style={{ width: breedte }}>
          {maanden.map((m) => (
            <div key={m.nr} className="pl-maand" style={{ left: xVan(schaal, m.nr), width: (m.tot - m.nr) * ppd }}>
              <span style={{ left: naamBreedte + 8 }}>{m.label}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="pl-koprij">
        <div className="pl-hoek pl-hoek-week" style={{ width: naamBreedte }}>
          Week
        </div>
        <div className="pl-weken" style={{ width: breedte }}>
          {weken.map((m) => {
            const d = weekDicht(m, dicht);
            const dagen = [0, 1, 2, 3, 4, 5, 6].filter((i) => feest.has(m + i));
            const nu = vandaagNr >= m && vandaagNr < m + 7;
            const titel = [
              `Week ${weekNr(m)} · ${periodeTekst(nrDag(m), nrDag(m + 6))}`,
              d ? `Dicht${d.reden ? `: ${d.reden}` : ''}` : '',
              ...dagen.map((i) => `${feest.get(m + i)} (${kortDag(nrDag(m + i))})`)
            ].filter(Boolean);
            return (
              <button
                key={m}
                type="button"
                className={`pl-week${nu ? ' is-nu' : ''}${d ? ' is-dicht' : ''}${selectie?.soort === 'week' && selectie.maandag === m ? ' is-gekozen' : ''}`}
                style={{ left: xVan(schaal, m), width: 7 * ppd }}
                title={titel.join('\n')}
                aria-label={titel.join(', ')}
                onClick={() => onKies({ soort: 'week', maandag: m })}
              >
                <span>{weekNr(m)}</span>
                {zoom === 'kwartaal' && 7 * ppd >= 62 && <small>{kortDag(nrDag(m))}</small>}
                {dagen.length > 0 && <i className="pl-feest" />}
              </button>
            );
          })}
        </div>
      </div>
      {zoom === 'maand' && (
        <div className="pl-koprij">
          <div className="pl-hoek" style={{ width: naamBreedte }} />
          <div className="pl-dagen" style={{ width: breedte }}>
            {Array.from({ length: eind - start + 1 }, (_, i) => start + i).map((nr) => (
              <div
                key={nr}
                className={`pl-dag${weekdag(nr) > 4 ? ' is-weekend' : ''}${feest.has(nr) ? ' is-feest' : ''}${nr === vandaagNr ? ' is-nu' : ''}`}
                style={{ left: xVan(schaal, nr), width: ppd }}
                title={feest.get(nr)}
              >
                <small>{DAGLETTER[weekdag(nr)]}</small>
                {Number(nrDag(nr).slice(8))}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
});

/** Lijnen en vlakken achter alle sporen: weken, weekenden, dicht en vandaag. */
const Lagen = memo(function Lagen({ schaal, zoom, dicht, vandaag, naamBreedte, breedte }: Pick<TijdlijnProps, 'schaal' | 'zoom' | 'dicht' | 'vandaag' | 'naamBreedte'> & { breedte: number }) {
  const { start, eind, ppd } = schaal;
  const maandstarts: number[] = [];
  for (let nr = start + 1; nr <= eind; nr++) if (nrDag(nr).endsWith('-01')) maandstarts.push(nr);
  const nu = dagNr(vandaag);
  return (
    <div className={`pl-lagen${zoom === 'maand' ? ' met-dagen' : ''}`} style={{ left: naamBreedte, width: breedte, '--pl-dag': `${ppd}px` } as React.CSSProperties} aria-hidden="true">
      {dicht
        .filter((d) => dagNr(d.tot) >= start && dagNr(d.van) <= eind)
        .map((d) => (
          <div key={d.id} className="pl-dicht" style={{ left: xVan(schaal, Math.max(start, dagNr(d.van))), width: (Math.min(eind, dagNr(d.tot)) - Math.max(start, dagNr(d.van)) + 1) * ppd }} />
        ))}
      {maandstarts.map((nr) => (
        <div key={nr} className="pl-maandlijn" style={{ left: xVan(schaal, nr) }} />
      ))}
      {nu >= start && nu <= eind && <div className="pl-nu" style={{ left: xVan(schaal, nu) + ppd / 2 }} />}
    </div>
  );
});

/** Hoeveel stroken er per week lopen (drukte in één oogopslag). */
function Voet({ regels, schaal, naamBreedte, breedte, dicht }: Pick<TijdlijnProps, 'regels' | 'schaal' | 'naamBreedte' | 'dicht'> & { breedte: number }) {
  const tellen = useMemo(() => {
    // Per persoon kan een strook op meer regels staan: elke strook telt één keer.
    const stroken = [...new Map(regels.flatMap((r) => r.stroken).map((s) => [s.id, s])).values()].filter((s) => s.soort === 'strook');
    const uit: { m: number; n: number }[] = [];
    for (let m = schaal.start; m <= schaal.eind; m += 7) {
      const van = nrDag(m);
      const tot = nrDag(m + 6);
      uit.push({ m, n: weekDicht(m, dicht) ? 0 : stroken.filter((s) => s.van <= tot && s.tot >= van).length });
    }
    return uit;
  }, [regels, schaal, dicht]);
  const top = Math.max(1, ...tellen.map((t) => t.n));
  return (
    <div className="pl-voet">
      <div className="pl-hoek" style={{ width: naamBreedte }}>
        Tegelijk per week
      </div>
      <div className="pl-weken" style={{ width: breedte }}>
        {tellen.map(({ m, n }) => (
          <div
            key={m}
            className="pl-telling"
            style={{ left: xVan(schaal, m), width: 7 * schaal.ppd, '--pl-druk': `${n ? Math.round(8 + (n / top) * 34) : 0}%` } as React.CSSProperties}
            title={`Week ${weekNr(m)}: ${n === 1 ? '1 strook' : `${n} stroken`}`}
          >
            {n || ''}
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------------
// Eén regel
// ---------------------------------------------------------------------------------
interface SpoorProps extends TijdlijnProps {
  regel: Regel;
  breedte: number;
  sleep: Sleep | null;
  mee: { ids: Set<string>; dagen: number };
  begin: (e: React.PointerEvent<HTMLElement>, soort: Sleep['soort'], sleutel: string, strook: Strook | null) => void;
  toets: (e: React.KeyboardEvent, s: Strook, sleutel: string) => void;
  klikMag: () => boolean;
  rechtsklik: (e: React.MouseEvent<HTMLElement>, s: Strook) => void;
  volgorde: { sleept: string | null; voor: string | null; start: (s: string | null) => void; boven: (s: string | null) => void; los: () => void };
}

function Spoor(p: SpoorProps) {
  const { regel, schaal, sleep, mee, volgorde, zoom } = p;
  const { ppd } = schaal;

  // Labels die niet in de strook passen staan ernaast; die ruimte telt mee bij het stapelen.
  const labels = useMemo(() => {
    const uit = new Map<string, { tekst: string; buiten: boolean; eind: number }>();
    for (const s of regel.stroken) {
      const tekst = p.titelVan(s);
      const px = (dagNr(s.tot) - dagNr(s.van) + 1) * ppd;
      const nodig = labelBreedte(tekst);
      const buiten = s.soort === 'mijlpaal' || (px < nodig && px < 76);
      uit.set(s.id, { tekst, buiten, eind: buiten ? dagNr(s.van) + Math.ceil((px + nodig + 8) / ppd) : dagNr(s.tot) });
    }
    return uit;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [regel.stroken, ppd, p.titelVan]);
  const { baan, aantal } = useMemo(() => banen(regel.stroken, (s) => labels.get(s.id)?.eind ?? dagNr(s.tot)), [regel.stroken, labels]);

  const project = regel.project;
  const gekozen = p.selectie?.soort === 'regel' && p.selectie.sleutel === regel.sleutel;
  const hoogte = Math.max(56, aantal * BAAN_H + RAND * 2);
  const eerste = regel.stroken.length ? regel.stroken.reduce((a, s) => (s.van < a ? s.van : a), regel.stroken[0].van) : null;
  const laatste = regel.stroken.length ? regel.stroken.reduce((a, s) => (s.tot > a ? s.tot : a), regel.stroken[0].tot) : null;
  const deadline = project?.deadline && project.status !== 'afgerond' ? dagNr(project.deadline) : null;
  const overDeadline = deadline !== null && regel.stroken.some((s) => !s.klaar && dagNr(s.tot) > deadline);
  const taken = useMemo(() => {
    const m = new Map<string, PlanTaak[]>();
    if (project) for (const t of p.taken) if (t.projectId === project.id) m.set(t.datum, [...(m.get(t.datum) ?? []), t]);
    return [...m.entries()].filter(([d]) => dagNr(d) >= schaal.start && dagNr(d) <= schaal.eind);
  }, [p.taken, project, schaal]);

  return (
    <div
      className={`pl-regel is-${regel.soort}${sleep?.naar === regel.sleutel && sleep.sleutel !== regel.sleutel ? ' is-doel' : ''}${gekozen ? ' is-gekozen' : ''}${volgorde.voor === regel.sleutel && volgorde.sleept ? ' is-voor' : ''}${sleep?.sleutel === regel.sleutel ? ' heeft-sleep' : ''}`}
      data-regel={regel.sleutel}
      onDragOver={(e) => {
        if (!volgorde.sleept || regel.soort !== 'rij') return;
        e.preventDefault();
        if (volgorde.voor !== regel.sleutel) volgorde.boven(regel.sleutel);
      }}
      onDrop={(e) => {
        e.preventDefault();
        volgorde.los();
      }}
    >
      <div
        className="pl-naam"
        style={{ width: p.naamBreedte }}
        draggable={regel.soort === 'rij'}
        onDragStart={(e) => {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', regel.naam);
          volgorde.start(regel.sleutel);
        }}
        onDragEnd={() => {
          volgorde.start(null);
          volgorde.boven(null);
        }}
      >
        {regel.soort === 'persoon' ? (
          <div className="pl-naamknop">
            {regel.persoonId ? <Persoon id={regel.persoonId} compact /> : <i className="pl-stip is-leeg" />}
            <span className="pl-naamtekst">
              <b>{regel.naam}</b>
              <small>{regel.sub}</small>
            </span>
          </div>
        ) : (
          <button type="button" className="pl-naamknop" onClick={() => p.onKies({ soort: 'regel', sleutel: regel.sleutel })} title={`${regel.naam}: kleur, status, deadline en fases`}>
            <i className={`pl-stip${regel.kleur ? '' : ' is-leeg'}`} data-kleur={regel.kleur ?? undefined} />
            <span className="pl-naamtekst">
              <b>{regel.naam}</b>
              <small>
                {project && <span className={`kp-stip kp-stip-${project.status}`} />}
                {regel.sub}
                {eerste && laatste && <span className="pl-naamweek">{weekTekst(eerste, laatste)}</span>}
              </small>
            </span>
            {regel.soort === 'rij' && !project && <span className="pl-los">Koppelen</span>}
          </button>
        )}
      </div>
      <div
        className="pl-spoor"
        style={{ width: p.breedte, height: hoogte }}
        onPointerDown={(e) => {
          if (e.pointerType === 'mouse' && e.target === e.currentTarget) p.begin(e, 'teken', regel.sleutel, null);
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget && p.klikMag()) p.onKies(null);
        }}
      >
        {deadline !== null && deadline >= schaal.start && deadline <= schaal.eind && (
          <div className={`pl-deadline${overDeadline ? ' is-over' : ''}`} style={{ left: xVan(schaal, deadline + 1) }} title={`Deadline ${kortDag(project!.deadline!)}${overDeadline ? '\nDe planning loopt door na de deadline' : ''}`}>
            <span aria-hidden="true">⚑</span>
          </div>
        )}
        {taken.map(([d, lijst]) => (
          <button
            key={d}
            type="button"
            className={`pl-taak${d < p.vandaag ? ' is-telaat' : ''}`}
            style={{ left: xVan(schaal, dagNr(d)) + ppd / 2 }}
            title={`${kortDag(d)}\n${lijst.map((t) => `• ${t.titel}`).join('\n')}`}
            aria-label={`Taak ${kortDag(d)}: ${lijst.map((t) => t.titel).join(', ')}`}
            onClick={() => p.onTaak(lijst[0].id)}
          >
            {lijst.length > 1 ? lijst.length : ''}
          </button>
        ))}
        {regel.stroken.map((s) => {
          const label = labels.get(s.id)!;
          const actief = sleep?.strook?.id === s.id && sleep.sleutel === regel.sleutel ? sleep : null;
          const extra = mee.ids.has(s.id) ? mee.dagen : 0;
          const van = actief ? actief.van : dagNr(s.van) + extra;
          const tot = actief ? actief.tot : dagNr(s.tot) + extra;
          const botst = p.botsingen.get(s.id) ?? [];
          const mijlpaal = s.soort === 'mijlpaal';
          const naam = p.naamVan(s);
          const wie = s.personen.map((id) => p.perId.get(id)?.voornaam || p.perId.get(id)?.naam).filter(Boolean);
          const px = (tot - van + 1) * ppd;
          const uitleg = [
            naam,
            mijlpaal ? `Mijlpaal · ${kortDag(s.van)}` : `${weekTekst(s.van, s.tot)} · ${periodeTekst(s.van, s.tot)} · ${lengteTekst(s.van, s.tot)}`,
            wie.join(', '),
            s.klaar ? 'Klaar' : s.voorlopig ? 'Voorlopig' : '',
            botst.length ? 'Dubbel geboekt' : '',
            s.notitie
          ].filter(Boolean);
          return (
            <div
              key={s.id}
              role="button"
              tabIndex={0}
              data-strook={s.id}
              data-kleur={p.kleurVan(s)}
              className={`pl-strook${mijlpaal ? ' is-mijlpaal' : ''}${s.voorlopig ? ' is-voorlopig' : ''}${s.klaar ? ' is-klaar' : ''}${botst.length ? ' is-dubbel' : ''}${p.selectie?.soort === 'strook' && p.selectie.id === s.id ? ' is-gekozen' : ''}${actief ? ' is-sleept' : ''}`}
              style={{
                left: mijlpaal ? xVan(schaal, van) + ppd / 2 - 9 : xVan(schaal, van) + 1,
                width: mijlpaal ? 18 : Math.max(6, px - 2),
                top: RAND + (baan.get(s.id) ?? 0) * BAAN_H,
                transform: actief?.dy ? `translateY(${actief.dy}px)` : undefined
              }}
              title={sleep ? undefined : uitleg.join('\n')}
              aria-label={uitleg.join(', ')}
              onPointerDown={(e) => {
                // Op een aanraakscherm schuift vegen het bord; een gekozen strook kun je slepen.
                const gekozenNu = p.selectie?.soort === 'strook' && p.selectie.id === s.id;
                if (e.pointerType !== 'mouse' && !gekozenNu) return;
                const greep = (e.target as HTMLElement).dataset.greep;
                p.begin(e, greep === 'l' ? 'links' : greep === 'r' ? 'rechts' : 'schuif', regel.sleutel, s);
              }}
              onClick={() => p.klikMag() && p.onKies({ soort: 'strook', id: s.id })}
              onContextMenu={(e) => p.rechtsklik(e, s)}
              onKeyDown={(e) => p.toets(e, s, regel.sleutel)}
            >
              {mijlpaal && <i className="pl-ruit" />}
              <span className={`pl-label${label.buiten ? ' is-buiten' : ''}`} style={label.buiten ? undefined : { left: p.naamBreedte + 8 }}>
                {s.klaar && <span aria-hidden="true">✓ </span>}
                {label.tekst}
              </span>
              {!mijlpaal && !label.buiten && !p.perPersoon && s.personen.length > 0 && px > labelBreedte(label.tekst) + 24 * Math.min(3, s.personen.length) + 10 && (
                <span className="pl-wie">
                  {s.personen.slice(0, 3).map((id) => (
                    <Persoon key={id} id={id} compact />
                  ))}
                </span>
              )}
              {!mijlpaal && (
                <>
                  <em data-greep="l" />
                  <em data-greep="r" />
                </>
              )}
            </div>
          );
        })}
        {sleep?.soort === 'teken' && sleep.sleutel === regel.sleutel && (
          <div className="pl-schets" data-kleur={regel.kleur ?? undefined} style={{ left: xVan(schaal, sleep.van) + 1, width: (sleep.tot - sleep.van + 1) * ppd - 2, top: RAND }} />
        )}
        {zoom === 'jaar' && regel.soort === 'project' && !sleep && <span className="pl-uitnodiging" style={{ left: p.naamBreedte + 12 }}>Sleep hier om in te plannen</span>}
      </div>
    </div>
  );
}
