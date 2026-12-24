'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Persoon } from '@/components/team/Persoon';
import { relatief } from '@/lib/dashboard/tijd';
import { MAP_NAAM_MAX, TAG_NAAM_MAX, weergaveTitel, type NotitieMap, type NotitieSamenvatting } from '@/lib/notities/kern';
import {
  BLIK_LABEL,
  GROEP_LABEL,
  GROEPERINGEN,
  groepeer,
  inBlik,
  kruimels,
  metTags,
  sorteer,
  SORTEER_LABEL,
  SORTERINGEN,
  tellingen,
  type Groep,
  type Groepering,
  type Sortering
} from '@/lib/notities/ordenen';
import { Kies } from '@/components/Kies';
import { Icoon, KleurRij, MapIcoon, NaamVeld, Pop, Stip, TagChip, type IcoonNaam } from './Bouwstenen';
import { DocIcoon } from './DocIcoon';
import { EmojiKiezer } from './EmojiKiezer';
import { Koppelen } from './Koppelen';
import { useScratchpad } from './ScratchpadContext';
import { useDoel, useSleepbaar } from './slepen';
import { TagKiezer } from './TagKiezer';

// Het hoofdvenster zonder geopende notitie: de inhoud van een map, tag, klant of vaste weergave,
// als kaarten, lijst of bord. Notities zijn te kiezen (vinkje) om er meer tegelijk te verplaatsen,
// taggen, kleuren of verwijderen.

type Vorm = 'kaarten' | 'lijst' | 'bord';
const VORMEN: { id: Vorm; naam: string; icoon: IcoonNaam }[] = [
  { id: 'kaarten', naam: 'Kaarten', icoon: 'kaarten' },
  { id: 'lijst', naam: 'Lijst', icoon: 'lijst' },
  { id: 'bord', naam: 'Bord', icoon: 'bord' }
];
interface Voorkeur {
  vorm: Vorm;
  groep: Groepering;
  sortering: Sortering;
}
const SLEUTEL = 'sl-scratchpad-weergave';
const STANDAARD: Voorkeur = { vorm: 'kaarten', groep: 'geen', sortering: 'bewerkt' };

function leesVoorkeur(): Voorkeur | null {
  try {
    const v = JSON.parse(localStorage.getItem(SLEUTEL) ?? 'null') as Partial<Voorkeur> | null;
    if (!v) return null;
    return {
      vorm: VORMEN.some((x) => x.id === v.vorm) ? v.vorm! : STANDAARD.vorm,
      groep: GROEPERINGEN.includes(v.groep as Groepering) ? v.groep! : STANDAARD.groep,
      sortering: SORTERINGEN.includes(v.sortering as Sortering) ? v.sortering! : STANDAARD.sortering
    };
  } catch {
    return null;
  }
}

export function Overzicht({
  prullenbak,
  naamVan,
  onMappen
}: {
  /** De verwijderde notities; null = nog aan het laden. */
  prullenbak: NotitieSamenvatting[] | null;
  /** Naam van de klant of het project als er (nog) geen notitie van is. */
  naamVan: string | null;
  /** Smal scherm: de zijbalk tonen. */
  onMappen: () => void;
}) {
  const ctx = useScratchpad();
  const { blik, lijst, mappen, tags, ingericht, mijnId, nieuweNotitie, doe } = ctx;
  const [v, setV] = useState<Voorkeur>(STANDAARD);
  const [filterTags, setFilterTags] = useState<string[]>([]);
  const [koppel, setKoppel] = useState<'alles' | 'klant' | 'project'>('alles');
  const [keuze, setKeuze] = useState<Set<string>>(new Set());

  useEffect(() => {
    const vorige = leesVoorkeur();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- eenmalig, uit localStorage
    if (vorige) setV(vorige);
  }, []);
  const zet = (deel: Partial<Voorkeur>) => {
    const nieuw = { ...v, ...deel };
    setV(nieuw);
    try {
      localStorage.setItem(SLEUTEL, JSON.stringify(nieuw));
    } catch {
      /* geen opslag */
    }
  };

  const inPrullenbak = blik.soort === 'prullenbak';
  const inhoud = useMemo(() => (inPrullenbak ? (prullenbak ?? []) : lijst.filter((n) => inBlik(n, blik, mijnId))), [inPrullenbak, prullenbak, lijst, blik, mijnId]);
  // Alleen tags die hier voorkomen (en niet de tag die je al bekijkt).
  const hierTags = tags.filter((t) => !(blik.soort === 'tag' && blik.id === t.id) && inhoud.some((n) => n.tags.some((x) => x.id === t.id)));
  const actieveTags = filterTags.filter((id) => hierTags.some((t) => t.id === id));
  const zichtbaar = inPrullenbak
    ? inhoud
    : sorteer(
        inhoud.filter((n) => metTags(n, actieveTags) && (koppel === 'alles' || n[koppel] !== null)),
        v.sortering
      );
  const metFilter = actieveTags.length > 0 || koppel !== 'alles';
  const vorm: Vorm = inPrullenbak ? 'lijst' : !ingericht && v.vorm === 'bord' ? 'kaarten' : v.vorm;
  const groep: Groepering = inPrullenbak ? 'geen' : vorm === 'bord' && v.groep === 'geen' ? 'tag' : !ingericht && v.groep !== 'klant' ? 'geen' : v.groep;
  const groepen = groepeer(zichtbaar, groep, { mappen, tags }, vorm === 'bord');
  const gekozen = zichtbaar.filter((n) => keuze.has(n.id)).map((n) => n.id);
  const submappen = blik.soort === 'map' ? mappen.filter((m) => m.ouderId === blik.id) : blik.soort === 'alles' && !metFilter ? mappen.filter((m) => !m.ouderId) : [];
  const aantallen = useMemo(() => tellingen(mappen, lijst), [mappen, lijst]);

  const wissel = (id: string) =>
    setKeuze((k) => {
      const nieuw = new Set(k);
      if (!nieuw.delete(id)) nieuw.add(id);
      return nieuw;
    });
  const rijProps = { keuze, wissel, inPrullenbak, gekozen };

  return (
    <div className="sp-overzicht">
      <Kop naamVan={naamVan} aantal={inhoud.length} onMappen={onMappen} />

      {submappen.length > 0 && (
        <ul className="sp-mapkaarten">
          {submappen
            .sort((a, b) => a.positie - b.positie || a.naam.localeCompare(b.naam, 'nl'))
            .map((m) => (
              <MapKaart key={m.id} map={m} aantal={aantallen.get(m.id) ?? 0} />
            ))}
        </ul>
      )}

      {!inPrullenbak && inhoud.length > 0 && (
        <div className="sp-werkbalk">
          <div className="ag-segment sp-vormen" role="group" aria-label="Weergave">
            {VORMEN.filter((x) => ingericht || x.id !== 'bord').map((x) => (
              <button key={x.id} type="button" className={vorm === x.id ? 'is-aan' : ''} aria-pressed={vorm === x.id} onClick={() => zet({ vorm: x.id })}>
                <Icoon naam={x.icoon} maat={14} /> <span>{x.naam}</span>
              </button>
            ))}
          </div>
          {hierTags.length > 0 && (
            <div className="sp-tagfilter" role="group" aria-label="Filter op tag">
              {hierTags.map((t) => {
                const aan = actieveTags.includes(t.id);
                return (
                  <button
                    key={t.id}
                    type="button"
                    className="sp-tag sp-tag-knop"
                    data-kleur={t.kleur}
                    aria-pressed={aan}
                    onClick={() => setFilterTags(aan ? actieveTags.filter((id) => id !== t.id) : [...actieveTags, t.id])}
                  >
                    {t.naam}
                  </button>
                );
              })}
            </div>
          )}
          <div className="sp-werkbalk-rechts">
            <Kies className="ag-veld sp-kies" value={koppel} aria-label="Filter op koppeling" onChange={(e) => setKoppel(e.target.value as typeof koppel)}>
              <option value="alles">Alle koppelingen</option>
              <option value="klant">Met een klant</option>
              <option value="project">Met een project</option>
            </Kies>
            <Kies className="ag-veld sp-kies" value={groep} aria-label="Groeperen" onChange={(e) => zet({ groep: e.target.value as Groepering })}>
              {GROEPERINGEN.filter((g) => (vorm !== 'bord' || g !== 'geen') && (ingericht || g === 'geen' || g === 'klant')).map((g) => (
                <option key={g} value={g}>
                  {g === 'geen' ? GROEP_LABEL.geen : `Per ${GROEP_LABEL[g].toLowerCase()}`}
                </option>
              ))}
            </Kies>
            <Kies className="ag-veld sp-kies" value={v.sortering} aria-label="Sorteren" onChange={(e) => zet({ sortering: e.target.value as Sortering })}>
              {SORTERINGEN.map((x) => (
                <option key={x} value={x}>
                  {SORTEER_LABEL[x]}
                </option>
              ))}
            </Kies>
          </div>
        </div>
      )}

      {inPrullenbak && prullenbak === null ? (
        <div className="sp-laden" aria-busy="true">
          <div className="db-skelet" style={{ width: '60%' }} />
          <div className="db-skelet" style={{ width: '80%' }} />
        </div>
      ) : zichtbaar.length === 0 && vorm !== 'bord' ? (
        <Leeg metFilter={metFilter && inhoud.length > 0} onWis={() => (setFilterTags([]), setKoppel('alles'))} />
      ) : vorm === 'bord' ? (
        <div className="sp-bord">
          {groepen.map((g) => (
            <BordKolom key={g.id ?? 'rest'} groep={g} op={groep} {...rijProps} />
          ))}
        </div>
      ) : (
        groepen.map((g) => (
          <section key={g.id ?? 'rest'} className="sp-groep">
            {groep !== 'geen' && <GroepKop groep={g} op={groep} />}
            {vorm === 'kaarten' ? (
              <ul className="sp-kaarten">
                {g.notities.map((n) => (
                  <NotitieKaart key={n.id} n={n} toonMap={blik.soort !== 'map' && groep !== 'map'} {...rijProps} />
                ))}
                {groep === 'geen' && !metFilter && (
                  <li>
                    <button type="button" className="sp-kaart sp-kaart-nieuw" onClick={() => nieuweNotitie()}>
                      <Icoon naam="plus" maat={18} /> Nieuwe notitie
                    </button>
                  </li>
                )}
              </ul>
            ) : (
              <ul className="sp-regels">
                {g.notities.map((n) => (
                  <NotitieRegel key={n.id} n={n} toonMap={blik.soort !== 'map' && groep !== 'map'} {...rijProps} />
                ))}
              </ul>
            )}
          </section>
        ))
      )}

      {gekozen.length > 0 && (
        <div className="sp-bulk" role="toolbar" aria-label="Acties voor de gekozen notities">
          <span className="sp-bulk-aantal">{gekozen.length} gekozen</span>
          {inPrullenbak ? (
            <button type="button" className="sp-meta-knop" onClick={async () => (await doe({ soort: 'herstellen' }, gekozen)) && setKeuze(new Set())}>
              <Icoon naam="terug" maat={15} /> Terugzetten
            </button>
          ) : (
            <>
              {ingericht && (
                <>
                  <button type="button" className="sp-meta-knop" onClick={() => ctx.verplaats(gekozen)}>
                    <Icoon naam="verplaats" maat={15} /> Verplaatsen
                  </button>
                  <Pop label="Tags voor de gekozen notities" popKlasse="sp-pop-boven" knop={<><Icoon naam="tag" maat={15} /> Tag</>}>
                    {() => (
                      <TagKiezer
                        gekozen={tags.filter((t) => gekozen.every((id) => lijst.find((n) => n.id === id)?.tags.some((x) => x.id === t.id))).map((t) => t.id)}
                        onWissel={(t, aan) => void doe({ soort: aan ? 'tagErbij' : 'tagEraf', tagId: t.id }, gekozen)}
                      />
                    )}
                  </Pop>
                  <Pop label="Kleur voor de gekozen notities" popKlasse="sp-pop-boven" knop={<><Icoon naam="kleur" maat={15} /> Kleur</>}>
                    {(sluit) => <KleurRij waarde={null} onKies={(kleur) => (sluit(), void doe({ soort: 'kleur', kleur }, gekozen))} />}
                  </Pop>
                </>
              )}
              <button type="button" className="sp-meta-knop" onClick={() => void doe({ soort: 'vastgepind', aan: !gekozen.every((id) => lijst.find((n) => n.id === id)?.vastgepind) }, gekozen)}>
                <Icoon naam="pin" maat={15} /> Vastpinnen
              </button>
              <button type="button" className="sp-meta-knop is-gevaar" onClick={async () => (await doe({ soort: 'verwijderen' }, gekozen)) && setKeuze(new Set())}>
                <Icoon naam="prullenbak" maat={15} /> Verwijderen
              </button>
            </>
          )}
          <button type="button" className="sp-meta-knop" aria-label="Keuze opheffen" onClick={() => setKeuze(new Set())}>
            ×
          </button>
        </div>
      )}
    </div>
  );
}

// ---------- kop ----------
function Kop({ naamVan, aantal, onMappen }: { naamVan: string | null; aantal: number; onMappen: () => void }) {
  const { blik, lijst, mappen, tags, gaNaar, wijzigMap, wijzigTag, maakMap, mapMenu, tagMenu } = useScratchpad();
  const [naamBewerken, setNaamBewerken] = useState(false);
  const map = blik.soort === 'map' ? mappen.find((m) => m.id === blik.id) : undefined;
  const tag = blik.soort === 'tag' ? tags.find((t) => t.id === blik.id) : undefined;
  const gekoppeld =
    blik.soort === 'klant' ? lijst.find((n) => n.klant?.id === blik.id)?.klant : blik.soort === 'project' ? lijst.find((n) => n.project?.id === blik.id)?.project : undefined;
  const titel =
    map?.naam ??
    tag?.naam ??
    ('id' in blik ? (blik.soort === 'klant' || blik.soort === 'project' ? (gekoppeld?.naam ?? naamVan ?? (blik.soort === 'klant' ? 'Klant' : 'Project')) : 'Bestaat niet meer') : BLIK_LABEL[blik.soort]);
  const pad = map ? kruimels(mappen, map.id).slice(0, -1) : [];
  const kanNaam = Boolean(map || tag);

  return (
    <header className="sp-ov-kop" data-kleur={map?.kleur ?? tag?.kleur ?? undefined} onContextMenu={(e) => (map ? mapMenu(e, map) : tag ? tagMenu(e, tag) : undefined)}>
      <nav className={`sp-kruimels${'id' in blik ? '' : ' is-leeg'}`} aria-label="Kruimelpad">
        <button type="button" className="sp-kruimel sp-alleen-smal" onClick={onMappen}>
          ☰ Mappen
        </button>
        {'id' in blik && (
          <button type="button" className="sp-kruimel" onClick={() => gaNaar({ soort: 'alles' })}>
            Alle notities
          </button>
        )}
        {pad.map((m) => (
          <button key={m.id} type="button" className="sp-kruimel" onClick={() => gaNaar({ soort: 'map', id: m.id })}>
            {m.naam}
          </button>
        ))}
      </nav>
      <div className="sp-ov-titelrij">
        {map && <EmojiKiezer waarde={map.emoji} onKies={(emoji) => void wijzigMap(map.id, { emoji })} leeg={<MapIcoon map={map} maat={26} />} />}
        {tag && <Stip kleur={tag.kleur} />}
        {naamBewerken && kanNaam ? (
          <NaamVeld
            waarde={titel}
            max={map ? MAP_NAAM_MAX : TAG_NAAM_MAX}
            label={map ? 'Naam van de map' : 'Naam van de tag'}
            klasse="sp-naamveld-groot"
            onKlaar={(naam) => {
              setNaamBewerken(false);
              if (naam) void (map ? wijzigMap(map.id, { naam }) : wijzigTag(tag!.id, { naam }));
            }}
          />
        ) : (
          <h2 className="sp-ov-titel">
            {kanNaam ? (
              <button type="button" onClick={() => setNaamBewerken(true)} title="Naam wijzigen">
                {titel}
              </button>
            ) : (
              titel
            )}
          </h2>
        )}
        <span className="sp-ov-aantal">{aantal === 1 ? '1 notitie' : `${aantal} notities`}</span>
        <div className="sp-ov-acties">
          {(map || tag) && (
            <Pop label="Kleur" popKlasse="sp-pop-rechts" knop={<Icoon naam="kleur" maat={16} />}>
              {(sluit) => (
                <KleurRij
                  metGeen={Boolean(map)}
                  waarde={map ? map.kleur : tag!.kleur}
                  onKies={(kleur) => {
                    sluit();
                    if (map) void wijzigMap(map.id, { kleur });
                    else if (kleur) void wijzigTag(tag!.id, { kleur });
                  }}
                />
              )}
            </Pop>
          )}
          {map && (
            <button type="button" className="sp-meta-knop" onClick={() => void maakMap({ ouderId: map.id })}>
              <Icoon naam="map" maat={15} /> <span className="sp-meta-tekst">Submap</span>
            </button>
          )}
          {(blik.soort === 'klant' || blik.soort === 'project') && (
            <Link className="sp-meta-knop" href={blik.soort === 'klant' ? `/klanten/${blik.id}` : `/projecten/${blik.id}`}>
              Naar {blik.soort} →
            </Link>
          )}
          {(map || tag) && (
            <button type="button" className="sp-meta-knop" aria-label="Meer acties" title="Meer acties" onClick={(e) => (map ? mapMenu(e, map) : tagMenu(e, tag!))}>
              <Icoon naam="meer" />
            </button>
          )}
        </div>
      </div>
      {map && (
        <div className="sp-ov-onder">
          <Koppelen waarde={{ klant: map.klant, project: map.project }} onWijzig={(k) => void wijzigMap(map.id, { klantId: k.klant?.id ?? null, projectId: k.project?.id ?? null })} />
          {(map.klant || map.project) && <span className="sp-ov-uitleg">Nieuwe notities hier horen vanzelf bij {map.project?.naam ?? map.klant?.naam}, en andersom.</span>}
        </div>
      )}
      {blik.soort === 'prullenbak' && <p className="sp-ov-uitleg">Verwijderde notities blijven hier staan tot je ze terugzet. Er verdwijnt niets vanzelf.</p>}
    </header>
  );
}

function Leeg({ metFilter, onWis }: { metFilter: boolean; onWis: () => void }) {
  const { blik, nieuweNotitie } = useScratchpad();
  if (metFilter) {
    return (
      <p className="sp-geen">
        Geen notities met dit filter.{' '}
        <button type="button" className="ag-link-knop" onClick={onWis}>
          Filter wissen
        </button>
      </p>
    );
  }
  const tekst: Partial<Record<typeof blik.soort, string>> = {
    prullenbak: 'De prullenbak is leeg.',
    vast: 'Nog niets vastgepind. Pin een notitie vast om hem hier en op het dashboard bovenaan te zien.',
    prive: 'Geen privé-notities. Zet een notitie op Privé en alleen jij ziet hem.',
    los: 'Alles staat netjes in een map.',
    map: 'Deze map is nog leeg. Begin een notitie, of sleep er een notitie heen.',
    tag: 'Nog geen notities met deze tag.'
  };
  return (
    <div className="sp-leeg">
      <p className="sp-leeg-tekst">{tekst[blik.soort] ?? 'Schrijf hier ideeën, brainstorms en losse gedachten uit.'}</p>
      {!['prullenbak', 'vast', 'los'].includes(blik.soort) && (
        <button type="button" className="db-knop db-knop-primair" onClick={() => nieuweNotitie()}>
          + Nieuwe notitie
        </button>
      )}
    </div>
  );
}

function MapKaart({ map: m, aantal }: { map: NotitieMap; aantal: number }) {
  const { gaNaar, doe, mapMenu } = useScratchpad();
  const { plek, props } = useDoel(
    (s) => (s.soort === 'notitie' ? 'in' : null),
    (s) => s.soort === 'notitie' && void doe({ soort: 'map', mapId: m.id }, s.ids)
  );
  return (
    <li onContextMenu={(e) => mapMenu(e, m)} {...props}>
      <button type="button" className={`sp-mapkaart${plek ? ' is-doel-in' : ''}`} data-kleur={m.kleur ?? undefined} onClick={() => gaNaar({ soort: 'map', id: m.id })}>
        <MapIcoon map={m} maat={20} />
        <span className="sp-mapkaart-tekst">
          <span className="sp-mapkaart-naam">{m.naam}</span>
          <span className="sp-mapkaart-sub">
            {aantal === 1 ? '1 notitie' : `${aantal} notities`}
            {m.klant ? ` · ${m.klant.naam}` : ''}
          </span>
        </span>
      </button>
    </li>
  );
}

// ---------- notities ----------
interface RijProps {
  keuze: Set<string>;
  wissel: (id: string) => void;
  gekozen: string[];
  inPrullenbak: boolean;
  vanTag?: string;
}

function useNotitie(n: NotitieSamenvatting, { gekozen, inPrullenbak, vanTag }: RijProps) {
  const { openNotitie, notitieMenu } = useScratchpad();
  // Sleep je een gekozen notitie, dan gaan alle gekozen notities mee.
  const sleepbaar = useSleepbaar(() => ({ soort: 'notitie', ids: gekozen.includes(n.id) ? gekozen : [n.id], vanTag }), weergaveTitel(n));
  return {
    open: () => !inPrullenbak && openNotitie(n.id),
    omhulsel: inPrullenbak ? {} : { ...sleepbaar, onContextMenu: (e: React.MouseEvent<HTMLElement>) => notitieMenu(e, n) },
    menu: (e: React.MouseEvent<HTMLElement>) => notitieMenu(e, n)
  };
}

function Vinkje({ n, keuze, wissel }: { n: NotitieSamenvatting } & Pick<RijProps, 'keuze' | 'wissel'>) {
  const aan = keuze.has(n.id);
  return (
    <button type="button" className={`sp-vink sp-vink-knop${aan ? ' is-aan' : ''}`} role="checkbox" aria-checked={aan} aria-label={`${weergaveTitel(n)} kiezen`} onClick={() => wissel(n.id)}>
      {aan && <Icoon naam="vink" maat={13} dik={2.4} />}
    </button>
  );
}

function Meta({ n, toonMap }: { n: NotitieSamenvatting; toonMap: boolean }) {
  return (
    <span className="sp-item-meta">
      {n.vastgepind && (
        <span title="Vastgepind">
          <Icoon naam="pin" maat={11} dik={2} />
          <span className="sr-only">Vastgepind</span>
        </span>
      )}
      {n.prive && (
        <span title="Privé">
          <Icoon naam="slot" maat={11} dik={2} />
          <span className="sr-only">Privé</span>
        </span>
      )}
      {toonMap && n.map && n.map.naam !== (n.project?.naam ?? n.klant?.naam) && <span className="sp-item-koppel">{n.map.naam}</span>}
      {(n.project || n.klant) && <span className="sp-item-koppel">{n.project?.naam ?? n.klant?.naam}</span>}
      <span className="sp-item-tijd" suppressHydrationWarning>
        {relatief(n.bewerktOp)}
      </span>
      <Persoon id={n.bewerktDoor ?? n.gemaaktDoor} compact voorvoegsel="bewerkt door" />
    </span>
  );
}

function NotitieKaart({ n, toonMap, ...p }: { n: NotitieSamenvatting; toonMap: boolean } & RijProps) {
  const { open, omhulsel, menu } = useNotitie(n, p);
  return (
    <li className={`sp-kaart-doos${p.keuze.has(n.id) ? ' is-gekozen' : ''}`} {...omhulsel}>
      <button type="button" className="sp-kaart" data-kleur={n.kleur ?? undefined} onClick={open}>
        <span className="sp-kaart-icoon" aria-hidden="true">
          {n.emoji ?? <DocIcoon />}
        </span>
        <span className={`sp-kaart-titel${n.titel.trim() ? '' : ' is-leeg'}`}>{weergaveTitel(n)}</span>
        <span className="sp-kaart-fragment">{n.fragment || 'Nog leeg'}</span>
        {n.tags.length > 0 && (
          <span className="sp-tags">
            {n.tags.map((t) => (
              <TagChip key={t.id} tag={t} />
            ))}
          </span>
        )}
        <Meta n={n} toonMap={toonMap} />
      </button>
      <Vinkje n={n} {...p} />
      <button type="button" className="sp-mini sp-kaart-meer" aria-label={`Meer acties voor ${weergaveTitel(n)}`} onClick={menu}>
        <Icoon naam="meer" maat={15} />
      </button>
    </li>
  );
}

function NotitieRegel({ n, toonMap, ...p }: { n: NotitieSamenvatting; toonMap: boolean } & RijProps) {
  const { doe } = useScratchpad();
  const { open, omhulsel, menu } = useNotitie(n, p);
  return (
    <li className={`sp-regel${p.keuze.has(n.id) ? ' is-gekozen' : ''}`} data-kleur={n.kleur ?? undefined} {...omhulsel}>
      <Vinkje n={n} {...p} />
      <button type="button" className="sp-regel-hoofd" onClick={open} disabled={p.inPrullenbak}>
        <span className="sp-item-icoon" aria-hidden="true">
          {n.emoji ?? <DocIcoon />}
        </span>
        <span className={`sp-item-titel${n.titel.trim() ? '' : ' is-leeg'}`}>{weergaveTitel(n)}</span>
        <span className="sp-item-fragment">{n.fragment}</span>
        {n.tags.length > 0 && (
          <span className="sp-tags">
            {n.tags.map((t) => (
              <TagChip key={t.id} tag={t} />
            ))}
          </span>
        )}
        <Meta n={n} toonMap={toonMap} />
      </button>
      {p.inPrullenbak ? (
        <button type="button" className="db-knop db-knop-klein" onClick={() => void doe({ soort: 'herstellen' }, [n.id])}>
          Terugzetten
        </button>
      ) : (
        <button type="button" className="sp-mini" aria-label={`Meer acties voor ${weergaveTitel(n)}`} onClick={menu}>
          <Icoon naam="meer" maat={15} />
        </button>
      )}
    </li>
  );
}

// ---------- groepen en bord ----------
function GroepKop({ groep: g, op }: { groep: Groep; op: Groepering }) {
  const { gaNaar } = useScratchpad();
  const naam = op === 'tag' && g.kleur ? <TagChip tag={{ naam: g.naam, kleur: g.kleur }} /> : <span>{g.naam}</span>;
  return (
    <h3 className="sp-groep-kop">
      {op === 'map' && g.id && <MapIcoon map={g} maat={15} />}
      {g.id && op !== 'geen' ? (
        <button type="button" onClick={() => gaNaar({ soort: op, id: g.id! })}>
          {naam}
        </button>
      ) : (
        naam
      )}
      <span className="sp-rij-aantal">{g.notities.length}</span>
    </h3>
  );
}

function BordKolom({ groep: g, op, ...p }: { groep: Groep; op: Groepering } & RijProps) {
  const { doe, nieuweNotitie } = useScratchpad();
  const { plek, props } = useDoel(
    (s) => (s.soort === 'notitie' && op !== 'klant' ? 'in' : null),
    (s) => {
      if (s.soort !== 'notitie') return;
      if (op === 'map') return void doe({ soort: 'map', mapId: g.id }, s.ids);
      // Van kolom naar kolom: de nieuwe tag erbij en die van de oude kolom eraf (andere tags blijven).
      if (s.vanTag === g.id) return;
      void (async () => {
        if (g.id && !(await doe({ soort: 'tagErbij', tagId: g.id }, s.ids))) return;
        if (s.vanTag) await doe({ soort: 'tagEraf', tagId: s.vanTag }, s.ids);
      })();
    }
  );
  return (
    <section className={`sp-kolom${plek ? ' is-doel-in' : ''}`} data-kleur={g.kleur ?? undefined} {...props}>
      <GroepKop groep={g} op={op} />
      <ul>
        {g.notities.map((n) => (
          <NotitieKaart key={n.id} n={n} toonMap={op !== 'map'} {...p} vanTag={op === 'tag' ? (g.id ?? undefined) : undefined} />
        ))}
      </ul>
      {op !== 'klant' && (
        <button type="button" className="sp-zij-hint" onClick={() => nieuweNotitie(op === 'map' ? { mapId: g.id } : { tagId: g.id })}>
          <Icoon naam="plus" maat={14} /> Notitie
        </button>
      )}
    </section>
  );
}
