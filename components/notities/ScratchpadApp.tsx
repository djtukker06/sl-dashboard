'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ToastProvider, useToast } from '@/components/agenda/Toast';
import { useContextMenu, type MenuRegel } from '@/components/shell/ContextMenu';
import { ModuleKop } from '@/components/shell/ModuleKop';
import { TakenProvider, useTaakDialoog } from '@/components/taken/TakenProvider';
import { typtIn } from '@/lib/agenda/client';
import {
  KLEUR_LABEL,
  KLEUREN,
  normaliseer,
  pastBijZoek,
  TITEL_MAX,
  weergaveTitel,
  type BulkActie,
  type Kleur,
  type Notitie,
  type NotitieMap,
  type NotitieSamenvatting,
  type NotitieTag,
  type Organisatie
} from '@/lib/notities/kern';
import {
  BLIK_LABEL,
  blikUit,
  bouwBoom,
  kruimels,
  magNaar,
  MAX_DIEPTE,
  platteBoom,
  scratchpadUrl,
  sorteer,
  VASTE_BLIKKEN,
  volgendeKleur,
  type Blik
} from '@/lib/notities/ordenen';
import { notitieApi, NotitieApiFout, type MapWijziging } from '@/lib/notities/client';
import { Icoon, MapIcoon, Stip } from './Bouwstenen';
import { DocIcoon } from './DocIcoon';
import { NotitieScherm, wachtOpOpslaan } from './NotitieScherm';
import { Overzicht } from './Overzicht';
import { Palet, type PaletSectie } from './Palet';
import { ScratchpadProvider, type Hernoem, type ScratchpadCtx, type Sleep } from './ScratchpadContext';
import { Zijbalk } from './Zijbalk';

// De Scratchpad: links de zijbalk (weergaven, mappen, tags, klanten), rechts het overzicht van wat
// je koos of de geopende notitie. Op een smal scherm één van de twee.
//   Alt+N nieuwe notitie   Ctrl/⌘+K of / zoeken   Esc in een notitie laat de cursor los
// De URL houdt bij waar je bent (?map=, ?tag=, ?klant=, ?toon=, ?n=), dus links en de terugknop
// van de browser werken. Alle notities staan in de browser; filteren en groeperen gaat dus direct.

const NIET_GEVONDEN = 'Deze notitie bestaat niet meer, of is privé van iemand anders.';
/** Na zo lang weg te zijn geweest opnieuw ophalen wat het team intussen deed. */
const VERVERS_NA = 20_000;

export interface ScratchpadStart {
  lijst: NotitieSamenvatting[];
  notitie: Notitie | null;
  /** ?n= wees naar een notitie die er niet (meer) is of die je niet mag zien. */
  nietGevonden: boolean;
  /** ?nieuw=1: direct een nieuwe notitie maken. */
  nieuw: boolean;
  /** Mappen en tags; null = migratie 0052 is nog niet uitgevoerd. */
  organisatie: Organisatie | null;
  blik: Blik;
  /** Klant of project uit de URL (er is misschien nog geen notitie van). */
  context: { klant: { id: string; naam: string } | null; project: { id: string; naam: string; klantId: string | null } | null };
}

export function ScratchpadApp(props: { start: ScratchpadStart; mijnId: string }) {
  return (
    <ToastProvider>
      <TakenProvider sneltoets={false}>
        <Scratchpad {...props} />
      </TakenProvider>
    </ToastProvider>
  );
}

const breed = () => window.matchMedia('(min-width: 961px)').matches;
const meldingVan = (e: unknown, anders: string) => (e instanceof Error && e.message ? e.message : anders);

function Scratchpad({ start, mijnId }: { start: ScratchpadStart; mijnId: string }) {
  const toast = useToast();
  const contextMenu = useContextMenu();
  const taakDialoog = useTaakDialoog();
  const [lijst, setLijst] = useState<NotitieSamenvatting[]>(start.lijst);
  const [org, setOrgStaat] = useState<Organisatie | null>(start.organisatie);
  const [prullenbak, setPrullenbak] = useState<NotitieSamenvatting[] | null>(null);
  const [blik, setBlik] = useState<Blik>(start.blik);
  const [openId, setOpenId] = useState<string | null>(start.notitie?.id ?? null);
  const [open, setOpen] = useState<Notitie | null>(start.notitie);
  const [laden, setLaden] = useState(false);
  const [laadFout, setLaadFout] = useState(start.nietGevonden ? NIET_GEVONDEN : '');
  const [nieuwId, setNieuwId] = useState<string | null>(null);
  const [maken, setMaken] = useState(false);
  /** Smal scherm: zijbalk of hoofdvenster. */
  const [paneel, setPaneel] = useState<'lijst' | 'hoofd'>('hoofd');
  const [palet, setPalet] = useState<'zoek' | { verplaats: string[] } | { verplaatsMap: string } | null>(null);
  const [hernoem, setHernoem] = useState<Hernoem>(null);
  const [sleep, setSleep] = useState<Sleep | null>(null);
  const [zoekTreffers, setZoekTreffers] = useState<{ q: string; notities: NotitieSamenvatting[] } | null>(null);
  const laadVolgnr = useRef(0);
  const lijstRef = useRef(lijst);
  const openRef = useRef(openId);
  useEffect(() => {
    lijstRef.current = lijst;
    openRef.current = openId;
  });
  // Ook als ref: na "nieuwe map en er meteen iets in zetten" is de staat nog niet opnieuw getekend.
  const orgRef = useRef(start.organisatie);
  const setOrg = useCallback((o: Organisatie | null | ((nu: Organisatie | null) => Organisatie | null)) => {
    orgRef.current = typeof o === 'function' ? o(orgRef.current) : o;
    setOrgStaat(orgRef.current);
  }, []);
  const mappen = useMemo(() => org?.mappen ?? [], [org]);
  const tags = useMemo(() => org?.tags ?? [], [org]);
  const ingericht = org !== null;

  // Namen en kleuren van map en tags komen altijd uit de organisatie: hernoem je een tag, dan
  // klopt hij meteen op elke notitie.
  const live = useMemo(() => {
    const m = new Map(mappen.map((x) => [x.id, x]));
    const t = new Map(tags.map((x) => [x.id, x]));
    return (rij: NotitieSamenvatting[]) =>
      rij.map((n) => ({
        ...n,
        map: n.map ? (m.get(n.map.id) ?? null) : null,
        tags: n.tags.map((x) => t.get(x.id)).filter((x): x is NotitieTag => Boolean(x))
      }));
  }, [mappen, tags]);
  const levend = useMemo(() => live(lijst), [live, lijst]);
  const levendPrullenbak = useMemo(() => prullenbak && live(prullenbak), [live, prullenbak]);

  // ---------- navigeren ----------
  const zetUrl = useCallback((b: Blik, id: string | null, vervang = false) => {
    const url = scratchpadUrl(b, id);
    if (url === `${location.pathname}${location.search}`) return;
    window.history[vervang ? 'replaceState' : 'pushState'](null, '', url);
  }, []);

  const laadPrullenbak = useCallback(async () => {
    try {
      setPrullenbak((await notitieApi.prullenbak()).notities);
    } catch (e) {
      setPrullenbak([]);
      toast(meldingVan(e, 'Prullenbak niet geladen.'), { fout: true });
    }
  }, [toast]);

  const toonBlik = useCallback(
    (b: Blik) => {
      laadVolgnr.current++;
      setBlik(b);
      setOpenId(null);
      setOpen(null);
      setLaden(false);
      setLaadFout('');
      setPaneel('hoofd');
      if (b.soort === 'prullenbak') {
        setPrullenbak(null);
        void laadPrullenbak();
      }
    },
    [laadPrullenbak]
  );
  const gaNaar = useCallback(
    (b: Blik) => {
      toonBlik(b);
      zetUrl(b, null);
    },
    [toonBlik, zetUrl]
  );

  const laadNotitie = useCallback(async (id: string, opties: { volledig?: Notitie; nieuw?: boolean } = {}) => {
    const volgnr = ++laadVolgnr.current;
    setOpenId(id);
    setPaneel('hoofd');
    setLaadFout('');
    setNieuwId(opties.nieuw ? id : null);
    if (opties.volledig) {
      setOpen(opties.volledig);
      setLaden(false);
      return;
    }
    setLaden(true);
    try {
      // Eerst een lopend opslaanverzoek van deze notitie afwachten (anders laad je de oude versie).
      await wachtOpOpslaan(id);
      const { notitie } = await notitieApi.ophalen(id);
      if (volgnr !== laadVolgnr.current) return;
      setOpen(notitie);
      const s = samenvattingVan(notitie);
      setLijst((l) => (l.some((n) => n.id === id) ? l.map((n) => (n.id === id ? { ...n, ...s } : n)) : [s, ...l]));
    } catch (e) {
      if (volgnr !== laadVolgnr.current) return;
      setOpen(null);
      if (e instanceof NotitieApiFout && e.status === 404) {
        setLijst((l) => l.filter((n) => n.id !== id));
        setLaadFout(NIET_GEVONDEN);
      } else setLaadFout(meldingVan(e, 'Notitie niet geladen.'));
    } finally {
      if (volgnr === laadVolgnr.current) setLaden(false);
    }
  }, []);

  const openNotitie = useCallback(
    (id: string, opties: { volledig?: Notitie; nieuw?: boolean } = {}) => {
      if (id === openRef.current && !opties.volledig) {
        setPaneel('hoofd');
        return;
      }
      zetUrl(blik, id);
      void laadNotitie(id, opties);
    },
    [blik, laadNotitie, zetUrl]
  );

  // Terug- en vooruitknop van de browser.
  useEffect(() => {
    const terug = () => {
      if (location.pathname !== '/scratchpad') return;
      const p = new URLSearchParams(location.search);
      const id = p.get('n');
      toonBlik(blikUit(p));
      if (id) void laadNotitie(id);
    };
    window.addEventListener('popstate', terug);
    return () => window.removeEventListener('popstate', terug);
  }, [toonBlik, laadNotitie]);

  // Rechtstreeks naar de prullenbak (?toon=prullenbak).
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- haalt op van de server en zet daarna pas
    if (start.blik.soort === 'prullenbak') void laadPrullenbak();
  }, [start.blik.soort, laadPrullenbak]);

  // ---------- nieuwe notitie ----------
  const nieuweNotitie = useCallback<ScratchpadCtx['nieuweNotitie']>(
    async (opties = {}) => {
      if (maken) return;
      setMaken(true);
      const mapId = opties.mapId !== undefined ? opties.mapId : blik.soort === 'map' ? blik.id : undefined;
      const tagId = opties.tagId !== undefined ? opties.tagId : blik.soort === 'tag' ? blik.id : undefined;
      try {
        const { notitie } = await notitieApi.maak({
          // Leeg laten wat we niet weten: de server vult de klant van de map in, en andersom.
          ...(mapId !== undefined ? { mapId } : {}),
          ...(tagId ? { tags: [tagId] } : {}),
          ...(blik.soort === 'klant' ? { klantId: blik.id } : {}),
          ...(blik.soort === 'project' ? { projectId: blik.id } : {}),
          ...(blik.soort === 'prive' ? { prive: true } : {}),
          ...(blik.soort === 'vast' ? { vastgepind: true } : {})
        });
        setLijst((l) => [samenvattingVan(notitie), ...l.filter((n) => n.id !== notitie.id)]);
        openNotitie(notitie.id, { volledig: notitie, nieuw: true });
      } catch (e) {
        toast(meldingVan(e, 'Nieuwe notitie maken mislukt.'), { fout: true });
      } finally {
        setMaken(false);
      }
    },
    [maken, blik, openNotitie, toast]
  );

  // ?nieuw=1 (vanaf het dashboard): één keer een nieuwe notitie.
  const nieuwGedaan = useRef(false);
  useEffect(() => {
    if (!start.nieuw || nieuwGedaan.current) return;
    nieuwGedaan.current = true;
    zetUrl(start.blik, null, true);
    void nieuweNotitie();
  }, [start.nieuw, start.blik, nieuweNotitie, zetUrl]);

  // ---------- het team werkt mee: bij terugkomen opnieuw ophalen ----------
  const geladenOp = useRef(0);
  useEffect(() => {
    geladenOp.current = Date.now();
    const ververs = async () => {
      if (document.visibilityState !== 'visible' || Date.now() - geladenOp.current < VERVERS_NA) return;
      geladenOp.current = Date.now();
      try {
        const [l, o] = await Promise.all([notitieApi.lijst(), notitieApi.organisatie()]);
        // De geopende notitie houdt zijn eigen (misschien nog niet opgeslagen) titel en tekst.
        setLijst((oud) => {
          const nu = oud.find((n) => n.id === openRef.current);
          return nu
            ? l.notities.map((n) => (n.id === nu.id ? { ...nu, map: n.map, tags: n.tags, kleur: n.kleur, vastgepind: n.vastgepind } : n))
            : l.notities;
        });
        setOrg(o.organisatie);
      } catch {
        /* geen verbinding: de volgende keer */
      }
    };
    document.addEventListener('visibilitychange', ververs);
    window.addEventListener('focus', ververs);
    return () => {
      document.removeEventListener('visibilitychange', ververs);
      window.removeEventListener('focus', ververs);
    };
  }, [setOrg]);

  // ---------- acties op notities ----------
  const bijgewerkt = useCallback((n: Partial<NotitieSamenvatting> & { id: string }) => {
    setLijst((l) => l.map((x) => (x.id === n.id ? { ...x, ...n } : x)));
  }, []);

  /** Uitvoeren: eerst direct op het scherm, dan de server; lukt dat niet, dan terug. */
  const voerUit = useCallback(
    async (actie: BulkActie, ids: string[]): Promise<boolean> => {
      const voor = lijstRef.current.filter((n) => ids.includes(n.id));
      const weg = actie.soort === 'verwijderen';
      const terug = actie.soort === 'herstellen';
      if (weg) {
        // Staat hij open, dan eerst het laatste stuk tekst opslaan (dat doet het sluiten zelf).
        if (openRef.current && ids.includes(openRef.current)) {
          const id = openRef.current;
          gaNaar(blik);
          await new Promise((r) => setTimeout(r, 50));
          await wachtOpOpslaan(id);
        }
        setLijst((l) => l.filter((n) => !ids.includes(n.id)));
      } else if (terug) setPrullenbak((p) => p && p.filter((n) => !ids.includes(n.id)));
      else {
        setLijst((l) =>
          l.map((n) => {
            if (!ids.includes(n.id)) return n;
            switch (actie.soort) {
              case 'map':
                return { ...n, map: orgRef.current?.mappen.find((m) => m.id === actie.mapId) ?? null };
              case 'kleur':
                return { ...n, kleur: actie.kleur };
              case 'vastgepind':
                return { ...n, vastgepind: actie.aan };
              case 'tagErbij': {
                const t = orgRef.current?.tags.find((x) => x.id === actie.tagId);
                return t && !n.tags.some((x) => x.id === t.id) ? { ...n, tags: [...n.tags, t] } : n;
              }
              case 'tagEraf':
                return { ...n, tags: n.tags.filter((x) => x.id !== actie.tagId) };
              default:
                return n;
            }
          })
        );
      }
      try {
        const { notities } = await notitieApi.actie(actie, ids);
        if (terug) setLijst((l) => [...notities, ...l.filter((n) => !ids.includes(n.id))]);
        return true;
      } catch (e) {
        if (terug) void laadPrullenbak();
        else {
          setLijst((l) => {
            const oud = new Map(voor.map((n) => [n.id, n]));
            const rest = l.map((n) => {
              const o = oud.get(n.id);
              return o ? { ...n, map: o.map, kleur: o.kleur, tags: o.tags, vastgepind: o.vastgepind } : n;
            });
            return weg ? [...voor, ...rest.filter((n) => !oud.has(n.id))] : rest;
          });
        }
        toast(meldingVan(e, 'Dat lukte niet.'), { fout: true });
        return false;
      }
    },
    [blik, gaNaar, laadPrullenbak, toast]
  );

  const doe = useCallback<ScratchpadCtx['doe']>(
    async (actie, ids) => {
      if (!ids.length) return false;
      const voor = new Map(lijstRef.current.filter((n) => ids.includes(n.id)).map((n) => [n.id, n]));
      if (actie.soort === 'map' && [...voor.values()].every((n) => (n.map?.id ?? null) === actie.mapId)) return true;
      const goed = await voerUit(actie, ids);
      if (!goed) return false;
      const wat = ids.length === 1 ? `“${weergaveTitel(voor.get(ids[0]) ?? { titel: '', fragment: '' })}”` : `${ids.length} notities`;
      if (actie.soort === 'map') {
        const naam = orgRef.current?.mappen.find((m) => m.id === actie.mapId)?.naam;
        toast(naam ? `${wat} verplaatst naar ${naam}.` : `${wat} staat nu zonder map.`.replace('notities staat', 'notities staan'), {
          actie: {
            label: 'Ongedaan maken',
            onClick: () => {
              // Elke notitie terug naar de map waar hij vandaan kwam.
              const perMap = new Map<string | null, string[]>();
              for (const n of voor.values()) perMap.set(n.map?.id ?? null, [...(perMap.get(n.map?.id ?? null) ?? []), n.id]);
              for (const [mapId, groep] of perMap) void voerUit({ soort: 'map', mapId }, groep);
            }
          }
        });
      } else if (actie.soort === 'verwijderen') {
        toast(`${wat} naar de prullenbak.`, { duur: 8000, actie: { label: 'Ongedaan maken', onClick: () => void voerUit({ soort: 'herstellen' }, ids) } });
      } else if (actie.soort === 'herstellen') toast(ids.length === 1 ? 'Notitie teruggezet.' : `${ids.length} notities teruggezet.`);
      return true;
    },
    [toast, voerUit]
  );

  const dupliceer = useCallback(
    async (id: string) => {
      try {
        await wachtOpOpslaan(id);
        const { notitie: n } = await notitieApi.ophalen(id);
        const { notitie } = await notitieApi.maak({
          titel: `${n.titel || 'Naamloos'} (kopie)`.slice(0, TITEL_MAX),
          emoji: n.emoji,
          inhoud: n.inhoud,
          klantId: n.klant?.id ?? null,
          projectId: n.project?.id ?? null,
          prive: n.prive,
          ...(ingericht ? { mapId: n.map?.id ?? null, kleur: n.kleur, tags: n.tags.map((t) => t.id) } : {})
        });
        setLijst((l) => [samenvattingVan(notitie), ...l]);
        openNotitie(notitie.id, { volledig: notitie });
        toast('Kopie gemaakt.');
      } catch (e) {
        toast(meldingVan(e, 'Dupliceren mislukt.'), { fout: true });
      }
    },
    [ingericht, openNotitie, toast]
  );

  const maakTaak = useCallback<ScratchpadCtx['maakTaak']>(
    (n, titel) => {
      taakDialoog.nieuw({
        titel: (titel ?? n.titel).replace(/\s+/g, ' ').trim().slice(0, 200),
        notitie: `Uit notitie “${weergaveTitel({ titel: n.titel, fragment: '' })}”: ${location.origin}/scratchpad?n=${n.id}`,
        klant: n.klant ? { id: n.klant.id, naam: n.klant.naam } : null,
        project: n.project ? { id: n.project.id, naam: n.project.naam, klantId: n.klant?.id ?? null, klantNaam: n.klant?.naam ?? null } : null
      });
    },
    [taakDialoog]
  );

  // ---------- mappen en tags ----------
  const maakMap = useCallback<ScratchpadCtx['maakMap']>(
    async (b = {}) => {
      try {
        const { map } = await notitieApi.maakMap({ naam: 'Nieuwe map', ...b });
        setOrg((o) => o && { ...o, mappen: [...o.mappen, map] });
        // Zonder naam gemaakt: meteen de naam laten typen.
        if (!b.naam) {
          gaNaar({ soort: 'map', id: map.id });
          if (!breed()) setPaneel('lijst');
          setHernoem({ soort: 'map', id: map.id });
        }
        return map;
      } catch (e) {
        toast(meldingVan(e, 'Map maken mislukt.'), { fout: true });
        return null;
      }
    },
    [gaNaar, setOrg, toast]
  );

  const wijzigMap = useCallback<ScratchpadCtx['wijzigMap']>(
    async (id: string, b: MapWijziging) => {
      // De koppeling komt met naam en al van de server; de rest staat er direct.
      const direct = { ...b };
      delete direct.klantId;
      delete direct.projectId;
      const voor = orgRef.current?.mappen.find((m) => m.id === id);
      setOrg((o) => o && { ...o, mappen: o.mappen.map((m) => (m.id === id ? { ...m, ...direct } : m)) });
      try {
        const { map } = await notitieApi.wijzigMap(id, b);
        setOrg((o) => o && { ...o, mappen: o.mappen.map((m) => (m.id === id ? map : m)) });
        return true;
      } catch (e) {
        setOrg((o) => (o && voor ? { ...o, mappen: o.mappen.map((m) => (m.id === id ? voor : m)) } : o));
        toast(meldingVan(e, 'Map wijzigen mislukt.'), { fout: true });
        return false;
      }
    },
    [setOrg, toast]
  );

  const verwijderMap = useCallback(
    async (m: NotitieMap) => {
      const naar = mappen.find((x) => x.id === m.ouderId) ?? null;
      try {
        await notitieApi.verwijderMap(m.id);
      } catch (e) {
        toast(meldingVan(e, 'Map verwijderen mislukt.'), { fout: true });
        return;
      }
      setLijst((l) => l.map((n) => (n.map?.id === m.id ? { ...n, map: naar } : n)));
      setOrg((o) => o && { ...o, mappen: o.mappen.filter((x) => x.id !== m.id).map((x) => (x.ouderId === m.id ? { ...x, ouderId: m.ouderId } : x)) });
      if (blik.soort === 'map' && blik.id === m.id) {
        const nieuw: Blik = naar ? { soort: 'map', id: naar.id } : { soort: 'alles' };
        if (openRef.current) {
          setBlik(nieuw);
          zetUrl(nieuw, openRef.current, true);
        } else gaNaar(nieuw);
      }
      toast(`Map “${m.naam}” verwijderd. De notities staan nu in ${naar ? naar.naam : 'Zonder map'}.`, { duur: 6000 });
    },
    [blik, gaNaar, mappen, setOrg, toast, zetUrl]
  );

  const maakTag = useCallback<ScratchpadCtx['maakTag']>(
    async (naam) => {
      const bestaat = tags.find((t) => normaliseer(t.naam) === normaliseer(naam.trim()));
      if (bestaat) return bestaat;
      try {
        const { tag } = await notitieApi.maakTag({ naam, kleur: volgendeKleur(tags) });
        setOrg((o) => o && { ...o, tags: [...o.tags, tag].sort((a, b) => a.naam.localeCompare(b.naam, 'nl')) });
        return tag;
      } catch (e) {
        // Een teamlid maakte hem net ook: dan die gebruiken.
        if (e instanceof NotitieApiFout && e.code === 'bestaat_al') {
          const { organisatie } = await notitieApi.organisatie().catch(() => ({ organisatie: null }));
          if (organisatie) setOrg(organisatie);
          const t = organisatie?.tags.find((x) => normaliseer(x.naam) === normaliseer(naam.trim()));
          if (t) return t;
        }
        toast(meldingVan(e, 'Tag maken mislukt.'), { fout: true });
        return null;
      }
    },
    [setOrg, tags, toast]
  );

  const wijzigTag = useCallback<ScratchpadCtx['wijzigTag']>(
    async (id, b) => {
      try {
        const { tag } = await notitieApi.wijzigTag(id, b);
        setOrg((o) => o && { ...o, tags: o.tags.map((t) => (t.id === id ? tag : t)).sort((x, y) => x.naam.localeCompare(y.naam, 'nl')) });
        return true;
      } catch (e) {
        toast(meldingVan(e, 'Tag wijzigen mislukt.'), { fout: true });
        return false;
      }
    },
    [setOrg, toast]
  );

  const verwijderTag = useCallback(
    async (t: NotitieTag) => {
      try {
        await notitieApi.verwijderTag(t.id);
      } catch (e) {
        toast(meldingVan(e, 'Tag verwijderen mislukt.'), { fout: true });
        return;
      }
      setOrg((o) => o && { ...o, tags: o.tags.filter((x) => x.id !== t.id) });
      if (blik.soort === 'tag' && blik.id === t.id && !openRef.current) gaNaar({ soort: 'alles' });
      toast(`Tag “${t.naam}” verwijderd. De notities zelf zijn er nog.`);
    },
    [blik, gaNaar, setOrg, toast]
  );

  // ---------- menu's ----------
  const kleurMenu = (nu: Kleur | null, kies: (k: Kleur | null) => void, metGeen = true): MenuRegel[] => [
    metGeen && { label: 'Geen kleur', vink: nu === null, onKies: () => kies(null) },
    ...KLEUREN.map((k) => ({ label: KLEUR_LABEL[k], icoon: <Stip kleur={k} />, vink: nu === k || undefined, onKies: () => kies(k) }))
  ];

  const notitieMenu: ScratchpadCtx['notitieMenu'] = (e, n) =>
    contextMenu(e, [
      { label: 'Openen', icoon: <DocIcoon />, onKies: () => openNotitie(n.id) },
      { label: 'Dupliceren', icoon: <Icoon naam="kopie" />, onKies: () => void dupliceer(n.id) },
      { label: 'Link kopiëren', icoon: <Icoon naam="link" />, onKies: () => void kopieerLink(n.id) },
      { label: 'Taak maken', icoon: <Icoon naam="taak" />, onKies: () => maakTaak(n) },
      'lijn',
      ingericht && { label: 'Verplaatsen naar…', icoon: <Icoon naam="verplaats" />, onKies: () => setPalet({ verplaats: [n.id] }) },
      ingericht && { label: 'Kleur', icoon: <Icoon naam="kleur" />, sub: kleurMenu(n.kleur, (kleur) => void doe({ soort: 'kleur', kleur }, [n.id])) },
      ingericht &&
        tags.length > 0 && {
          label: 'Tags',
          icoon: <Icoon naam="tag" />,
          sub: tags.map((t) => {
            const aan = n.tags.some((x) => x.id === t.id);
            return { label: t.naam, icoon: <Stip kleur={t.kleur} />, vink: aan || undefined, onKies: () => void doe({ soort: aan ? 'tagEraf' : 'tagErbij', tagId: t.id }, [n.id]) };
          })
        },
      { label: n.vastgepind ? 'Losmaken' : 'Vastpinnen', icoon: <Icoon naam="pin" />, onKies: () => void doe({ soort: 'vastgepind', aan: !n.vastgepind }, [n.id]) },
      'lijn',
      { label: 'Naar prullenbak', icoon: <Icoon naam="prullenbak" />, gevaar: true, onKies: () => void doe({ soort: 'verwijderen' }, [n.id]) }
    ]);

  const mapMenu: ScratchpadCtx['mapMenu'] = (e, m) =>
    contextMenu(e, [
      { label: 'Nieuwe notitie', icoon: <Icoon naam="plus" />, onKies: () => void nieuweNotitie({ mapId: m.id }) },
      { label: 'Nieuwe submap', icoon: <Icoon naam="map" />, uit: kruimels(mappen, m.id).length >= MAX_DIEPTE, onKies: () => void maakMap({ ouderId: m.id }) },
      'lijn',
      {
        label: 'Naam wijzigen',
        icoon: <Icoon naam="potlood" />,
        onKies: () => {
          if (!breed()) setPaneel('lijst');
          setHernoem({ soort: 'map', id: m.id });
        }
      },
      { label: 'Kleur', icoon: <Icoon naam="kleur" />, sub: kleurMenu(m.kleur, (kleur) => void wijzigMap(m.id, { kleur })) },
      { label: 'Verplaatsen naar…', icoon: <Icoon naam="verplaats" />, onKies: () => setPalet({ verplaatsMap: m.id }) },
      'lijn',
      {
        label: 'Map verwijderen',
        icoon: <Icoon naam="prullenbak" />,
        gevaar: true,
        sub: [
          { kop: `Notities blijven, in ${mappen.find((x) => x.id === m.ouderId)?.naam ?? 'Zonder map'}` },
          { label: 'Ja, alleen de map verwijderen', gevaar: true, onKies: () => void verwijderMap(m) }
        ]
      }
    ]);

  const tagMenu: ScratchpadCtx['tagMenu'] = (e, t) =>
    contextMenu(e, [
      {
        label: 'Naam wijzigen',
        icoon: <Icoon naam="potlood" />,
        onKies: () => {
          if (!breed()) setPaneel('lijst');
          setHernoem({ soort: 'tag', id: t.id });
        }
      },
      { label: 'Kleur', icoon: <Icoon naam="kleur" />, sub: kleurMenu(t.kleur, (kleur) => kleur && void wijzigTag(t.id, { kleur }), false) },
      'lijn',
      {
        label: 'Tag verwijderen',
        icoon: <Icoon naam="prullenbak" />,
        gevaar: true,
        sub: [{ kop: 'De notities zelf blijven' }, { label: 'Ja, tag verwijderen', gevaar: true, onKies: () => void verwijderTag(t) }]
      }
    ]);

  async function kopieerLink(id: string) {
    try {
      await navigator.clipboard.writeText(`${location.origin}/scratchpad?n=${id}`);
      toast('Link gekopieerd.');
    } catch {
      toast('Kopiëren lukte niet.', { fout: true });
    }
  }

  // ---------- sneltoetsen ----------
  useEffect(() => {
    function toets(e: KeyboardEvent) {
      if (e.altKey && !e.metaKey && !e.ctrlKey && e.code === 'KeyN') {
        e.preventDefault();
        void nieuweNotitie();
      } else if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPalet('zoek');
      } else if (e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey && !typtIn(e.target) && !document.querySelector('[role="dialog"]')) {
        e.preventDefault();
        setPalet('zoek');
      }
    }
    document.addEventListener('keydown', toets);
    return () => document.removeEventListener('keydown', toets);
  }, [nieuweNotitie]);

  // ---------- zoekvenster ----------
  // Titel, map, tags en begin van de tekst direct in de browser; de volledige tekst via de server.
  const zoekTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [zoekBezig, setZoekBezig] = useState(false);
  const opZoek = useCallback((q: string) => {
    if (zoekTimer.current) clearTimeout(zoekTimer.current);
    setZoekBezig(Boolean(q));
    if (!q) return;
    zoekTimer.current = setTimeout(async () => {
      try {
        setZoekTreffers({ q, notities: (await notitieApi.lijst({ q, limiet: 50 })).notities });
      } catch {
        /* server niet bereikbaar: de treffers uit de browser blijven staan */
      }
      setZoekBezig(false);
    }, 200);
  }, []);

  const notitieOptie = useCallback(
    (n: NotitieSamenvatting) => ({
      id: n.id,
      label: weergaveTitel(n),
      sub: [kruimels(mappen, n.map?.id).map((m) => m.naam).join(' / '), n.project?.naam ?? n.klant?.naam, n.fragment].filter(Boolean).join(' · '),
      icoon: n.emoji ?? <DocIcoon />,
      doe: () => openNotitie(n.id)
    }),
    [mappen, openNotitie]
  );
  const zoekSecties = useCallback(
    (q: string): PaletSectie[] => {
      const recent = sorteer(levend.map((n) => ({ ...n, vastgepind: false })), 'bewerkt');
      if (!q) return [{ kop: 'Laatst bewerkt', opties: recent.slice(0, 8).map(notitieOptie) }];
      const t = normaliseer(q);
      const raak = (naam: string) => normaliseer(naam).includes(t);
      const lokaal = recent.filter((n) => pastBijZoek(n, q));
      const vanServer = zoekTreffers?.q === q ? live(zoekTreffers.notities).filter((n) => !lokaal.some((x) => x.id === n.id)) : [];
      // Een treffer in de titel is bijna altijd wat je zoekt.
      const inTitel = [...lokaal, ...vanServer].sort((a, b) => Number(raak(b.titel)) - Number(raak(a.titel)));
      return [
        { kop: 'Notities', opties: inTitel.slice(0, 20).map(notitieOptie) },
        {
          kop: 'Mappen',
          opties: mappen
            .filter((m) => raak(m.naam))
            .slice(0, 6)
            .map((m) => ({
              id: m.id,
              label: m.naam,
              sub: kruimels(mappen, m.id).slice(0, -1).map((x) => x.naam).join(' / '),
              icoon: <MapIcoon map={m} />,
              doe: () => gaNaar({ soort: 'map', id: m.id })
            }))
        },
        {
          kop: 'Tags en weergaven',
          opties: [
            ...tags.filter((x) => raak(x.naam)).map((x) => ({ id: x.id, label: x.naam, icoon: <Stip kleur={x.kleur} />, doe: () => gaNaar({ soort: 'tag', id: x.id }) })),
            ...VASTE_BLIKKEN.filter((b) => raak(BLIK_LABEL[b])).map((b) => ({ id: b, label: BLIK_LABEL[b], icoon: <Icoon naam="alles" />, doe: () => gaNaar({ soort: b }) }))
          ].slice(0, 6)
        }
      ];
    },
    [levend, live, zoekTreffers, mappen, tags, notitieOptie, gaNaar]
  );

  // ---------- verplaatsen naar… ----------
  const verplaatsSecties = useCallback(
    (q: string): PaletSectie[] => {
      if (!palet || palet === 'zoek') return [];
      const mapId = 'verplaatsMap' in palet ? palet.verplaatsMap : null;
      const ids = 'verplaats' in palet ? palet.verplaats : [];
      const nu = mapId ? (mappen.find((m) => m.id === mapId)?.ouderId ?? null) : ids.length === 1 ? (lijst.find((n) => n.id === ids[0])?.map?.id ?? null) : undefined;
      const naar = (doel: string | null) => {
        if (mapId) void wijzigMap(mapId, { ouderId: doel, positie: Math.max(0, ...mappen.filter((m) => m.ouderId === doel).map((m) => m.positie)) + 1 });
        else void doe({ soort: 'map', mapId: doel }, ids);
      };
      const t = normaliseer(q);
      const treffers = platteBoom(bouwBoom(mappen)).filter((k) => normaliseer(k.map.naam).includes(t) && (!mapId || magNaar(mappen, mapId, k.map.id)));
      const los = mapId ? 'Bovenaan (in geen map)' : BLIK_LABEL.los;
      return [
        {
          opties: [
            ...(!t || normaliseer(los).includes(t) ? [{ id: 'los', label: los, icoon: <Icoon naam="inbox" />, gekozen: nu === null, doe: () => naar(null) }] : []),
            ...treffers.map((k) => ({
              id: k.map.id,
              label: k.map.naam,
              // Bij zoeken staat de boom niet meer compleet in beeld: dan het pad erbij.
              sub: t ? kruimels(mappen, k.map.id).slice(0, -1).map((m) => m.naam).join(' / ') : undefined,
              diepte: t ? 0 : k.diepte,
              icoon: <MapIcoon map={k.map} />,
              gekozen: nu === k.map.id,
              doe: () => naar(k.map.id)
            }))
          ]
        },
        {
          opties:
            q && !mappen.some((m) => normaliseer(m.naam) === t)
              ? [
                  {
                    id: 'nieuw',
                    label: `Nieuwe map “${q}”`,
                    icoon: <Icoon naam="plus" />,
                    doe: async () => {
                      const m = await maakMap({ naam: q });
                      if (!m) return;
                      if (mapId) void wijzigMap(mapId, { ouderId: m.id });
                      else void doe({ soort: 'map', mapId: m.id }, ids);
                    }
                  }
                ]
              : []
        }
      ];
    },
    [palet, mappen, lijst, wijzigMap, doe, maakMap]
  );

  // Smal scherm (de pagina scrolt zelf): bij wisselen weer bovenaan beginnen.
  const eersteKeer = useRef(true);
  useEffect(() => {
    if (eersteKeer.current) {
      eersteKeer.current = false;
      return;
    }
    if (!breed()) window.scrollTo({ top: 0 });
  }, [paneel, openId, blik]);

  const ctx: ScratchpadCtx = {
    mijnId,
    lijst: levend,
    mappen,
    tags,
    ingericht,
    blik,
    openId,
    gaNaar,
    openNotitie,
    nieuweNotitie,
    doe,
    verplaats: (ids) => setPalet({ verplaats: ids }),
    dupliceer: (id) => void dupliceer(id),
    kopieerLink: (id) => void kopieerLink(id),
    maakTaak,
    maakMap,
    wijzigMap,
    maakTag,
    wijzigTag,
    hernoem,
    setHernoem,
    notitieMenu,
    mapMenu,
    tagMenu,
    sleep,
    setSleep
  };
  const samen = open ? levend.find((n) => n.id === open.id) : undefined;

  return (
    <ScratchpadProvider value={ctx}>
      <ModuleKop label="Brainstormen · ideeën · losse gedachten" titel="Scratchpad">
        {ingericht && (
          <button type="button" className="db-knop" onClick={() => void maakMap(blik.soort === 'map' && kruimels(mappen, blik.id).length < MAX_DIEPTE ? { ouderId: blik.id } : {})}>
            + Map
          </button>
        )}
        <button type="button" className="db-knop db-knop-primair" onClick={() => void nieuweNotitie()} disabled={maken} title="Nieuwe notitie (Alt+N)">
          + Nieuwe notitie
        </button>
      </ModuleKop>
      <div className={`sp${sleep ? ' is-slepen' : ''}`} data-paneel={paneel}>
        <Zijbalk onZoek={() => setPalet('zoek')} />
        <section className="sp-hoofd">
          {laden ? (
            <div className="sp-laden" aria-busy="true">
              <div className="db-skelet db-skelet-groot" />
              <div className="db-skelet" style={{ width: '80%' }} />
              <div className="db-skelet" style={{ width: '64%' }} />
            </div>
          ) : open && open.id === openId ? (
            <NotitieScherm key={open.id} notitie={open} samen={samen ?? open} nieuw={nieuwId === open.id} onBijgewerkt={bijgewerkt} onMappen={() => setPaneel('lijst')} />
          ) : laadFout ? (
            <div className="sp-niets">
              <p className="sp-fout" role="alert">
                {laadFout}
              </p>
              <button type="button" className="db-knop" onClick={() => gaNaar({ soort: 'alles' })}>
                Alle notities
              </button>
            </div>
          ) : (
            <Overzicht
              key={scratchpadUrl(blik)}
              prullenbak={levendPrullenbak}
              naamVan={blik.soort === 'klant' ? (start.context.klant?.naam ?? null) : blik.soort === 'project' ? (start.context.project?.naam ?? null) : null}
              onMappen={() => setPaneel('lijst')}
            />
          )}
        </section>
      </div>

      {palet === 'zoek' && (
        <Palet
          label="Zoeken in de Scratchpad"
          plaatshouder="Zoek in titels, tekst, mappen en tags…"
          secties={zoekSecties}
          onZoek={opZoek}
          bezig={zoekBezig}
          leeg="Niets gevonden."
          onSluit={() => setPalet(null)}
          voet={
            <>
              <kbd className="sp-kbd">↑</kbd> <kbd className="sp-kbd">↓</kbd> kiezen · <kbd className="sp-kbd">Enter</kbd> openen
            </>
          }
        />
      )}
      {palet && palet !== 'zoek' && (
        <Palet
          label="Verplaatsen naar"
          plaatshouder="Verplaatsen naar… (zoek, of typ een nieuwe naam)"
          secties={verplaatsSecties}
          leeg="Geen map gevonden."
          onSluit={() => setPalet(null)}
        />
      )}
    </ScratchpadProvider>
  );
}

function samenvattingVan(n: Notitie): NotitieSamenvatting {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { inhoud, ...rest } = n;
  return rest;
}
