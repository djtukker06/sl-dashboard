'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useEditorState, type Editor } from '@tiptap/react';
import { KLEUREN, MATEN, veiligeUrl } from '@/lib/ondertekenen/doc';
import { beeld, drieKolommen, kolom, kolommen, los, onderdeelLiggend, onderdeelStaand, p, voorblad } from '@/lib/ondertekenen/sjablonen/bouw';
import { INVOEGBAAR } from '@/lib/ondertekenen/velden';
import { Kies } from '@/components/Kies';
import { voegBlokToe, voegHierToe } from './uitbreidingen';
import { paginaStand, wisselPagina } from './vellen-plugin';

// De werkbalk boven het papier: stijl, grootte, opmaak, uitlijnen, lijsten en Invoegen. Staat de
// cursor in een tabel, kolommen of een genummerde kop, dan komt er een tweede rij bij.

const PAD: Record<string, string> = {
  terug: 'M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11',
  opnieuw: 'm15 14 5-5-5-5M20 9H9.5a5.5 5.5 0 0 0 0 11H13',
  links: 'M4 6h16M4 12h10M4 18h13',
  midden: 'M4 6h16M7 12h10M5.5 18h13',
  rechts: 'M4 6h16M10 12h10M7 18h13',
  punten: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
  nummers: 'M10 6h10M10 12h10M10 18h10M4 4.5 5.5 4v4M4 14.5c0-1 2.5-1 2.5.3 0 1.2-2.5 1.7-2.5 3.2h2.6',
  inspringen: 'M4 5h16M11 10h9M11 14h9M4 19h16M4 9.5l3 2.5-3 2.5',
  uitspringen: 'M4 5h16M11 10h9M11 14h9M4 19h16M7 9.5 4 12l3 2.5',
  link: 'M9.5 14.5l5-5M11 6.5l1.2-1.2a4 4 0 0 1 5.7 5.7L16.6 12M13 17.5l-1.2 1.2A4 4 0 0 1 6.1 13L7.4 12',
  wis: 'M5 5h11M10.5 5 8 19M15 14l5 5M20 14l-5 5',
  pijl: 'm7 10 5 5 5-5',
  volgende: 'M6 3h12v6H6zM12 12v8M8.5 16.5 12 20l3.5-3.5',
  vorige: 'M6 15h12v6H6zM12 12V4M8.5 7.5 12 4l3.5 3.5'
};
function Icoon({ naam }: { naam: string }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth={naam === 'punten' ? 2 : 1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PAD[naam]} />
    </svg>
  );
}

const STIJLEN = [
  { id: 'tekst', label: 'Tekst' },
  { id: 'h1', label: 'Kop 1' },
  { id: 'h2', label: 'Kop 2' },
  { id: 'h3', label: 'Kop 3' },
  { id: 'klein', label: 'Kleine tekst' },
  { id: 'label', label: 'Label' },
  { id: 'kolomkop', label: 'Kolomkop' },
  { id: 'kolomkop-groen', label: 'Kolomkop groen' }
];

const KLEURNAAM = { grijs: 'Grijs', groen: 'Groen', oranje: 'Oranje', bruin: 'Bruin' } as const;
const SOORTNAAM = { gewoon: 'Zonder vak', groen: 'Groen', kader: 'Met kader', vlak: 'Met achtergrond' } as const;

function Knop({ label, aan, uit, doe, children }: { label: string; aan?: boolean; uit?: boolean; doe: () => void; children: React.ReactNode }) {
  return (
    <button type="button" className={`de-knop${aan ? ' is-aan' : ''}`} aria-label={label} title={label} aria-pressed={aan} disabled={uit} onMouseDown={(e) => e.preventDefault()} onClick={doe}>
      {children}
    </button>
  );
}

/** Een uitklapmenu in de werkbalk; sluit bij een keuze, Escape of een klik ernaast. */
function Menu({ label, knop, klasse, children }: { label: string; knop: React.ReactNode; klasse?: string; children: (sluit: () => void) => React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const vak = useRef<HTMLDivElement>(null);
  const lijst = useRef<HTMLDivElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const buiten = (e: PointerEvent) => !vak.current?.contains(e.target as Node) && setOpen(false);
    const toets = (e: KeyboardEvent) => {
      const knoppen = [...(lijst.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])];
      const i = knoppen.indexOf(document.activeElement as HTMLButtonElement);
      if (e.key === 'Escape') {
        setOpen(false);
        vak.current?.querySelector('button')?.focus();
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        knoppen[(i + (e.key === 'ArrowDown' ? 1 : knoppen.length - (i < 0 ? 0 : 1))) % knoppen.length]?.focus();
      }
    };
    document.addEventListener('pointerdown', buiten, true);
    document.addEventListener('keydown', toets);
    return () => {
      document.removeEventListener('pointerdown', buiten, true);
      document.removeEventListener('keydown', toets);
    };
  }, [open]);
  return (
    <div className="de-menu" ref={vak}>
      <button type="button" className={`de-knop ${klasse ?? ''}${open ? ' is-aan' : ''}`} aria-label={label} title={label} aria-expanded={open} aria-controls={id} onMouseDown={(e) => e.preventDefault()} onClick={() => setOpen((o) => !o)}>
        {knop}
        <Icoon naam="pijl" />
      </button>
      {open && (
        <div className="de-menu-lijst" id={id} ref={lijst} onMouseDown={(e) => e.preventDefault()}>
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

export function Werkbalk({ editor, meld }: { editor: Editor; meld: (t: string) => void }) {
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const alinea = (e.getAttributes('paragraph').stijl as string | null) ?? 'tekst';
      const inKolom = e.isActive('kolom');
      return {
        stijl: e.isActive('heading') ? `h${e.getAttributes('heading').level}` : e.isActive('paragraph') ? alinea : '',
        maat: (e.getAttributes('grootte').maat as number | undefined) ?? 10,
        kleur: (e.getAttributes('kleur').kleur as keyof typeof KLEUREN | undefined) ?? null,
        vet: e.isActive('bold'),
        cursief: e.isActive('italic'),
        onder: e.isActive('underline'),
        door: e.isActive('strike'),
        link: e.isActive('link'),
        midden: e.isActive({ textAlign: 'center' }),
        rechts: e.isActive({ textAlign: 'right' }),
        punten: e.isActive('bulletList'),
        markering: e.isActive('orderedList', { stijl: 'markering' }),
        nummers: e.isActive('orderedList'),
        lijst: e.isActive('listItem'),
        terug: e.can().undo(),
        opnieuw: e.can().redo(),
        kop: e.isActive('heading') && (e.getAttributes('heading').level as number) < 3,
        kopNummer: e.getAttributes('heading').nummer === true,
        tabel: e.isActive('table'),
        kaal: e.getAttributes('table').kaal === true,
        kolommen: e.isActive('kolommen'),
        kolomSoort: inKolom ? (e.getAttributes('kolom').soort as keyof typeof SOORTNAAM) : 'gewoon',
        pagina: paginaStand(e.state),
        voorblad: e.isActive('voorblad'),
        heeftVoorblad: e.state.doc.firstChild?.type.name === 'voorblad'
      };
    }
  });
  const keten = () => editor.chain().focus();

  function zetStijl(id: string) {
    if (/^h[123]$/.test(id)) keten().setHeading({ level: Number(id[1]) as 1 | 2 | 3 }).run();
    else keten().setParagraph().updateAttributes('paragraph', { stijl: id === 'tekst' ? null : id }).run();
  }

  function zetLink() {
    const huidig = (editor.getAttributes('link').href as string | undefined) ?? '';
    const invoer = window.prompt('Link (leeg = link weghalen)', huidig || 'https://');
    if (invoer === null) return;
    const t = invoer.trim();
    if (!t || t === 'https://') return void keten().extendMarkRange('link').unsetLink().run();
    const href = veiligeUrl(/^[\w.-]+\.[a-z]{2,}(\/|$)/i.test(t) ? `https://${t}` : t);
    if (!href) return meld('Een link begint met https://, mailto: of tel:.');
    if (editor.state.selection.empty && !huidig) keten().insertContent({ type: 'text', text: t, marks: [{ type: 'link', attrs: { href } }] }).run();
    else keten().extendMarkRange('link').setLink({ href }).run();
  }

  function zetLijst(stijl: 'markering' | null) {
    const aan = stijl === 'markering' ? s.markering : s.nummers && !s.markering;
    if (aan) return void keten().toggleOrderedList().run();
    if (!s.nummers) keten().toggleOrderedList().run();
    editor.chain().updateAttributes('orderedList', { stijl }).run();
  }

  function weg(type: string) {
    const { $from } = editor.state.selection;
    for (let d = $from.depth; d > 0; d--) {
      if ($from.node(d).type.name !== type) continue;
      keten()
        .deleteRange({ from: $from.before(d), to: $from.after(d) })
        .run();
      return;
    }
  }

  function kolomErbij() {
    const { $from } = editor.state.selection;
    for (let d = $from.depth; d > 0; d--) {
      if ($from.node(d).type.name !== 'kolom') continue;
      if ($from.node(d - 1).childCount >= 4) return meld('Er passen maximaal vier kolommen naast elkaar.');
      keten().insertContentAt($from.after(d), kolom($from.node(d).attrs.soort, p(''))).run();
      return;
    }
  }
  function kolomWeg() {
    const { $from } = editor.state.selection;
    for (let d = $from.depth; d > 0; d--) {
      if ($from.node(d).type.name === 'kolom') return weg($from.node(d - 1).childCount > 1 ? 'kolom' : 'kolommen');
    }
  }

  const blokken: { label: string; hint: string; doe: () => void; uit?: boolean }[] = [
    {
      label: 'Onderdeel met liggende screenshot',
      hint: 'Nieuwe pagina: kop, screenshot en drie kolommen',
      doe: () => voegBlokToe(editor, onderdeelLiggend('[Onderdeel]: [korte omschrijving]', '[Inleidende alinea van twee à drie zinnen.]', 'Liggende screenshot met omcirkelde, genummerde punten.'))
    },
    { label: 'Onderdeel met staande screenshot', hint: 'Nieuwe pagina: screenshot links, uitleg rechts', doe: () => voegBlokToe(editor, onderdeelStaand('[Onderdeel]: [korte omschrijving]', '[Inleidende alinea van twee à drie zinnen.]')) },
    { label: 'Screenshot of afbeelding', hint: 'Met oranje, genummerde cirkels', doe: () => voegHierToe(editor, beeld('')) },
    { label: 'Wat zien we, wat kan beter, wat levert het op', hint: 'De drie kolommen uit het sjabloon', doe: () => voegBlokToe(editor, drieKolommen()) },
    { label: 'Twee kolommen', hint: 'Tekst naast elkaar', doe: () => voegBlokToe(editor, kolommen(kolom('gewoon', p('')), kolom('gewoon', p('')))) },
    { label: 'Tabel', hint: 'Drie kolommen, drie rijen', doe: () => keten().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(), uit: s.tabel || s.voorblad },
    { label: 'Nieuwe pagina', hint: 'Een pagina-einde onder dit blok (Ctrl+Enter)', doe: () => voegBlokToe(editor, los('pagina')) },
    { label: 'Inhoudsopgave', hint: 'Volgt de koppen vanzelf, met paginanummers in de PDF', doe: () => voegBlokToe(editor, los('inhoudsopgave')) },
    { label: 'Scheidingslijn', hint: 'Dunne lijn tussen twee delen', doe: () => voegHierToe(editor, los('horizontalRule')) },
    { label: 'Ondertekening', hint: 'De plek voor de handtekening van de klant', doe: () => voegBlokToe(editor, los('ondertekening')) },
    {
      label: 'Voorblad',
      hint: 'Donkere voorpagina met titel',
      uit: s.heeftVoorblad,
      doe: () => editor.chain().insertContentAt(0, voorblad('DOCUMENT · {website}', '[Titel van het document]', '[Korte ondertitel in één of twee zinnen.]', ['Studio Levant', 'Voor {bedrijfsnaam}', '{maand}'])).run()
    }
  ];

  return (
    <div className="de-balk" role="toolbar" aria-label="Opmaak">
      <div className="de-balk-rij">
        <div className="de-groep">
          <Knop label="Ongedaan maken (Ctrl+Z)" uit={!s.terug} doe={() => keten().undo().run()}>
            <Icoon naam="terug" />
          </Knop>
          <Knop label="Opnieuw (Ctrl+Shift+Z)" uit={!s.opnieuw} doe={() => keten().redo().run()}>
            <Icoon naam="opnieuw" />
          </Knop>
        </div>
        <div className="de-groep">
          <Kies houdFocus className="de-keuze de-keuze-stijl" aria-label="Stijl" value={s.stijl} disabled={!s.stijl} onChange={(e) => zetStijl(e.target.value)}>
            {!s.stijl && <option value="">{s.voorblad ? 'Voorblad' : 'Blok'}</option>}
            {STIJLEN.map((x) => (
              <option key={x.id} value={x.id}>
                {x.label}
              </option>
            ))}
          </Kies>
          <Kies
            houdFocus
            className="de-keuze"
            aria-label="Lettergrootte"
            value={s.maat}
            onChange={(e) => {
              const maat = Number(e.target.value);
              if (maat === 10) keten().extendMarkRange('grootte').unsetMark('grootte').run();
              else keten().setMark('grootte', { maat }).run();
            }}
          >
            {[...MATEN, 10]
              .sort((x, y) => x - y)
              .map((m) => (
                <option key={m} value={m}>
                  {m === 10 ? 'Gewoon' : String(m).replace('.', ',')}
                </option>
              ))}
          </Kies>
        </div>
        <div className="de-groep">
          <Knop label="Vet (Ctrl+B)" aan={s.vet} doe={() => keten().toggleBold().run()}>
            <b>B</b>
          </Knop>
          <Knop label="Cursief (Ctrl+I)" aan={s.cursief} doe={() => keten().toggleItalic().run()}>
            <i>I</i>
          </Knop>
          <Knop label="Onderstrepen (Ctrl+U)" aan={s.onder} doe={() => keten().toggleUnderline().run()}>
            <u>U</u>
          </Knop>
          <Knop label="Doorhalen" aan={s.door} doe={() => keten().toggleStrike().run()}>
            <s>S</s>
          </Knop>
          <Menu label="Tekstkleur" knop={<span className="de-kleur" style={{ borderColor: s.kleur ? KLEUREN[s.kleur] : 'currentColor' }}>A</span>}>
            {(sluit) => (
              <>
                {[null, ...(Object.keys(KLEUREN) as (keyof typeof KLEUREN)[])].map((k) => (
                  <button
                    key={k ?? 'zwart'}
                    type="button"
                    className="de-optie de-optie-kleur"
                    aria-pressed={s.kleur === k}
                    onClick={() => {
                      if (k) keten().setMark('kleur', { kleur: k }).run();
                      else keten().extendMarkRange('kleur').unsetMark('kleur').run();
                      sluit();
                    }}
                  >
                    <span className="de-staal" style={{ background: k ? KLEUREN[k] : '#1f1f1f' }} />
                    {k ? KLEURNAAM[k] : 'Zwart'}
                  </button>
                ))}
              </>
            )}
          </Menu>
          <Knop label="Opmaak wissen" doe={() => keten().unsetAllMarks().run()}>
            <Icoon naam="wis" />
          </Knop>
        </div>
        <div className="de-groep">
          <Knop label="Links uitlijnen" aan={!s.midden && !s.rechts} uit={s.voorblad} doe={() => keten().unsetTextAlign().run()}>
            <Icoon naam="links" />
          </Knop>
          <Knop label="Centreren" aan={s.midden} uit={s.voorblad} doe={() => keten().setTextAlign('center').run()}>
            <Icoon naam="midden" />
          </Knop>
          <Knop label="Rechts uitlijnen" aan={s.rechts} uit={s.voorblad} doe={() => keten().setTextAlign('right').run()}>
            <Icoon naam="rechts" />
          </Knop>
        </div>
        <div className="de-groep">
          <Knop label="Opsomming" aan={s.punten} uit={s.voorblad} doe={() => keten().toggleBulletList().run()}>
            <Icoon naam="punten" />
          </Knop>
          <Knop label="Genummerde lijst" aan={s.nummers && !s.markering} uit={s.voorblad} doe={() => zetLijst(null)}>
            <Icoon naam="nummers" />
          </Knop>
          <Knop label="Oranje markeringen, bij de nummers op een screenshot" aan={s.markering} uit={s.voorblad} doe={() => zetLijst('markering')}>
            <span className="de-merkje">1</span>
          </Knop>
          <Knop label="Inspringen (Tab)" uit={!s.lijst} doe={() => keten().sinkListItem('listItem').run()}>
            <Icoon naam="inspringen" />
          </Knop>
          <Knop label="Terugspringen (Shift+Tab)" uit={!s.lijst} doe={() => keten().liftListItem('listItem').run()}>
            <Icoon naam="uitspringen" />
          </Knop>
          <Knop label="Link" aan={s.link} doe={zetLink}>
            <Icoon naam="link" />
          </Knop>
        </div>
        <div className="de-groep">
          <button
            type="button"
            className="de-knop de-knop-tekst"
            disabled={!s.pagina}
            title={s.pagina === 'terug' ? 'Weer direct onder de tekst ervoor (Backspace vooraan de regel)' : 'Dit blok begint bovenaan de volgende pagina, ook in de PDF. Ctrl+Enter knipt op de plek van de cursor.'}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => wisselPagina(editor)}
          >
            <Icoon naam={s.pagina === 'terug' ? 'vorige' : 'volgende'} />
            {s.pagina === 'terug' ? 'Vorige pagina' : 'Volgende pagina'}
          </button>
          <Menu label="Invoegen" klasse="de-knop-tekst" knop="Invoegen">
            {(sluit) =>
              blokken.map((b) => (
                <button
                  key={b.label}
                  type="button"
                  className="de-optie"
                  disabled={b.uit}
                  onClick={() => {
                    sluit();
                    b.doe();
                  }}
                >
                  {b.label}
                  <small>{b.hint}</small>
                </button>
              ))
            }
          </Menu>
          <Menu label="Veld invoegen" klasse="de-knop-tekst" knop="Veld">
            {(sluit) =>
              INVOEGBAAR.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  className="de-optie"
                  onClick={() => {
                    sluit();
                    keten().insertContent({ type: 'veld', attrs: { id: v.id } }).run();
                  }}
                >
                  {v.label}
                </button>
              ))
            }
          </Menu>
        </div>
      </div>
      {(s.tabel || s.kolommen || s.kop || s.voorblad) && (
        <div className="de-balk-rij de-balk-extra">
          {s.kop && (
            <button type="button" className="de-tekstknop" aria-pressed={s.kopNummer} onClick={() => keten().updateAttributes('heading', { nummer: !s.kopNummer }).run()}>
              {s.kopNummer ? 'Nummer weghalen' : 'Kop nummeren'}
            </button>
          )}
          {s.kolommen && (
            <>
              <label className="de-extra-label">
                Kolom
                <Kies houdFocus className="de-keuze" value={s.kolomSoort} onChange={(e) => keten().updateAttributes('kolom', { soort: e.target.value }).run()}>
                  {Object.entries(SOORTNAAM).map(([k, l]) => (
                    <option key={k} value={k}>
                      {l}
                    </option>
                  ))}
                </Kies>
              </label>
              <button type="button" className="de-tekstknop" onClick={kolomErbij}>
                Kolom erbij
              </button>
              <button type="button" className="de-tekstknop" onClick={kolomWeg}>
                Kolom weg
              </button>
              <button type="button" className="de-tekstknop de-weg" onClick={() => weg('kolommen')}>
                Kolommen verwijderen
              </button>
            </>
          )}
          {s.tabel && (
            <>
              <button type="button" className="de-tekstknop" onClick={() => keten().addRowAfter().run()}>
                Rij erbij
              </button>
              <button type="button" className="de-tekstknop" onClick={() => keten().deleteRow().run()}>
                Rij weg
              </button>
              <button type="button" className="de-tekstknop" onClick={() => keten().addColumnAfter().run()}>
                Tabelkolom erbij
              </button>
              <button type="button" className="de-tekstknop" onClick={() => keten().deleteColumn().run()}>
                Tabelkolom weg
              </button>
              <button type="button" className="de-tekstknop" onClick={() => keten().toggleHeaderRow().run()}>
                Koprij aan/uit
              </button>
              <button type="button" className="de-tekstknop" aria-pressed={s.kaal} onClick={() => keten().updateAttributes('table', { kaal: !s.kaal }).run()}>
                {s.kaal ? 'Alle lijnen' : 'Alleen lijnen tussen rijen'}
              </button>
              <button type="button" className="de-tekstknop de-weg" onClick={() => keten().deleteTable().run()}>
                Tabel verwijderen
              </button>
            </>
          )}
          {s.voorblad && (
            <button type="button" className="de-tekstknop de-weg" onClick={() => weg('voorblad')}>
              Voorblad verwijderen
            </button>
          )}
        </div>
      )}
    </div>
  );
}
