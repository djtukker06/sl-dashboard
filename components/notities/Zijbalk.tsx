'use client';

import { useEffect, useMemo, useState } from 'react';
import { MAP_NAAM_MAX, TAG_NAAM_MAX, weergaveTitel, type NotitieSamenvatting, type NotitieTag } from '@/lib/notities/kern';
import { MAPPEN_UITLEG } from '@/lib/notities/teksten';
import { BLIK_LABEL, bouwBoom, inBlik, kruimels, magNaar, positieNaast, sorteer, tellingen, zelfdeBlik, type Blik, type MapKnoop, type VasteBlik } from '@/lib/notities/ordenen';
import { Icoon, MapIcoon, NaamVeld, Stip, type IcoonNaam } from './Bouwstenen';
import { DocIcoon } from './DocIcoon';
import { useScratchpad } from './ScratchpadContext';
import { useDoel, useSleepbaar } from './slepen';

// De zijbalk: zoeken, vaste weergaven, de mappenboom (met de notities erin), tags en klanten.
// Slepen: een notitie op een map, tag, "Zonder map" of "Vastgepind"; een map in, boven of onder een
// andere map. Alles kan ook via het menu (rechtsklik of ···), dus ook op de telefoon.

const OPEN_SLEUTEL = 'sl-scratchpad-open';
const LOS = 'los';
/** Zoveel losse notities staan er onder "Zonder map"; de rest zie je in het overzicht. */
const LOS_MAX = 30;

function leesOpen(): Set<string> | null {
  try {
    const r = JSON.parse(localStorage.getItem(OPEN_SLEUTEL) ?? 'null');
    if (Array.isArray(r)) return new Set(r.filter((x) => typeof x === 'string'));
  } catch {
    /* geen opslag */
  }
  return null;
}

const VAST: { blik: VasteBlik; icoon: IcoonNaam }[] = [
  { blik: 'alles', icoon: 'alles' },
  { blik: 'vast', icoon: 'pin' },
  { blik: 'mijn', icoon: 'persoon' },
  { blik: 'prive', icoon: 'slot' }
];

export function Zijbalk({ onZoek }: { onZoek: () => void }) {
  const { lijst, mappen, tags, ingericht, blik, openId, mijnId, maakMap, nieuweNotitie } = useScratchpad();
  const [open, setOpen] = useState<Set<string>>(() => new Set([LOS]));
  // Wat je de vorige keer open had staan (staat alleen in deze browser, dus pas na het laden).
  useEffect(() => {
    const vorige = leesOpen();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- eenmalig, uit localStorage
    if (vorige) setOpen((o) => new Set([...vorige, ...[...o].filter((id) => id !== LOS)]));
  }, []);
  const boom = useMemo(() => bouwBoom(mappen), [mappen]);
  const aantallen = useMemo(() => tellingen(mappen, lijst), [mappen, lijst]);
  const perMap = useMemo(() => {
    const uit = new Map<string, NotitieSamenvatting[]>();
    for (const n of sorteer(lijst, 'titel')) {
      const k = n.map?.id ?? LOS;
      const rij = uit.get(k);
      if (rij) rij.push(n);
      else uit.set(k, [n]);
    }
    return uit;
  }, [lijst]);
  const klanten = useMemo(() => {
    const uit = new Map<string, { id: string; naam: string; n: number }>();
    for (const n of lijst) if (n.klant) uit.set(n.klant.id, { id: n.klant.id, naam: n.klant.naam, n: (uit.get(n.klant.id)?.n ?? 0) + 1 });
    return [...uit.values()].sort((a, b) => a.naam.localeCompare(b.naam, 'nl'));
  }, [lijst]);

  const zetOpen = (id: string, aan: boolean) =>
    setOpen((o) => {
      if (o.has(id) === aan) return o;
      const nieuw = new Set(o);
      if (aan) nieuw.add(id);
      else nieuw.delete(id);
      try {
        localStorage.setItem(OPEN_SLEUTEL, JSON.stringify([...nieuw].slice(-300)));
      } catch {
        /* geen opslag: alleen nu */
      }
      return nieuw;
    });

  // De map van wat je bekijkt klapt vanzelf open (één keer per wissel; daarna mag je hem dichtdoen).
  const doelMap = openId ? (lijst.find((n) => n.id === openId)?.map?.id ?? null) : blik.soort === 'map' ? blik.id : null;
  const [getoond, setGetoond] = useState<string | null>(null);
  if (doelMap !== getoond) {
    setGetoond(doelMap);
    const pad = kruimels(mappen, doelMap).map((m) => m.id);
    if (pad.some((id) => !open.has(id))) setOpen(new Set([...open, ...pad]));
  }

  const losse = perMap.get(LOS) ?? [];
  return (
    <aside className="sp-zij" aria-label="Mappen en notities">
      <div className="sp-zij-kop">
        <button type="button" className="sp-zoekknop" onClick={onZoek}>
          <Icoon naam="zoek" maat={15} />
          <span>Zoeken</span>
          <kbd className="sp-kbd" aria-hidden="true">
            Ctrl K
          </kbd>
        </button>
      </div>
      <nav className="sp-zij-inhoud" aria-label="Scratchpad">
        <ul className="sp-boom">
          {VAST.map(({ blik: b, icoon }) => (
            <VasteRij key={b} blik={b} icoon={icoon} aantal={lijst.filter((n) => inBlik(n, { soort: b }, mijnId)).length} />
          ))}
        </ul>

        {ingericht ? (
          <section>
            <header className="sp-zij-label">
              <h2>Mappen</h2>
              <button type="button" className="sp-mini" onClick={() => void maakMap()} aria-label="Nieuwe map" title="Nieuwe map">
                <Icoon naam="plus" maat={14} />
              </button>
            </header>
            <ul className="sp-boom">
              {boom.map((k) => (
                <MapRij key={k.map.id} knoop={k} open={open} zetOpen={zetOpen} perMap={perMap} aantallen={aantallen} />
              ))}
              <LosRij notities={losse} open={open.has(LOS)} zetOpen={(aan) => zetOpen(LOS, aan)} />
            </ul>
            {boom.length === 0 && (
              <button type="button" className="sp-zij-hint" onClick={() => void maakMap()}>
                <Icoon naam="map" maat={15} /> Maak je eerste map
              </button>
            )}
          </section>
        ) : (
          <section>
            <header className="sp-zij-label">
              <h2>Notities</h2>
            </header>
            <ul className="sp-boom">
              {losse.map((n) => (
                <NotitieRij key={n.id} n={n} diepte={0} />
              ))}
            </ul>
            <p className="sp-zij-uitleg">{MAPPEN_UITLEG}</p>
          </section>
        )}

        {ingericht && tags.length > 0 && (
          <section>
            <header className="sp-zij-label">
              <h2>Tags</h2>
            </header>
            <ul className="sp-boom">
              {tags.map((t) => (
                <TagRij key={t.id} tag={t} aantal={lijst.filter((n) => n.tags.some((x) => x.id === t.id)).length} />
              ))}
            </ul>
          </section>
        )}

        {klanten.length > 0 && (
          <section>
            <header className="sp-zij-label">
              <h2>Klanten</h2>
            </header>
            <ul className="sp-boom">
              {klanten.map((k) => (
                <EenvoudigeRij key={k.id} blik={{ soort: 'klant', id: k.id }} icoon={<Icoon naam="klant" />} naam={k.naam} aantal={k.n} />
              ))}
            </ul>
          </section>
        )}

        <ul className="sp-boom sp-boom-onder">
          <EenvoudigeRij blik={{ soort: 'prullenbak' }} icoon={<Icoon naam="prullenbak" />} naam={BLIK_LABEL.prullenbak} />
        </ul>
      </nav>
      <button type="button" className="sp-zij-nieuw" onClick={() => nieuweNotitie()}>
        <Icoon naam="plus" maat={15} /> Nieuwe notitie <kbd className="sp-kbd">Alt N</kbd>
      </button>
    </aside>
  );
}

function useActief(b: Blik) {
  const { blik, openId } = useScratchpad();
  return !openId && zelfdeBlik(blik, b);
}

function EenvoudigeRij({ blik, icoon, naam, aantal }: { blik: Blik; icoon: React.ReactNode; naam: string; aantal?: number }) {
  const { gaNaar } = useScratchpad();
  const actief = useActief(blik);
  return (
    <li>
      <div className={`sp-rij${actief ? ' is-open' : ''}`}>
        <button type="button" className="sp-rij-hoofd" aria-current={actief ? 'page' : undefined} onClick={() => gaNaar(blik)}>
          <span className="sp-rij-icoon" aria-hidden="true">
            {icoon}
          </span>
          <span className="sp-rij-naam">{naam}</span>
        </button>
        {aantal !== undefined && aantal > 0 && <span className="sp-rij-aantal">{aantal}</span>}
      </div>
    </li>
  );
}

function VasteRij({ blik, icoon, aantal }: { blik: VasteBlik; icoon: IcoonNaam; aantal: number }) {
  const { gaNaar, doe } = useScratchpad();
  const actief = useActief({ soort: blik });
  const { plek, props } = useDoel(
    (s) => (blik === 'vast' && s.soort === 'notitie' ? 'in' : null),
    (s) => s.soort === 'notitie' && void doe({ soort: 'vastgepind', aan: true }, s.ids)
  );
  return (
    <li>
      <div className={`sp-rij${actief ? ' is-open' : ''}${plek ? ' is-doel' : ''}`} {...props}>
        <button type="button" className="sp-rij-hoofd" aria-current={actief ? 'page' : undefined} onClick={() => gaNaar({ soort: blik })}>
          <span className="sp-rij-icoon" aria-hidden="true">
            <Icoon naam={icoon} />
          </span>
          <span className="sp-rij-naam">{BLIK_LABEL[blik]}</span>
        </button>
        {aantal > 0 && <span className="sp-rij-aantal">{aantal}</span>}
      </div>
    </li>
  );
}

function Uitklap({ open, onWissel, naam }: { open: boolean; onWissel: () => void; naam: string }) {
  return (
    <button type="button" className={`sp-uitklap${open ? ' is-open' : ''}`} aria-label={`${naam} ${open ? 'inklappen' : 'uitklappen'}`} aria-expanded={open} onClick={onWissel}>
      <Icoon naam="pijl" maat={12} dik={2.2} />
    </button>
  );
}

function MapRij({
  knoop,
  open,
  zetOpen,
  perMap,
  aantallen
}: {
  knoop: MapKnoop;
  open: Set<string>;
  zetOpen: (id: string, aan: boolean) => void;
  perMap: Map<string, NotitieSamenvatting[]>;
  aantallen: Map<string, number>;
}) {
  const { map: m, kinderen, diepte } = knoop;
  const { gaNaar, mappen, doe, wijzigMap, mapMenu, nieuweNotitie, hernoem, setHernoem } = useScratchpad();
  const actief = useActief({ soort: 'map', id: m.id });
  const isOpen = open.has(m.id);
  const notities = perMap.get(m.id) ?? [];
  const aantal = aantallen.get(m.id) ?? 0;
  const sleepbaar = useSleepbaar(() => ({ soort: 'map', id: m.id }), m.naam);
  const { plek, props } = useDoel(
    (s, deel) => {
      if (s.soort === 'notitie') return 'in';
      if (s.id === m.id) return null;
      if (deel < 0.28) return magNaar(mappen, s.id, m.ouderId) ? 'voor' : null;
      if (deel > 0.72 && !isOpen) return magNaar(mappen, s.id, m.ouderId) ? 'na' : null;
      return magNaar(mappen, s.id, m.id) ? 'in' : null;
    },
    (s, p) => {
      if (s.soort === 'notitie') void doe({ soort: 'map', mapId: m.id }, s.ids);
      else if (p === 'in') {
        const laatste = Math.max(0, ...mappen.filter((x) => x.ouderId === m.id && x.id !== s.id).map((x) => x.positie));
        void wijzigMap(s.id, { ouderId: m.id, positie: laatste + 1 });
        zetOpen(m.id, true);
      } else void wijzigMap(s.id, { ouderId: m.ouderId, positie: positieNaast(mappen, s.id, m, p) });
    }
  );
  const bewerkt = hernoem?.soort === 'map' && hernoem.id === m.id;

  return (
    <li>
      <div
        className={`sp-rij${actief ? ' is-open' : ''}${plek ? ` is-doel is-doel-${plek}` : ''}`}
        style={{ '--d': diepte } as React.CSSProperties}
        onContextMenu={(e) => mapMenu(e, m)}
        {...props}
        {...(bewerkt ? {} : sleepbaar)}
      >
        <Uitklap open={isOpen} naam={m.naam} onWissel={() => zetOpen(m.id, !isOpen)} />
        {bewerkt ? (
          <>
            <span className="sp-rij-icoon" aria-hidden="true">
              <MapIcoon map={m} />
            </span>
            <NaamVeld
              waarde={m.naam}
              max={MAP_NAAM_MAX}
              label="Naam van de map"
              onKlaar={(naam) => {
                setHernoem(null);
                if (naam) void wijzigMap(m.id, { naam });
              }}
            />
          </>
        ) : (
          <>
            <button
              type="button"
              className="sp-rij-hoofd"
              aria-current={actief ? 'page' : undefined}
              onClick={() => {
                zetOpen(m.id, true);
                gaNaar({ soort: 'map', id: m.id });
              }}
              onDoubleClick={() => setHernoem({ soort: 'map', id: m.id })}
            >
              <span className="sp-rij-icoon" aria-hidden="true">
                <MapIcoon map={m} />
              </span>
              <span className="sp-rij-naam">{m.naam}</span>
            </button>
            {aantal > 0 && <span className="sp-rij-aantal">{aantal}</span>}
            <span className="sp-rij-acties">
              <button type="button" className="sp-mini" aria-label={`Meer acties voor ${m.naam}`} title="Meer acties" onClick={(e) => mapMenu(e, m)}>
                <Icoon naam="meer" maat={15} />
              </button>
              <button
                type="button"
                className="sp-mini"
                aria-label={`Nieuwe notitie in ${m.naam}`}
                title="Nieuwe notitie in deze map"
                onClick={() => {
                  zetOpen(m.id, true);
                  nieuweNotitie({ mapId: m.id });
                }}
              >
                <Icoon naam="plus" maat={14} />
              </button>
            </span>
          </>
        )}
      </div>
      {isOpen && (
        <ul>
          {kinderen.map((k) => (
            <MapRij key={k.map.id} knoop={k} open={open} zetOpen={zetOpen} perMap={perMap} aantallen={aantallen} />
          ))}
          {notities.map((n) => (
            <NotitieRij key={n.id} n={n} diepte={diepte + 1} />
          ))}
          {!kinderen.length && !notities.length && (
            <li className="sp-rij-leeg" style={{ '--d': diepte + 1 } as React.CSSProperties}>
              Leeg
            </li>
          )}
        </ul>
      )}
    </li>
  );
}

function LosRij({ notities, open, zetOpen }: { notities: NotitieSamenvatting[]; open: boolean; zetOpen: (aan: boolean) => void }) {
  const { gaNaar, doe, wijzigMap, mappen } = useScratchpad();
  const actief = useActief({ soort: 'los' });
  // Een map hierheen slepen haalt hem uit zijn bovenliggende map.
  const { plek, props } = useDoel(
    (s) => (s.soort === 'notitie' || mappen.find((m) => m.id === s.id)?.ouderId ? 'in' : null),
    (s) => {
      if (s.soort === 'notitie') void doe({ soort: 'map', mapId: null }, s.ids);
      else void wijzigMap(s.id, { ouderId: null, positie: Math.max(0, ...mappen.filter((m) => !m.ouderId).map((m) => m.positie)) + 1 });
    }
  );
  if (!notities.length && !mappen.length) return null;
  return (
    <li>
      <div className={`sp-rij${actief ? ' is-open' : ''}${plek ? ' is-doel is-doel-in' : ''}`} {...props}>
        <Uitklap open={open} naam={BLIK_LABEL.los} onWissel={() => zetOpen(!open)} />
        <button type="button" className="sp-rij-hoofd" aria-current={actief ? 'page' : undefined} onClick={() => gaNaar({ soort: 'los' })}>
          <span className="sp-rij-icoon" aria-hidden="true">
            <Icoon naam="inbox" />
          </span>
          <span className="sp-rij-naam">{BLIK_LABEL.los}</span>
        </button>
        {notities.length > 0 && <span className="sp-rij-aantal">{notities.length}</span>}
      </div>
      {open && notities.length > 0 && (
        <ul>
          {notities.slice(0, LOS_MAX).map((n) => (
            <NotitieRij key={n.id} n={n} diepte={1} />
          ))}
          {notities.length > LOS_MAX && (
            <li>
              <button type="button" className="sp-zij-hint" onClick={() => gaNaar({ soort: 'los' })}>
                Alle {notities.length} bekijken
              </button>
            </li>
          )}
        </ul>
      )}
    </li>
  );
}

function NotitieRij({ n, diepte }: { n: NotitieSamenvatting; diepte: number }) {
  const { openNotitie, openId, notitieMenu } = useScratchpad();
  const actief = openId === n.id;
  const sleepbaar = useSleepbaar(() => ({ soort: 'notitie', ids: [n.id] }), weergaveTitel(n));
  return (
    <li>
      <div className={`sp-rij sp-rij-notitie${actief ? ' is-open' : ''}`} style={{ '--d': diepte } as React.CSSProperties} onContextMenu={(e) => notitieMenu(e, n)} {...sleepbaar}>
        <button type="button" className="sp-rij-hoofd" aria-current={actief ? 'page' : undefined} onClick={() => openNotitie(n.id)}>
          <span className="sp-rij-icoon" aria-hidden="true" data-kleur={n.kleur ?? undefined}>
            {n.emoji ?? <DocIcoon />}
          </span>
          <span className={`sp-rij-naam${n.titel.trim() ? '' : ' is-leeg'}`}>{weergaveTitel(n)}</span>
        </button>
        {n.prive && (
          <span className="sp-rij-slot" title="Privé">
            <Icoon naam="slot" maat={12} />
          </span>
        )}
        <span className="sp-rij-acties">
          <button type="button" className="sp-mini" aria-label={`Meer acties voor ${weergaveTitel(n)}`} title="Meer acties" onClick={(e) => notitieMenu(e, n)}>
            <Icoon naam="meer" maat={15} />
          </button>
        </span>
      </div>
    </li>
  );
}

function TagRij({ tag: t, aantal }: { tag: NotitieTag; aantal: number }) {
  const { gaNaar, doe, tagMenu, hernoem, setHernoem, wijzigTag } = useScratchpad();
  const actief = useActief({ soort: 'tag', id: t.id });
  const { plek, props } = useDoel(
    (s) => (s.soort === 'notitie' ? 'in' : null),
    (s) => s.soort === 'notitie' && void doe({ soort: 'tagErbij', tagId: t.id }, s.ids)
  );
  const bewerkt = hernoem?.soort === 'tag' && hernoem.id === t.id;
  return (
    <li>
      <div className={`sp-rij${actief ? ' is-open' : ''}${plek ? ' is-doel is-doel-in' : ''}`} onContextMenu={(e) => tagMenu(e, t)} {...props}>
        {bewerkt ? (
          <>
            <span className="sp-rij-icoon" aria-hidden="true">
              <Stip kleur={t.kleur} />
            </span>
            <NaamVeld
              waarde={t.naam}
              max={TAG_NAAM_MAX}
              label="Naam van de tag"
              onKlaar={(naam) => {
                setHernoem(null);
                if (naam) void wijzigTag(t.id, { naam });
              }}
            />
          </>
        ) : (
          <button type="button" className="sp-rij-hoofd" aria-current={actief ? 'page' : undefined} onClick={() => gaNaar({ soort: 'tag', id: t.id })}>
            <span className="sp-rij-icoon" aria-hidden="true">
              <Stip kleur={t.kleur} />
            </span>
            <span className="sp-rij-naam">{t.naam}</span>
          </button>
        )}
        {aantal > 0 && <span className="sp-rij-aantal">{aantal}</span>}
        <span className="sp-rij-acties">
          <button type="button" className="sp-mini" aria-label={`Meer acties voor tag ${t.naam}`} title="Meer acties" onClick={(e) => tagMenu(e, t)}>
            <Icoon naam="meer" maat={15} />
          </button>
        </span>
      </div>
    </li>
  );
}

