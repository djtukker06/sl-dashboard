'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { typtIn } from '@/lib/agenda/client';
import { korteDatum } from '@/lib/dashboard/tijd';
import { PROJECT_STATUS_LABEL } from '@/lib/crm/projectstatus';
import { planningApi, type PlanningData } from '@/lib/planning/client';
import {
  alsTabel,
  botsingenVan,
  dagNr,
  echteStappen,
  isDag,
  latere,
  lengteTekst,
  maandagNr,
  naamSleutel,
  nrDag,
  omgekeerd,
  opBegin,
  plaatsTraject,
  rijTitel,
  schuif,
  weekNr,
  weekTekst,
  type Botsing,
  type Dicht,
  type Rij,
  type Stap,
  type Strook,
  type Traject
} from '@/lib/planning/kern';
import type { Project } from '@/lib/agenda/types';
import { useToast } from '@/components/agenda/Toast';
import { NieuwProject } from '@/components/crm/NieuwProject';
import { ModuleKop } from '@/components/shell/ModuleKop';
import type { MenuRegel } from '@/components/shell/ContextMenu';
import { useTaakDialoog, useTaakGebeurtenis } from '@/components/taken/TakenProvider';
import { useTeam } from '@/components/team/TeamProvider';
import { Kies } from '@/components/Kies';
import { Koppelen, NieuweStrook, type StrookKeuze, type StrookStart } from './Dialogen';
import { RegelPaneel, StrookPaneel, WeekPaneel } from './Paneel';
import { Tijdlijn } from './Tijdlijn';
import { ZOOMS, nieuweRij, nieuweStrook, volgendePlek, type Regel, type Selectie, type Zoom } from './model';

const VOORKEUR = 'sl-planning';
const VERVERS_MS = 60_000;
const MAX_ONGEDAAN = 100;

interface Voorkeur {
  zoom: Zoom;
  perPersoon: boolean;
  meeschuiven: boolean;
  taken: boolean;
  afgerond: boolean;
}

/**
 * /planning: de strokenplanning. Rijen zijn projecten uit het CRM, stroken zijn periodes of
 * mijlpalen. Elke wijziging staat meteen op het scherm en gaat daarna in volgorde naar de server
 * (alles of niets per handeling); lukt dat niet, dan halen we de echte stand weer op.
 */
export function PlanningApp({ start, vandaag, openProject, openStrook }: { start: PlanningData; vandaag: string; openProject: string | null; openStrook: string | null }) {
  const toast = useToast();
  const taak = useTaakDialoog();
  const { mijnId, leden, perId } = useTeam();
  const [data, setData] = useState(start);
  const [voorkeur, setVoorkeur] = useState<Voorkeur>({ zoom: 'half', perPersoon: false, meeschuiven: false, taken: true, afgerond: false });
  const [klant, setKlant] = useState('');
  const [mijn, setMijn] = useState(false);
  const [q, setQ] = useState('');
  const [selectie, setSelectie] = useState<Selectie>(null);
  const [titelFocus, setTitelFocus] = useState(false);
  const [dialoog, setDialoog] = useState<{ soort: 'strook'; start: StrookStart } | { soort: 'koppelen' } | null>(null);
  const [weergaveOpen, setWeergaveOpen] = useState(false);
  const [bezig, setBezig] = useState(0);
  const [aantal, setAantal] = useState({ terug: 0, opnieuw: 0 });
  const [druk, setDruk] = useState<{ van: number; tot: number } | null>(null);
  const [vlak, setVlak] = useState({ breedte: 0, naam: 252 });
  const bordRef = useRef<HTMLDivElement>(null);
  const zoekRef = useRef<HTMLInputElement>(null);
  const weergaveRef = useRef<HTMLDivElement>(null);

  // De laatste stand, ook voor handelingen die elkaar snel opvolgen (toetsen, slepen).
  const nu = useRef(start.planning);
  const terug = useRef<Stap[][]>([]);
  const opnieuw = useRef<Stap[][]>([]);
  const rij = useRef<Promise<unknown>>(Promise.resolve());
  const open = useRef(0);
  const versie = useRef(0);
  const nogEens = useRef(false);
  const sleept = useRef(false);

  // ---------- voorkeuren ----------
  useEffect(() => {
    try {
      const v = JSON.parse(localStorage.getItem(VOORKEUR) || '{}') as Partial<Voorkeur>;
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setVoorkeur((o) => ({
        zoom: ZOOMS.some((z) => z.id === v.zoom) ? (v.zoom as Zoom) : o.zoom,
        perPersoon: v.perPersoon === true,
        meeschuiven: v.meeschuiven === true,
        taken: v.taken !== false,
        afgerond: v.afgerond === true
      }));
    } catch {
      /* geen opslag */
    }
  }, []);
  const kies = useCallback((d: Partial<Voorkeur>) => {
    setVoorkeur((o) => {
      const n = { ...o, ...d };
      try {
        localStorage.setItem(VOORKEUR, JSON.stringify(n));
      } catch {
        /* geen opslag */
      }
      return n;
    });
  }, []);

  // ---------- opslaan ----------
  const pasToe = useCallback((stappen: Stap[]) => {
    const p = nu.current;
    const doe = <T extends { id: string }>(lijst: T[], tabel: Stap['tabel']): T[] => {
      const van = stappen.filter((s) => s.tabel === tabel);
      if (!van.length) return lijst;
      const m = new Map(lijst.map((x) => [x.id, x]));
      for (const s of van) {
        if (s.nieuw) m.set(s.id, s.nieuw as unknown as T);
        else m.delete(s.id);
      }
      return [...m.values()];
    };
    let stroken = doe(p.stroken, 'stroken');
    const rijen = doe(p.rijen, 'rijen');
    if (rijen !== p.rijen) stroken = stroken.filter((s) => rijen.some((r) => r.id === s.rijId));
    nu.current = { rijen, stroken, dicht: doe(p.dicht, 'dicht') };
    versie.current++;
    setData((d) => ({ ...d, planning: nu.current }));
  }, []);

  const herlaad = useCallback(async (dwing = false) => {
    if (!dwing && (open.current || sleept.current)) return;
    const v = versie.current;
    try {
      const n = await planningApi.ophalen();
      // Intussen iets gewijzigd: dit antwoord is al oud.
      if (v !== versie.current || (!dwing && (open.current || sleept.current))) return;
      nu.current = n.planning;
      setData(n);
    } catch {
      /* volgende keer beter; opslaan meldt zelf wat er mis is */
    }
  }, []);

  const verstuur = useCallback(
    (stappen: Stap[]): Promise<boolean> => {
      open.current++;
      setBezig(open.current);
      const klaar = rij.current.then(async () => {
        let goed = true;
        try {
          const { gemist } = await planningApi.opslaan(stappen);
          if (gemist) {
            goed = false;
            toast('Iemand anders heeft dit net verwijderd. De planning is bijgewerkt.', { fout: true });
          }
        } catch (e) {
          goed = false;
          toast(e instanceof Error ? e.message : 'Niet opgeslagen.', { fout: true });
        }
        open.current--;
        setBezig(open.current);
        if (!goed) {
          terug.current = [];
          opnieuw.current = [];
          setAantal({ terug: 0, opnieuw: 0 });
          // Staat er nog meer in de rij, dan aan het eind nog eens (die wijzigingen komen er nog bij).
          nogEens.current = open.current > 0;
          await herlaad(true);
        } else if (nogEens.current && !open.current) {
          nogEens.current = false;
          await herlaad(true);
        }
        return goed;
      });
      rij.current = klaar;
      return klaar;
    },
    [herlaad, toast]
  );

  const doe = useCallback(
    (stappen: Stap[]): Promise<boolean> => {
      const echt = echteStappen(stappen);
      if (!echt.length) return Promise.resolve(true);
      pasToe(echt);
      terug.current = [...terug.current.slice(-(MAX_ONGEDAAN - 1)), echt];
      opnieuw.current = [];
      setAantal({ terug: terug.current.length, opnieuw: 0 });
      return verstuur(echt);
    },
    [pasToe, verstuur]
  );

  const spoel = useCallback(
    (richting: 'terug' | 'opnieuw') => {
      const [van, naar] = richting === 'terug' ? [terug, opnieuw] : [opnieuw, terug];
      const s = van.current.at(-1);
      if (!s) return;
      van.current = van.current.slice(0, -1);
      naar.current = [...naar.current, s];
      setAantal({ terug: terug.current.length, opnieuw: opnieuw.current.length });
      const stappen = richting === 'terug' ? omgekeerd(s) : s;
      pasToe(stappen);
      void verstuur(stappen);
    },
    [pasToe, verstuur]
  );
  const weg = (tekst: string) => toast(tekst, { actie: { label: 'Ongedaan maken', onClick: () => spoel('terug') } });

  // Wat een ander wijzigt: bij terugkomen en elke minuut (zolang het tabblad zichtbaar is).
  useEffect(() => {
    const terugIn = () => document.visibilityState === 'visible' && void herlaad();
    const t = setInterval(terugIn, VERVERS_MS);
    window.addEventListener('focus', terugIn);
    document.addEventListener('visibilitychange', terugIn);
    return () => {
      clearInterval(t);
      window.removeEventListener('focus', terugIn);
      document.removeEventListener('visibilitychange', terugIn);
    };
  }, [herlaad]);
  useTaakGebeurtenis(() => void herlaad());
  // Nog iets onderweg: waarschuwen bij sluiten.
  useEffect(() => {
    if (!bezig) return;
    const vraag = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', vraag);
    return () => window.removeEventListener('beforeunload', vraag);
  }, [bezig]);

  // ---------- afgeleid ----------
  const { planning, projecten, taken, klanten } = data;
  const { zoom, perPersoon, meeschuiven } = voorkeur;
  const projectVan = useMemo(() => new Map(projecten.map((p) => [p.id, p])), [projecten]);
  const rijVan = useMemo(() => new Map(planning.rijen.map((r) => [r.id, r])), [planning.rijen]);
  const projectVanStrook = useCallback((s: Strook) => projectVan.get(rijVan.get(s.rijId)?.projectId ?? '') ?? null, [projectVan, rijVan]);
  const rijNaam = useCallback((r: Rij | undefined) => (r ? rijTitel(r, projectVan.get(r.projectId ?? '') ?? null).naam : 'Planning'), [projectVan]);
  /** "Bakkerij Jansen · Ontwerp", voor meldingen en lijstjes. */
  const naamVan = useCallback((s: Strook) => [rijNaam(rijVan.get(s.rijId)), s.titel || projectVanStrook(s)?.naam].filter((x, i, a) => x && a.findIndex((y) => naamSleutel(y) === naamSleutel(x)) === i).join(' · '), [rijNaam, rijVan, projectVanStrook]);
  const titelVan = useCallback((s: Strook) => (perPersoon ? naamVan(s) : s.titel || (s.soort === 'mijlpaal' ? 'Mijlpaal' : lengteTekst(s.van, s.tot))), [perPersoon, naamVan]);

  const botsingen = useMemo(() => {
    // Een afgerond project houdt niemand meer bezig.
    const actief = planning.stroken.filter((s) => projectVanStrook(s)?.status !== 'afgerond');
    const m = new Map<string, Botsing[]>();
    for (const s of actief) {
      const b = botsingenVan(s, actief, planning.dicht);
      if (b.length) m.set(s.id, b);
    }
    return m;
  }, [planning.stroken, planning.dicht, projectVanStrook]);

  const afgerondInPlanning = useMemo(() => planning.rijen.filter((r) => projectVan.get(r.projectId ?? '')?.status === 'afgerond').length, [planning.rijen, projectVan]);

  const regels = useMemo<Regel[]>(() => {
    const z = naamSleutel(q);
    const perRij = new Map<string, Strook[]>();
    for (const s of [...planning.stroken].sort(opBegin)) perRij.set(s.rijId, [...(perRij.get(s.rijId) ?? []), s]);
    const klantVan = (r: Rij | null, p: Project | null) => (p ? p.klantId : (r?.klantId ?? null));
    const klantNaam = (r: Rij | null, p: Project | null) => p?.klantNaam ?? (r?.klantId ? klanten[r.klantId] : null) ?? '';
    const mag = (r: Rij | null, p: Project | null, stroken: Strook[]) =>
      (voorkeur.afgerond || p?.status !== 'afgerond') &&
      (!klant || klantVan(r, p) === klant) &&
      (!mijn || p?.eigenaren.includes(mijnId) || stroken.some((s) => s.personen.includes(mijnId))) &&
      (!z || naamSleutel([p?.naam, r?.naam, klantNaam(r, p), ...stroken.flatMap((s) => [s.titel, s.notitie])].join(' ')).includes(z));
    const naarRegel = (r: Rij | null, p: Project | null, stroken: Strook[]): Regel => {
      const { naam, sub } = rijTitel(r, p);
      return {
        sleutel: r ? r.id : `p:${p!.id}`,
        soort: r ? 'rij' : 'project',
        rij: r,
        project: p,
        persoonId: null,
        naam,
        sub: sub || (!p && naamSleutel(klantNaam(r, p)) !== naamSleutel(naam) ? klantNaam(r, p) : ''),
        kleur: r?.kleur ?? null,
        stroken
      };
    };
    const rijen = [...planning.rijen].sort((a, b) => a.positie - b.positie || (a.id < b.id ? -1 : 1));
    const inPlanning = rijen
      .map((r) => ({ r, p: projectVan.get(r.projectId ?? '') ?? null, s: perRij.get(r.id) ?? [] }))
      .filter(({ r, p, s }) => mag(r, p, s))
      .map(({ r, p, s }) => naarRegel(r, p, s));

    if (perPersoon) {
      const alle = inPlanning.flatMap((r) => r.stroken);
      const uit: Regel[] = leden
        .filter((l) => (l.actief || alle.some((s) => s.personen.includes(l.id))) && (!mijn || l.id === mijnId))
        .sort((a, b) => Number(b.id === mijnId) - Number(a.id === mijnId) || a.naam.localeCompare(b.naam, 'nl'))
        .map((l) => {
          const stroken = alle.filter((s) => s.personen.includes(l.id)).sort(opBegin);
          const lopend = stroken.filter((s) => !s.klaar && s.van <= vandaag && s.tot >= vandaag).length;
          return { sleutel: `u:${l.id}`, soort: 'persoon', rij: null, project: null, persoonId: l.id, naam: l.voornaam || l.naam, sub: lopend ? `nu ${lopend} ${lopend === 1 ? 'strook' : 'stroken'}` : 'nu niets', kleur: null, stroken };
        });
      const niemand = mijn ? [] : alle.filter((s) => !s.personen.length).sort(opBegin);
      if (niemand.length) uit.push({ sleutel: 'u:', soort: 'persoon', rij: null, project: null, persoonId: null, naam: 'Nog niemand', sub: 'sleep naar een persoon', kleur: null, stroken: niemand });
      return uit;
    }

    const bezet = new Set(planning.rijen.map((r) => r.projectId));
    const los = projecten.filter((p) => !bezet.has(p.id) && p.status !== 'afgerond' && mag(null, p, [])).map((p) => naarRegel(null, p, []));
    return [...inPlanning, ...los];
  }, [planning.rijen, planning.stroken, projecten, projectVan, klanten, klant, mijn, mijnId, q, voorkeur.afgerond, perPersoon, leden, vandaag]);

  const klantOpties = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of projecten) if (p.klantId && (p.status !== 'afgerond' || planning.rijen.some((r) => r.projectId === p.id))) m.set(p.klantId, p.klantNaam ?? 'Klant');
    for (const r of planning.rijen) if (!r.projectId && r.klantId && klanten[r.klantId]) m.set(r.klantId, klanten[r.klantId]);
    return [...m].sort((a, b) => a[1].localeCompare(b[1], 'nl'));
  }, [projecten, planning.rijen, klanten]);

  const ongekoppeld = useMemo(() => planning.rijen.filter((r) => !r.projectId || !projectVan.has(r.projectId)), [planning.rijen, projectVan]);

  // ---------- tijdschaal ----------
  useEffect(() => {
    const el = bordRef.current;
    if (!el) return;
    const meet = () => setVlak({ breedte: el.clientWidth, naam: window.innerWidth <= 720 ? 128 : 252 });
    meet();
    const ro = new ResizeObserver(meet);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const schaal = useMemo(() => {
    const z = ZOOMS.find((x) => x.id === zoom)!;
    if (druk) return { start: druk.van, eind: druk.tot, ppd: Math.max(1.5, (1480 - vlak.naam) / (druk.tot - druk.van + 1)) };
    const t = dagNr(vandaag);
    const van = Math.min(t - 56, ...planning.stroken.map((s) => dagNr(s.van) - 14));
    const tot = Math.max(t + 400, ...planning.stroken.map((s) => dagNr(s.tot) + 120));
    return { start: maandagNr(van), eind: maandagNr(tot) + 6, ppd: Math.max(z.min, ((vlak.breedte || 1100) - vlak.naam) / z.dagen) };
  }, [zoom, druk, vandaag, planning.stroken, vlak]);

  // Bij een andere zoom (of als het begin opschuift) blijft dezelfde dag links in beeld.
  const plek = useRef<{ dag: number; schaal: typeof schaal } | null>(null);
  useEffect(() => {
    const el = bordRef.current;
    if (!el || !vlak.breedte || druk) return;
    const oud = plek.current;
    const dag = oud ? oud.schaal.start + el.scrollLeft / oud.schaal.ppd : maandagNr(dagNr(vandaag)) - 7;
    if (!oud || oud.schaal !== schaal) el.scrollLeft = (dag - schaal.start) * schaal.ppd;
    plek.current = { dag, schaal };
  }, [schaal, vlak.breedte, vandaag, druk]);

  const naarDag = useCallback(
    (nr: number, glad = true) => bordRef.current?.scrollTo({ left: Math.max(0, (nr - schaal.start) * schaal.ppd), behavior: glad ? 'smooth' : 'auto' }),
    [schaal]
  );
  const naarVandaag = useCallback(() => naarDag(maandagNr(dagNr(vandaag)) - 7), [naarDag, vandaag]);
  const blader = (richting: -1 | 1) => {
    const el = bordRef.current;
    el?.scrollBy({ left: richting * (el.clientWidth - vlak.naam) * 0.8, behavior: 'smooth' });
  };

  /** Een strook of regel in beeld brengen (na de render). */
  const toon = useCallback((zoek: string) => {
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const bord = bordRef.current;
        const el = bord?.querySelector<HTMLElement>(zoek);
        if (!bord || !el) return;
        const b = bord.getBoundingClientRect();
        const r = el.getBoundingClientRect();
        const naam = window.innerWidth <= 720 ? 128 : 252;
        const kop = 76;
        const links = r.left < b.left + naam || r.left > b.right - 60 ? bord.scrollLeft + r.left - b.left - naam - 40 : bord.scrollLeft;
        const boven = r.top < b.top + kop || r.bottom > b.bottom - 44 ? bord.scrollTop + r.top - b.top - kop - 40 : bord.scrollTop;
        bord.scrollTo({ left: zoek.startsWith('[data-strook') ? links : bord.scrollLeft, top: boven, behavior: 'smooth' });
      })
    );
  }, []);

  const kiesIets = useCallback(
    (s: Selectie, focus = false) => {
      setTitelFocus(focus);
      setSelectie(s);
      if (s?.soort === 'strook') toon(`[data-strook="${s.id}"]`);
      if (s?.soort === 'regel') toon(`[data-regel="${s.sleutel}"]`);
    },
    [toon]
  );

  // Vanaf een project-, klantpagina of het dashboard: meteen op de goede plek.
  useEffect(() => {
    const s = openStrook && nu.current.stroken.find((x) => x.id === openStrook);
    const r = openProject && nu.current.rijen.find((x) => x.projectId === openProject);
    if (s) kiesIets({ soort: 'strook', id: s.id });
    else if (openProject && (r || start.projecten.some((p) => p.id === openProject && p.status !== 'afgerond'))) kiesIets({ soort: 'regel', sleutel: r ? r.id : `p:${openProject}` });
    if (openStrook || openProject) window.history.replaceState(null, '', '/planning');
    // Alleen bij binnenkomst.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------- handelingen ----------
  const strookMet = (id: string) => nu.current.stroken.find((s) => s.id === id);

  function wijzigStrook(id: string, d: Partial<Strook>) {
    const oud = strookMet(id);
    if (oud) void doe([{ tabel: 'stroken', id, oud, nieuw: { ...oud, ...d } }]);
  }

  /** Nieuwe periode; met "latere stroken meeschuiven" gaat alles erna op die rij mee. */
  function zetPeriode(id: string, van: string, tot: string, extra: Partial<Strook> = {}) {
    const oud = strookMet(id);
    if (!oud || !isDag(van) || !isDag(tot)) return;
    const stappen: Stap[] = [{ tabel: 'stroken', id, oud, nieuw: { ...oud, ...extra, van, tot } }];
    const dagen = dagNr(tot) - dagNr(oud.tot);
    if (meeschuiven && dagen && (extra.rijId ?? oud.rijId) === oud.rijId) {
      for (const x of latere(oud, nu.current.stroken)) stappen.push({ tabel: 'stroken', id: x.id, oud: x, nieuw: schuif(x, dagen) });
    }
    void doe(stappen);
  }

  /** De rij bij een regel; een project dat nog niet in de planning staat krijgt er één. */
  function rijBij(sleutel: string): { rij: Rij; stappen: Stap[] } | null {
    const bestaand = nu.current.rijen.find((r) => r.id === sleutel || `p:${r.projectId}` === sleutel);
    if (bestaand) return { rij: bestaand, stappen: [] };
    const p = sleutel.startsWith('p:') ? projectVan.get(sleutel.slice(2)) : null;
    if (!p) return null;
    const r = nieuweRij(p, nu.current.rijen);
    return { rij: r, stappen: [{ tabel: 'rijen', id: r.id, oud: null, nieuw: r }] };
  }

  function maakStrook(sleutel: string, van: string, tot: string, extra: Partial<Strook> = {}, focus = true) {
    const r = rijBij(sleutel);
    if (!r) return;
    const s = nieuweStrook(r.rij.id, van, tot, extra);
    void doe([...r.stappen, { tabel: 'stroken', id: s.id, oud: null, nieuw: s }]);
    kiesIets({ soort: 'strook', id: s.id }, focus);
  }

  function maakTraject(sleutel: string, t: Traject, vanaf: string, personen: string[] = []) {
    const r = rijBij(sleutel);
    if (!r) return;
    const stroken = plaatsTraject(t, vanaf, nu.current.dicht).map(({ van, tot, ...f }) => nieuweStrook(r.rij.id, van, tot, { ...f, personen: f.soort === 'strook' ? personen : [] }));
    void doe([...r.stappen, ...stroken.map((s): Stap => ({ tabel: 'stroken', id: s.id, oud: null, nieuw: s }))]);
    kiesIets({ soort: 'regel', sleutel: r.rij.id });
    toon(`[data-strook="${stroken[0].id}"]`);
    weg(`${t.naam}: ${stroken.length} fases ingepland.`);
  }

  function verwijderStrook(s: Strook) {
    setSelectie((x) => (x?.soort === 'strook' && x.id === s.id ? null : x));
    void doe([{ tabel: 'stroken', id: s.id, oud: strookMet(s.id) ?? s, nieuw: null }]);
    weg(`${naamVan(s)} verwijderd.`);
  }

  function dupliceer(s: Strook) {
    const n: Strook = { ...schuif(s, Math.ceil((dagNr(s.tot) - dagNr(s.van) + 1) / 7) * 7), id: crypto.randomUUID(), klaar: false };
    void doe([{ tabel: 'stroken', id: n.id, oud: null, nieuw: n }]);
    kiesIets({ soort: 'strook', id: n.id });
  }

  function verwijderRij(r: Rij) {
    const stroken = nu.current.stroken.filter((s) => s.rijId === r.id);
    setSelectie(null);
    // Ongedaan maken loopt achterstevoren door dezelfde stappen: de server maakt altijd eerst de rij.
    void doe([...stroken.map((s): Stap => ({ tabel: 'stroken', id: s.id, oud: s, nieuw: null })), { tabel: 'rijen', id: r.id, oud: r, nieuw: null }]);
    weg(`${rijNaam(r)} is uit de planning. Het project zelf blijft staan.`);
  }

  function zetVolgorde(sleutel: string, voor: string | null) {
    const alle = [...nu.current.rijen].sort((a, b) => a.positie - b.positie || (a.id < b.id ? -1 : 1)).filter((r) => r.id !== sleutel);
    const r = nu.current.rijen.find((x) => x.id === sleutel);
    if (!r) return;
    const i = voor ? alle.findIndex((x) => x.id === voor) : alle.length;
    alle.splice(i < 0 ? alle.length : i, 0, r);
    void doe(alle.map((x, n): Stap => ({ tabel: 'rijen', id: x.id, oud: x, nieuw: { ...x, positie: n + 1 } })));
  }
  function schuifRij(sleutel: string, richting: -1 | 1) {
    const zichtbaar = regels.filter((r) => r.soort === 'rij').map((r) => r.sleutel);
    const i = zichtbaar.indexOf(sleutel);
    if (richting === -1 && i > 0) zetVolgorde(sleutel, zichtbaar[i - 1]);
    if (richting === 1 && i >= 0 && i < zichtbaar.length - 1) zetVolgorde(sleutel, zichtbaar[i + 2] ?? null);
  }

  /** Losgelaten na slepen: andere periode, en misschien een ander project of een andere persoon. */
  function opZet(s: Strook, van: string, tot: string, naar: string, uit: string) {
    if (naar === uit) return zetPeriode(s.id, van, tot);
    if (naar.startsWith('u:')) {
      const erin = naar.slice(2);
      const personen = s.personen.filter((p) => p !== uit.slice(2) && p !== erin);
      return zetPeriode(s.id, van, tot, { personen: erin ? [...personen, erin] : personen });
    }
    const r = rijBij(naar);
    const oud = strookMet(s.id);
    if (r && oud) void doe([...r.stappen, { tabel: 'stroken', id: s.id, oud, nieuw: { ...oud, rijId: r.rij.id, van, tot } }]);
  }

  function opTeken(sleutel: string, van: string, tot: string) {
    // Op de regel van een persoon weten we het project nog niet.
    if (sleutel.startsWith('u:')) setDialoog({ soort: 'strook', start: { van, tot, personen: sleutel.length > 2 ? [sleutel.slice(2)] : [] } });
    else maakStrook(sleutel, van, tot);
  }

  function nieuw() {
    const sleutel = selectie?.soort === 'regel' ? selectie.sleutel : selectie?.soort === 'strook' ? (strookMet(selectie.id)?.rijId ?? '') : '';
    const r = nu.current.rijen.find((x) => x.id === sleutel);
    const projectId = r?.projectId ?? (sleutel.startsWith('p:') ? sleutel.slice(2) : null);
    const van = r ? volgendePlek(nu.current.stroken.filter((s) => s.rijId === r.id), vandaag) : volgendePlek([], vandaag);
    setDialoog({ soort: 'strook', start: { van, tot: nrDag(dagNr(van) + 13), personen: [], projectId } });
  }

  async function koppel(paren: { rij: Rij; project: Project }[]) {
    setData((d) => ({ ...d, projecten: [...d.projecten.filter((p) => !paren.some((x) => x.project.id === p.id)), ...paren.map((x) => x.project)].sort((a, b) => a.naam.localeCompare(b.naam, 'nl')) }));
    const goed = await doe(paren.map(({ rij: r, project: p }): Stap => ({ tabel: 'rijen', id: r.id, oud: r, nieuw: { ...r, projectId: p.id, klantId: p.klantId } })));
    if (!goed) throw new Error('Koppelen is niet opgeslagen. Probeer het opnieuw.');
    toast(paren.length === 1 ? `Gekoppeld aan ${paren[0].project.naam}` : `${paren.length} rijen gekoppeld`);
  }

  function menuVan(s: Strook): MenuRegel[] {
    const p = projectVanStrook(s);
    return [
      { label: 'Openen', onKies: () => kiesIets({ soort: 'strook', id: s.id }) },
      { label: 'Dupliceren', onKies: () => dupliceer(s) },
      'lijn',
      { label: 'Voorlopig', vink: s.voorlopig, onKies: () => wijzigStrook(s.id, { voorlopig: !s.voorlopig }) },
      { label: 'Klaar', vink: s.klaar, onKies: () => wijzigStrook(s.id, { klaar: !s.klaar }) },
      {
        label: 'Wie',
        sub: leden
          .filter((l) => l.actief)
          .map((l) => ({
            label: l.voornaam || l.naam,
            vink: s.personen.includes(l.id),
            onKies: () => wijzigStrook(s.id, { personen: s.personen.includes(l.id) ? s.personen.filter((x) => x !== l.id) : [...s.personen, l.id] })
          }))
      },
      p && { label: '+ Taak', onKies: () => nieuweTaak(s) },
      'lijn',
      { label: 'Verwijderen', gevaar: true, toets: 'Del', onKies: () => verwijderStrook(s) }
    ];
  }

  function nieuweTaak(s: Strook) {
    const p = projectVanStrook(s);
    if (!p) return;
    const datum = vandaag > s.van && vandaag <= s.tot ? vandaag : s.tot < vandaag ? vandaag : s.van;
    taak.nieuw({ titel: s.titel, datum, project: { id: p.id, naam: p.naam, klantId: p.klantId, klantNaam: p.klantNaam }, voorWie: s.personen.length ? s.personen : undefined });
  }

  async function kopieer() {
    setWeergaveOpen(false);
    const volg = new Map(regels.map((r, i) => [r.sleutel, i]));
    const zichtbaar = [...new Map(regels.flatMap((r) => r.stroken).map((s) => [s.id, s])).values()];
    const tabel = zichtbaar
      .sort((a, b) => (volg.get(a.rijId) ?? 0) - (volg.get(b.rijId) ?? 0) || opBegin(a, b))
      .map((s) => {
        const p = projectVanStrook(s);
        const r = rijVan.get(s.rijId);
        return { klant: p?.klantNaam ?? klanten[r?.klantId ?? ''] ?? '', project: p?.naam ?? r?.naam ?? '', status: p ? PROJECT_STATUS_LABEL[p.status] : '', strook: s, wie: s.personen.map((id) => perId.get(id)?.naam).filter(Boolean).join(', ') };
      });
    try {
      await navigator.clipboard.writeText(alsTabel(tabel, planning.dicht));
      toast(`${tabel.length} ${tabel.length === 1 ? 'strook' : 'stroken'} gekopieerd. Plak ze in Excel of Sheets.`);
    } catch {
      toast('Je browser staat kopiëren niet toe.', { fout: true });
    }
  }

  /** Drukt precies de periode af die in beeld is, liggend op één breedte. */
  function afdrukken() {
    setWeergaveOpen(false);
    const el = bordRef.current;
    if (!el) return;
    const van = maandagNr(Math.floor(schaal.start + el.scrollLeft / schaal.ppd));
    const tot = maandagNr(Math.floor(schaal.start + (el.scrollLeft + el.clientWidth - vlak.naam - 1) / schaal.ppd)) + 6;
    const dag = schaal.start + el.scrollLeft / schaal.ppd;
    flushSync(() => {
      setSelectie(null);
      setDruk({ van, tot });
    });
    el.scrollLeft = 0;
    window.print();
    flushSync(() => setDruk(null));
    el.scrollLeft = (dag - schaal.start) * schaal.ppd;
  }

  const botslijst = regels.flatMap((r) => r.stroken).filter((s, i, a) => botsingen.has(s.id) && a.findIndex((x) => x.id === s.id) === i);
  const botsRef = useRef(0);

  // ---------- toetsen ----------
  const toetsen = useRef<(e: KeyboardEvent) => void>(() => {});
  useEffect(() => {
    toetsen.current = (e) => {
      if (document.querySelector('[role="dialog"], [role="menu"]')) return;
      const mod = e.metaKey || e.ctrlKey;
      const k = e.key.toLowerCase();
      if (e.key === 'Escape' && (selectie || weergaveOpen)) {
        (document.activeElement as HTMLElement | null)?.blur();
        setSelectie(null);
        setWeergaveOpen(false);
        return;
      }
      if (typtIn(e.target)) return;
      if (mod && (k === 'z' || k === 'y')) {
        e.preventDefault();
        spoel(k === 'y' || e.shiftKey ? 'opnieuw' : 'terug');
      } else if (mod || e.altKey) return;
      else if (e.key === '/') {
        e.preventDefault();
        zoekRef.current?.focus();
      } else if (k === 's') {
        e.preventDefault();
        nieuw();
      } else if (k === 'v') naarVandaag();
      else if (['1', '2', '3', '4'].includes(k)) kies({ zoom: ZOOMS[Number(k) - 1].id });
    };
  });
  useEffect(() => {
    const f = (e: KeyboardEvent) => toetsen.current(e);
    document.addEventListener('keydown', f);
    return () => document.removeEventListener('keydown', f);
  }, []);
  useEffect(() => {
    if (!weergaveOpen) return;
    const buiten = (e: PointerEvent) => !weergaveRef.current?.contains(e.target as Node) && setWeergaveOpen(false);
    document.addEventListener('pointerdown', buiten);
    return () => document.removeEventListener('pointerdown', buiten);
  }, [weergaveOpen]);

  // ---------- paneel ----------
  const gekozenStrook = selectie?.soort === 'strook' ? planning.stroken.find((s) => s.id === selectie.id) : undefined;
  const gekozenRegel =
    selectie?.soort === 'regel'
      ? (regels.find((r) => r.sleutel === selectie.sleutel) ?? regels.find((r) => r.rij && `p:${r.rij.projectId}` === selectie.sleutel) ?? regelVan(planning.rijen.find((r) => r.id === selectie.sleutel)))
      : undefined;
  function regelVan(r: Rij | undefined): Regel | undefined {
    if (!r) return undefined;
    const p = projectVan.get(r.projectId ?? '') ?? null;
    return { sleutel: r.id, soort: 'rij', rij: r, project: p, persoonId: null, ...rijTitel(r, p), kleur: r.kleur, stroken: planning.stroken.filter((s) => s.rijId === r.id).sort(opBegin) };
  }
  const nietIngepland = regels.filter((r) => r.soort === 'project').length;
  const leeg = regels.length === 0;
  const filtert = !!klant || mijn || !!q.trim();

  const regelKeuze = (
    <div className="ag-segment" role="group" aria-label="Regels">
      {([false, true] as const).map((v) => (
        <button key={String(v)} type="button" className={perPersoon === v ? 'is-aan' : ''} aria-pressed={perPersoon === v} onClick={() => kies({ perPersoon: v })}>
          {v ? 'Per persoon' : 'Per project'}
        </button>
      ))}
    </div>
  );
  const klantKeuze = (
    <Kies className="ag-veld pl-klant" aria-label="Filter op klant" value={klant} onChange={(e) => setKlant(e.target.value)}>
      <option value="">Alle klanten</option>
      {klantOpties.map(([id, naam]) => (
        <option key={id} value={id}>
          {naam}
        </option>
      ))}
    </Kies>
  );

  return (
    <div className="pl-app">
      <ModuleKop label={`Strokenplanning · week ${weekNr(dagNr(vandaag))}`} titel="Planning">
        <span className="pl-status" role="status">
          {bezig ? 'Opslaan…' : ''}
        </span>
        <NieuwProject
          klasse="db-knop"
          onKlaar={(p) => {
            setData((d) => ({ ...d, projecten: [...d.projecten.filter((x) => x.id !== p.id), p] }));
            const r = nieuweRij(p, nu.current.rijen);
            void doe([{ tabel: 'rijen', id: r.id, oud: null, nieuw: r }]);
            kies({ perPersoon: false });
            kiesIets({ soort: 'regel', sleutel: r.id });
          }}
        />
        <button type="button" className="db-knop db-knop-primair" onClick={nieuw}>
          + Strook
        </button>
      </ModuleKop>

      <div className="pl-balk">
        <div className="ag-segment" role="group" aria-label="Zoom">
          {ZOOMS.map((z, i) => (
            <button key={z.id} type="button" className={zoom === z.id ? 'is-aan' : ''} aria-pressed={zoom === z.id} title={`${z.label} (${i + 1})`} onClick={() => kies({ zoom: z.id })}>
              {z.label}
            </button>
          ))}
        </div>
        <div className="pl-blader">
          <button type="button" className="ag-icoonknop" aria-label="Eerder" onClick={() => blader(-1)}>
            ‹
          </button>
          <button type="button" className="db-knop" title="Naar vandaag (v)" onClick={naarVandaag}>
            Vandaag
          </button>
          <button type="button" className="ag-icoonknop" aria-label="Later" onClick={() => blader(1)}>
            ›
          </button>
        </div>
        <div className="pl-breed">{regelKeuze}</div>
        {botslijst.length > 0 && (
          <button
            type="button"
            className="pl-dubbel"
            title="Iemand staat tegelijk op meer stroken. Klik om ze langs te lopen."
            onClick={() => kiesIets({ soort: 'strook', id: botslijst[botsRef.current++ % botslijst.length].id })}
          >
            {botslijst.length} dubbel geboekt
          </button>
        )}
        <div className="pl-rechts">
          <button type="button" className="ag-icoonknop" aria-label="Ongedaan maken" title="Ongedaan maken (Ctrl+Z)" disabled={!aantal.terug} onClick={() => spoel('terug')}>
            <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
              <path d="M6 3L2.5 6.5 6 10M3 6.5h6.5a4 4 0 0 1 0 8H7" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <button type="button" className="ag-icoonknop" aria-label="Opnieuw doen" title="Opnieuw doen (Ctrl+Shift+Z)" disabled={!aantal.opnieuw} onClick={() => spoel('opnieuw')}>
            <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
              <path d="M10 3l3.5 3.5L10 10M13 6.5H6.5a4 4 0 0 0 0 8H9" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <div className="pl-breed">{klantKeuze}</div>
          <div className="kl-zoek pl-zoek">
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
              <circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
              <path d="M10.5 10.5L14 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
            <input
              ref={zoekRef}
              className="kl-zoek-veld"
              type="search"
              placeholder="Zoeken"
              aria-label="Zoek op project, klant of strook"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Escape') return;
                e.stopPropagation();
                setQ('');
                e.currentTarget.blur();
              }}
            />
          </div>
          <div className="pl-weergave" ref={weergaveRef}>
            <button type="button" className="db-knop" aria-expanded={weergaveOpen} onClick={() => setWeergaveOpen(!weergaveOpen)}>
              Weergave <span aria-hidden="true">▾</span>
            </button>
            {weergaveOpen && (
              <div className="pl-popover">
                {/* Op de telefoon is er in de balk geen plek voor deze twee. */}
                <div className="pl-smal">
                  {regelKeuze}
                  {klantKeuze}
                </div>
                <label className="ag-schakel">
                  <input type="checkbox" checked={meeschuiven} onChange={(e) => kies({ meeschuiven: e.target.checked })} />
                  <span>
                    Latere stroken meeschuiven
                    <small>Verzet of verleng je een strook, dan schuift alles erna op die rij mee.</small>
                  </span>
                </label>
                <label className="ag-schakel">
                  <input type="checkbox" checked={voorkeur.taken} onChange={(e) => kies({ taken: e.target.checked })} />
                  <span>Taken tonen</span>
                </label>
                <label className="ag-schakel">
                  <input type="checkbox" checked={mijn} onChange={(e) => setMijn(e.target.checked)} />
                  <span>Alleen van mij</span>
                </label>
                <label className="ag-schakel">
                  <input type="checkbox" checked={voorkeur.afgerond} onChange={(e) => kies({ afgerond: e.target.checked })} />
                  <span>Afgeronde projecten{afgerondInPlanning ? ` (${afgerondInPlanning})` : ''}</span>
                </label>
                <hr />
                <button type="button" className="pl-menuknop" onClick={() => void kopieer()}>
                  Kopiëren voor Excel
                </button>
                <button type="button" className="pl-menuknop" onClick={afdrukken}>
                  Afdrukken of pdf
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {ongekoppeld.length > 0 && (
        <div className="pl-melding" role="note">
          <span>
            {ongekoppeld.length === 1 ? '1 rij hangt' : `${ongekoppeld.length} rijen hangen`} nog niet aan een project.
          </span>
          <button type="button" className="db-knop db-knop-klein" onClick={() => setDialoog({ soort: 'koppelen' })}>
            Koppelen
          </button>
        </div>
      )}

      <div className={`pl-hoofd${selectie ? ' met-paneel' : ''}`}>
        <div className="pl-midden">
          <Tijdlijn
            regels={regels}
            nietIngepland={nietIngepland}
            schaal={schaal}
            zoom={zoom}
            naamBreedte={vlak.naam}
            vandaag={vandaag}
            dicht={planning.dicht}
            taken={voorkeur.taken ? taken : GEEN_TAKEN}
            botsingen={botsingen}
            selectie={selectie}
            meeschuiven={meeschuiven}
            perId={perId}
            perPersoon={perPersoon}
            titelVan={titelVan}
            naamVan={naamVan}
            kleurVan={(s) => rijVan.get(s.rijId)?.kleur ?? 'grijs'}
            bordRef={bordRef}
            onKies={(s) => kiesIets(s)}
            onZet={opZet}
            onTeken={opTeken}
            onVerwijder={verwijderStrook}
            onVolgorde={zetVolgorde}
            onTaak={taak.open}
            menuVan={menuVan}
            onSleept={(b) => {
              sleept.current = b;
            }}
          />
          {leeg && (
            <div className="pl-leeg">
              <p className="kl-leeg-titel">{filtert ? 'Niets gevonden' : 'Nog geen projecten om te plannen'}</p>
              <p className="kl-leeg-tekst">{filtert ? 'Geen project of strook past bij deze filters.' : 'Maak met “+ Project” een project. Teken daarna een strook over de weken.'}</p>
              {filtert && (
                <button
                  type="button"
                  className="db-knop"
                  onClick={() => {
                    setKlant('');
                    setMijn(false);
                    setQ('');
                  }}
                >
                  Filters wissen
                </button>
              )}
            </div>
          )}
        </div>

        {gekozenStrook && (
          <StrookPaneel
            key={gekozenStrook.id}
            strook={gekozenStrook}
            regel={regelVan(rijVan.get(gekozenStrook.rijId)) ?? null}
            botsingen={botsingen.get(gekozenStrook.id) ?? []}
            zelfdeRij={planning.stroken.filter((s) => s.rijId === gekozenStrook.rijId)}
            taken={taken}
            dicht={planning.dicht}
            vandaag={vandaag}
            titelFocus={titelFocus}
            naamVan={naamVan}
            onWijzig={(d) => wijzigStrook(gekozenStrook.id, d)}
            onPeriode={(van, tot) => zetPeriode(gekozenStrook.id, van, tot)}
            onDupliceer={() => dupliceer(gekozenStrook)}
            onVerwijder={() => verwijderStrook(gekozenStrook)}
            onOpenStrook={(id) => kiesIets({ soort: 'strook', id })}
            onOpenRegel={() => kiesIets({ soort: 'regel', sleutel: gekozenStrook.rijId })}
            onTaak={taak.open}
            onNieuweTaak={() => nieuweTaak(gekozenStrook)}
            onSluit={() => setSelectie(null)}
          />
        )}
        {gekozenRegel && (
          <RegelPaneel
            key={gekozenRegel.project?.id ?? gekozenRegel.sleutel}
            regel={gekozenRegel}
            dicht={planning.dicht}
            volgende={volgendePlek(gekozenRegel.stroken, vandaag)}
            onKleur={(kleur) => {
              const r = gekozenRegel.rij;
              if (r) void doe([{ tabel: 'rijen', id: r.id, oud: r, nieuw: { ...r, kleur } }]);
            }}
            onNaam={(tekst) => {
              const oud = nu.current.rijen.find((r) => r.id === gekozenRegel.rij?.id);
              if (!oud) return;
              const p = projectVan.get(oud.projectId ?? '');
              // Leeg: weer gewoon de naam uit het CRM. Zonder project is er altijd een naam nodig.
              if (tekst) void doe([{ tabel: 'rijen', id: oud.id, oud, nieuw: { ...oud, naam: tekst, eigenNaam: true } }]);
              else if (p) void doe([{ tabel: 'rijen', id: oud.id, oud, nieuw: { ...oud, naam: p.naam.slice(0, 120), eigenNaam: false } }]);
            }}
            onStrook={() => {
              const van = volgendePlek(gekozenRegel.stroken, vandaag);
              maakStrook(gekozenRegel.sleutel, van, nrDag(dagNr(van) + 13));
            }}
            onTraject={(t, vanaf) => maakTraject(gekozenRegel.sleutel, t, vanaf)}
            onOpenStrook={(id) => kiesIets({ soort: 'strook', id })}
            onVolgorde={(r) => schuifRij(gekozenRegel.sleutel, r)}
            onVerwijder={() => gekozenRegel.rij && verwijderRij(gekozenRegel.rij)}
            onProject={(p) => setData((d) => ({ ...d, projecten: d.projecten.map((x) => (x.id === p.id ? p : x)) }))}
            onKoppelen={() => setDialoog({ soort: 'koppelen' })}
            onSluit={() => setSelectie(null)}
          />
        )}
        {selectie?.soort === 'week' && (
          <WeekPaneel
            key={selectie.maandag}
            maandag={selectie.maandag}
            dicht={planning.dicht}
            stroken={regels.flatMap((r) => r.stroken).filter((s, i, a) => a.findIndex((x) => x.id === s.id) === i)}
            naamVan={naamVan}
            onDicht={(van, tot, reden) => {
              const d: Dicht = { id: crypto.randomUUID(), van, tot, reden: reden.trim() };
              void doe([{ tabel: 'dicht', id: d.id, oud: null, nieuw: d }]);
              toast(`${d.reden || 'Dicht'}: ${weekTekst(van, tot)} staat dicht.`);
            }}
            onWijzig={(d, nieuweWaarde) => {
              const oud = nu.current.dicht.find((x) => x.id === d.id);
              if (oud) void doe([{ tabel: 'dicht', id: d.id, oud, nieuw: nieuweWaarde ? { ...oud, ...nieuweWaarde } : null }]);
            }}
            onOpen={(maandag) => {
              kiesIets({ soort: 'week', maandag });
              naarDag(maandag - 14);
            }}
            onOpenStrook={(id) => kiesIets({ soort: 'strook', id })}
            onSluit={() => setSelectie(null)}
          />
        )}
      </div>

      <p className="pl-drukkop">
        Planning Studio Levant · {druk && weekTekst(nrDag(druk.van), nrDag(druk.tot))} · afgedrukt {korteDatum(vandaag)}
      </p>

      {dialoog?.soort === 'strook' && (
        <NieuweStrook
          start={dialoog.start}
          dicht={planning.dicht}
          opties={[
            ...planning.rijen
              .filter((r) => projectVan.get(r.projectId ?? '')?.status !== 'afgerond')
              .map((r) => ({ sleutel: r.projectId ? `p:${r.projectId}` : r.id, naam: rijNaam(r), sub: projectVan.get(r.projectId ?? '')?.naam ?? '', ingepland: true })),
            ...projecten
              .filter((p) => p.status !== 'afgerond' && !planning.rijen.some((r) => r.projectId === p.id))
              .map((p) => ({ sleutel: `p:${p.id}`, naam: p.klantNaam ?? p.naam, sub: p.naam, ingepland: false }))
          ].sort((a, b) => a.naam.localeCompare(b.naam, 'nl'))}
          onMaak={(k: StrookKeuze) => {
            setDialoog(null);
            if (k.traject) maakTraject(k.sleutel, k.traject, k.van, k.personen);
            else maakStrook(k.sleutel, k.van, k.tot, { titel: k.titel, personen: k.personen }, false);
          }}
          onSluit={() => setDialoog(null)}
        />
      )}
      {dialoog?.soort === 'koppelen' && ongekoppeld.length > 0 && (
        <Koppelen
          rijen={ongekoppeld}
          projecten={projecten}
          bezet={new Set(planning.rijen.map((r) => r.projectId).filter((x): x is string => !!x))}
          klanten={klanten}
          onKoppel={koppel}
          onSluit={() => setDialoog(null)}
        />
      )}
    </div>
  );
}

const GEEN_TAKEN: PlanningData['taken'] = [];
