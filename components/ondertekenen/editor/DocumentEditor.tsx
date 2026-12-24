'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { NodeSelection, TextSelection } from '@tiptap/pm/state';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import { ToastProvider, useToast } from '@/components/agenda/Toast';
import { CrmDialoog } from '@/components/crm/CrmDialoog';
import { ModuleKop } from '@/components/shell/ModuleKop';
import { heeftOndertekening } from '@/lib/ondertekenen/doc';
import { leesVelden } from '@/lib/ondertekenen/kern';
import type { Indeling, Knoop, Plek, SjabloonStand, Waarden } from '@/lib/ondertekenen/model';
import { los } from '@/lib/ondertekenen/sjablonen/bouw';
import type { EditorStart } from '@/lib/ondertekenen/start';
import { gebruikteVelden, invulvelden, VELDEN, veldWaarde, vulKoptekst } from '@/lib/ondertekenen/velden';
import { DOCUMENT_CSS } from '@/lib/ondertekenen/weergave';
import { Kies } from '@/components/Kies';
import { tekenApi, TekenApiFout } from '../client';
import { kopPaginas, VELLEN_CSS, volgVellen, type Vel } from '../vellen';
import { VellenLaag } from '../VellenLaag';
import { uploadBeeld } from './beeld-upload';
import { UITBREIDINGEN, voegHierToe, zoekPlekken } from './uitbreidingen';
import { VeldInvoer } from './VeldInvoer';
import { huidigeIndeling, naarCursor, plaatsInEditor } from './vellen-plugin';
import { Omgeving } from './waarden';
import { Werkbalk } from './Werkbalk';

// Het bewerkscherm voor een document én voor een sjabloon: werkbalk boven, het papier in het
// midden en rechts de gegevens. Een document wordt tijdens het typen vanzelf bewaard (als
// concept); een sjabloon pas met Opslaan, want dat geldt voor iedereen.

interface DocumentBron extends EditorStart {
  /** Gemaakt in Bestanden: de tekst wordt net zo bewaard, en de PDF komt in de map in Drive. */
  bestanden?: { plek: Plek; terug: string };
}
interface SjabloonBron {
  soort: 'sjabloon';
  sjabloon: SjabloonStand;
}
type Bron = DocumentBron | SjabloonBron;

export function DocumentEditor(p: { bron: Bron }) {
  return (
    <ToastProvider>
      <Scherm {...p} />
    </ToastProvider>
  );
}

type Stand = 'schoon' | 'vuil' | 'bezig' | 'bewaard' | 'fout';

function Scherm({ bron }: { bron: Bron }) {
  const router = useRouter();
  const toast = useToast();
  const doc = bron.soort === 'document' ? bron : null;
  const inBestanden = doc?.bestanden ?? null;
  const sjab = bron.soort === 'sjabloon' ? bron.sjabloon : null;
  const start = doc ? doc.opzet : sjab!;

  const [titel, setTitel] = useState(start.titel);
  const [koptekst, setKoptekst] = useState(start.koptekst);
  const [naam, setNaam] = useState(sjab?.naam ?? '');
  const [omschrijving, setOmschrijving] = useState(sjab?.omschrijving ?? '');
  const [velden, setVelden] = useState<Waarden>(doc?.velden ?? {});
  const [klantId, setKlantId] = useState(doc?.klantId ?? '');
  const [fouten, setFouten] = useState<Record<string, string>>({});
  const [stand, setStand] = useState<Stand>('schoon');
  const [melding, setMelding] = useState('');
  const [zonderTeken, setZonderTeken] = useState(false);
  const [bezig, setBezig] = useState('');
  const [terugzetten, setTerugzetten] = useState(false);

  const meld = useCallback((t: string) => toast(t, { fout: true }), [toast]);
  const editorRef = useRef<Editor | null>(null);

  // ---------- bewaren ----------
  const idRef = useRef(doc?.id ?? null);
  const versie = useRef(doc ? doc.updatedAt : (sjab?.aangepastOp ?? null));
  const teller = useRef(0);
  const bewaardeTeller = useRef(0);
  const klok = useRef<number | undefined>(undefined);
  const rij = useRef<Promise<unknown>>(Promise.resolve());
  const geblokkeerd = useRef(false);

  const formulier = useRef({ titel, koptekst, naam, omschrijving, velden, klantId });
  useEffect(() => {
    formulier.current = { titel, koptekst, naam, omschrijving, velden, klantId };
  });

  const meetNu = useRef<() => void>(() => {});
  const bewaardeIndeling = useRef(kortschrift(doc?.indeling));
  const pdfKlok = useRef<number | undefined>(undefined);
  const pdfTeller = useRef(-1);
  const pdfRij = useRef<Promise<void>>(Promise.resolve());
  /** Werkt de PDF in Bestanden bij als er sindsdien iets is bewaard. Gooit bij een fout. */
  const werkPdfBij = useCallback((bijSluiten = false): Promise<void> => {
    window.clearTimeout(pdfKlok.current);
    const doe = async () => {
      const nu = bewaardeTeller.current;
      if (!idRef.current || pdfTeller.current === nu) return;
      await tekenApi(`/api/documenten/${idRef.current}/bestand`, 'POST', undefined, bijSluiten);
      pdfTeller.current = nu;
    };
    // Na elkaar: anders komen er twee PDF's, of wint een oudere. Bij het sluiten is er geen
    // tijd om te wachten; dan bewaakt de server het.
    const beurt = bijSluiten ? doe() : pdfRij.current.then(doe, doe);
    pdfRij.current = beurt.catch(() => {});
    return beurt;
  }, []);

  /** Bewaart wat er nu staat. Verzoeken gaan na elkaar, nooit door elkaar heen. */
  const bewaar = useCallback((): Promise<boolean> => {
    window.clearTimeout(klok.current);
    const doe = async (): Promise<boolean> => {
      const editor = editorRef.current;
      if (!editor) return false;
      if (bewaardeTeller.current === teller.current && (idRef.current || sjab)) return true;
      const nu = teller.current;
      const f = formulier.current;
      // De pagina's zoals ze nu op het scherm staan: de PDF neemt ze letterlijk over.
      if (!editor.isDestroyed && huidigeIndeling(editor.view) === undefined) meetNu.current();
      const indeling = editor.isDestroyed ? null : (huidigeIndeling(editor.view) ?? null);
      const opzet = { titel: f.titel, koptekst: f.koptekst, doc: editor.getJSON(), indeling };
      setStand('bezig');
      try {
        if (sjab) {
          const r = await tekenApi<{ updatedAt: string }>(`/api/documenten/sjablonen/${sjab.id}`, 'PATCH', { ...opzet, naam: f.naam, omschrijving: f.omschrijving, updatedAt: versie.current });
          versie.current = r.updatedAt;
        } else {
          // Een half getypt e-mailadres houdt het bewaren van de tekst niet tegen.
          const body = { ...opzet, velden: leesVelden(VELDEN, f.velden, false).waarden, klantId: f.klantId || null };
          const r = idRef.current
            ? await tekenApi<{ id: string; updatedAt: string }>(`/api/documenten/${idRef.current}`, 'PATCH', { ...body, updatedAt: versie.current })
            : await tekenApi<{ id: string; updatedAt: string }>('/api/documenten', 'POST', { ...body, sjabloon: doc!.sjabloon, plek: doc!.bestanden?.plek });
          versie.current = r.updatedAt;
          if (!idRef.current) {
            idRef.current = r.id;
            const { pathname, search } = window.location;
            if (pathname === '/documenten/nieuw') window.history.replaceState(null, '', `/documenten/${r.id}/bewerken`);
            if (pathname === '/bestanden/document/nieuw') window.history.replaceState(null, '', `/bestanden/document/${r.id}${search}`);
          }
        }
        bewaardeTeller.current = nu;
        bewaardeIndeling.current = kortschrift(indeling);
        if (doc?.bestanden) {
          // De PDF in de map: na een rustig moment, want die maken duurt een paar tellen.
          // Lukt het dan niet, dan alsnog bij het sluiten.
          window.clearTimeout(pdfKlok.current);
          pdfKlok.current = window.setTimeout(() => void werkPdfBij().catch(() => {}), 15_000);
        }
        setStand(teller.current === nu ? 'bewaard' : 'vuil');
        setMelding('');
        return true;
      } catch (e) {
        if (e instanceof TekenApiFout && e.code === 'gewijzigd') geblokkeerd.current = true;
        setStand('fout');
        setMelding(e instanceof Error ? e.message : 'Bewaren is niet gelukt.');
        return false;
      }
    };
    const beurt = rij.current.then(doe, doe);
    rij.current = beurt;
    return beurt;
  }, [doc, sjab, werkPdfBij]);

  useEffect(() => {
    if (!inBestanden) return;
    const weg = () => void werkPdfBij(true).catch(() => {});
    window.addEventListener('pagehide', weg);
    return () => window.removeEventListener('pagehide', weg);
  }, [inBestanden, werkPdfBij]);

  const gewijzigd = useCallback(() => {
    teller.current++;
    setStand((s) => (s === 'fout' && geblokkeerd.current ? s : 'vuil'));
    if (sjab || geblokkeerd.current) return;
    window.clearTimeout(klok.current);
    klok.current = window.setTimeout(() => void bewaar(), 1500);
  }, [bewaar, sjab]);

  useEffect(() => {
    const open = () => teller.current !== bewaardeTeller.current;
    const weg = (e: BeforeUnloadEvent) => open() && e.preventDefault();
    const toets = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void bewaar();
      }
    };
    // Een sjabloon bewaart niet vanzelf: eerst vragen voor je via een link weggaat.
    const klik = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.('a[href]');
      if (!sjab || !a || a.closest('.ProseMirror') || a.getAttribute('target') === '_blank' || !open()) return;
      if (!window.confirm('Je wijzigingen in dit sjabloon zijn nog niet opgeslagen. Toch weggaan?')) {
        e.preventDefault();
        e.stopPropagation();
      } else bewaardeTeller.current = teller.current;
    };
    window.addEventListener('beforeunload', weg);
    window.addEventListener('keydown', toets);
    document.addEventListener('click', klik, true);
    return () => {
      window.removeEventListener('beforeunload', weg);
      window.removeEventListener('keydown', toets);
      document.removeEventListener('click', klik, true);
    };
  }, [bewaar, sjab]);

  // ---------- de editor ----------
  const plaatsBeelden = useRef<(f: File[]) => void>(() => {});
  const wijziging = useRef(gewijzigd);
  useEffect(() => {
    wijziging.current = gewijzigd;
  }, [gewijzigd]);
  const editor = useEditor({
    immediatelyRender: false,
    extensions: UITBREIDINGEN,
    content: start.doc,
    editorProps: {
      attributes: { class: 'ok-blad', role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Tekst van het document', spellcheck: 'true', lang: 'nl' },
      handlePaste: (_v, e) => {
        const files = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith('image/'));
        // Word en Excel zetten naast de tekst ook een plaatje op het klembord: dan telt de tekst.
        if (!files.length || e.clipboardData?.getData('text/html').includes('<meta name=Generator')) return false;
        e.preventDefault();
        plaatsBeelden.current(files);
        return true;
      },
      handleDrop: (_v, e, _s, verplaatst) => {
        const files = [...(e.dataTransfer?.files ?? [])].filter((f) => f.type.startsWith('image/'));
        if (verplaatst || !files.length) return false;
        e.preventDefault();
        plaatsBeelden.current(files);
        return true;
      }
    },
    onUpdate: () => wijziging.current()
  });
  useEffect(() => {
    editorRef.current = editor;
    plaatsBeelden.current = async (files) => {
      for (const f of files) {
        try {
          const beeldnaam = await uploadBeeld(f);
          if (!editor || editor.isDestroyed) return;
          const sel = editor.state.selection;
          // Staat er een leeg screenshotvak geselecteerd, dan komt hij daarin.
          if (sel instanceof NodeSelection && sel.node.type.name === 'beeld' && !sel.node.attrs.naam) editor.commands.updateAttributes('beeld', { naam: beeldnaam });
          else voegHierToe(editor, { type: 'beeld', attrs: { naam: beeldnaam } });
        } catch (e) {
          meld(e instanceof Error ? e.message : 'De afbeelding kon niet worden opgeslagen.');
        }
      }
    };
  }, [editor, meld]);

  // ---------- de vellen ----------
  const papier = useRef<HTMLDivElement>(null);
  const meet = useRef<() => void>(() => {});
  const [paginas, setPaginas] = useState<number[]>([]);
  const [vellen, setVellen] = useState<Vel[] | null>(null);
  useEffect(() => {
    if (!editor || !papier.current) return;
    const v = volgVellen(papier.current, editor.view.dom, (b, v) => plaatsInEditor(editor.view, b, v), setVellen, (v) => {
      naarCursor(editor.view);
      const nu = kopPaginas(editor.view.dom, v);
      setPaginas((p) => (p.join() === nu.join() ? p : nu));
    });
    meet.current = v.meet;
    meetNu.current = v.nu;
    editor.on('update', v.meet);
    editor.view.dom.addEventListener('compositionend', v.meet);
    const dom = editor.view.dom;
    return () => {
      v.stop();
      meet.current = () => {};
      meetNu.current = () => {};
      editor.off('update', v.meet);
      dom.removeEventListener('compositionend', v.meet);
    };
  }, [editor]);
  useEffect(() => meet.current(), [velden]);

  // Weg van het scherm terwijl er nog iets open staat: alsnog bewaren.
  useEffect(
    () => () => {
      const open = teller.current !== bewaardeTeller.current && !geblokkeerd.current;
      if (sjab) return;
      const klaar = open ? bewaar() : Promise.resolve(true);
      if (inBestanden) void klaar.then(() => werkPdfBij()).catch(() => {});
    },
    [bewaar, inBestanden, sjab, werkPdfBij]
  );

  // De tekst van ProseMirror is onveranderlijk: een andere tekst is altijd een ander object.
  const luister = useCallback(
    (f: () => void) => {
      editor?.on('update', f);
      return () => void editor?.off('update', f);
    },
    [editor]
  );
  const tekst = useSyncExternalStore(luister, () => editor?.state.doc ?? null, () => null);
  const info = useMemo(() => {
    if (!tekst) return null;
    const knoop = tekst.toJSON() as Knoop;
    const teken = heeftOndertekening(knoop);
    // Naam en e-mailadres van de ontvanger zijn alleen nodig als er iets te ondertekenen is.
    const nodig = inBestanden && !teken ? [...gebruikteVelden(knoop, koptekst)] : invulvelden(knoop, koptekst).map((v) => v.id);
    return { plekken: zoekPlekken(tekst).length, velden: nodig, teken };
  }, [tekst, koptekst, inBestanden]);
  const invoer = VELDEN.filter((v) => (info ? info.velden.includes(v.id) : v.vast));

  function volgendePlek() {
    if (!editor) return;
    const plekken = zoekPlekken(editor.state.doc);
    const { from, to } = editor.state.selection;
    const p = plekken.find((x) => x.van >= to && x.van !== from) ?? plekken[0];
    if (!p) return;
    const isBeeld = editor.state.doc.nodeAt(p.van)?.type.name === 'beeld';
    const sel = isBeeld ? NodeSelection.create(editor.state.doc, p.van) : TextSelection.create(editor.state.doc, p.van, p.tot);
    editor.view.dispatch(editor.state.tr.setSelection(sel));
    editor.view.focus();
    const el = editor.view.domAtPos(p.van + (isBeeld ? 0 : 1)).node;
    (el instanceof Element ? ((el.childNodes[editor.view.domAtPos(p.van).offset] as Element) ?? el) : el.parentElement)?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
  }

  // ---------- gegevens ----------
  function zetVeld(id: string, w: string) {
    setVelden((v) => ({ ...v, [id]: w }));
    setFouten((f) => (f[id] ? Object.fromEntries(Object.entries(f).filter(([k]) => k !== id)) : f));
    gewijzigd();
  }
  function controleerVeld(id: string) {
    const f = leesVelden(VELDEN, velden, false).fouten[id];
    if (f) setFouten((x) => ({ ...x, [id]: f }));
  }
  const kiesVeld = useCallback((id: string) => {
    const el = document.getElementById(`dc-${id === 'maand' ? 'datum' : id}`);
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el?.focus({ preventScroll: true });
  }, []);
  const omgeving = useMemo(() => ({ waarde: (id: string) => veldWaarde(id, velden), kiesVeld, meld, paginas }), [velden, kiesVeld, meld, paginas]);

  /** Bewaart, ook als alleen de pagina's anders vallen dan de vorige keer (een andere browser, of
   *  een document van vóór de vellen). Zo is de PDF altijd wat je hier ziet. */
  function bewaarZoalsHier(): Promise<boolean> {
    if (editor && idRef.current && teller.current === bewaardeTeller.current) {
      meetNu.current();
      const nu = huidigeIndeling(editor.view);
      if (nu && kortschrift(nu) !== bewaardeIndeling.current) teller.current++;
    }
    return bewaar();
  }

  // ---------- knoppen ----------
  async function pdf() {
    // Meteen openen (anders houdt de browser het venster tegen) en pas na het bewaren laden.
    const venster = window.open('', '_blank');
    setBezig('pdf');
    if (await bewaarZoalsHier()) {
      if (venster) venster.location.href = `/api/documenten/${idRef.current}/pdf`;
    } else venster?.close();
    setBezig('');
  }

  /** Terug naar de map, met de laatste versie als PDF erin. */
  async function sluit() {
    setBezig('sluiten');
    if (await bewaarZoalsHier()) {
      try {
        await werkPdfBij();
        router.push(inBestanden!.terug);
        router.refresh();
        return;
      } catch (e) {
        setMelding(`Je tekst is bewaard, maar de PDF in Bestanden nog niet: ${e instanceof Error ? e.message : 'er ging iets mis.'}`);
      }
    }
    setBezig('');
  }

  async function verder() {
    setZonderTeken(false);
    const f = leesVelden(invoer, velden, true).fouten;
    if (Object.keys(f).length) {
      setFouten(f);
      kiesVeld(invoer.find((v) => f[v.id])!.id);
      return;
    }
    if (!info?.teken) return setZonderTeken(true);
    setBezig('versturen');
    if (await bewaarZoalsHier()) {
      router.push(`/documenten/${idRef.current}?versturen=1`);
      router.refresh();
    } else setBezig('');
  }

  async function bewaarSjabloon() {
    if (await bewaar()) {
      toast('Sjabloon opgeslagen. Nieuwe documenten beginnen met deze versie.');
      router.refresh();
    }
  }

  async function verwijderSjabloon() {
    setBezig('weg');
    try {
      await tekenApi(`/api/documenten/sjablonen/${sjab!.id}`, 'DELETE');
      bewaardeTeller.current = teller.current;
      router.push('/documenten/sjablonen');
      router.refresh();
    } catch (e) {
      meld(e instanceof Error ? e.message : 'Er ging iets mis.');
      setBezig('');
      setTerugzetten(false);
    }
  }

  const standTekst = { schoon: '', vuil: sjab ? 'Niet opgeslagen' : 'Wordt opgeslagen…', bezig: 'Opslaan…', bewaard: sjab || inBestanden ? 'Opgeslagen' : 'Opgeslagen als concept', fout: 'Niet opgeslagen' }[stand];

  return (
    <Omgeving.Provider value={omgeving}>
      <ModuleKop
        label={
          <Link
            href={inBestanden?.terug ?? (sjab ? '/documenten/sjablonen' : '/documenten')}
            className="sl-kop-link"
            onClick={(e) => {
              // Eerst de PDF bijwerken, anders zie je in de map nog de vorige versie.
              if (!inBestanden || !idRef.current || e.metaKey || e.ctrlKey) return;
              e.preventDefault();
              void sluit();
            }}
          >
            {inBestanden ? '← Bestanden' : sjab ? '← Sjablonen' : '← Documenten'}
          </Link>
        }
        titel={sjab ? naam || 'Sjabloon' : [titel, velden.bedrijfsnaam].filter(Boolean).join(' · ') || 'Nieuw document'}
      >
        <span className="de-stand" role="status" data-stand={stand}>
          {standTekst}
        </span>
        {sjab ? (
          <button type="button" className="db-knop db-knop-primair" disabled={stand === 'bezig' || !editor} onClick={() => void bewaarSjabloon()}>
            Sjabloon opslaan
          </button>
        ) : (
          <>
            <button type="button" className="db-knop" disabled={Boolean(bezig) || !editor} onClick={() => void pdf()}>
              {bezig === 'pdf' ? 'PDF maken…' : 'PDF bekijken'}
            </button>
            {(!inBestanden || info?.teken) && (
              <button type="button" className={`db-knop${inBestanden ? '' : ' db-knop-primair'}`} disabled={Boolean(bezig) || !editor} onClick={() => void verder()}>
                {bezig === 'versturen' ? 'Opslaan…' : inBestanden ? 'Laten ondertekenen' : 'Versturen'}
              </button>
            )}
            {inBestanden && (
              <button type="button" className="db-knop db-knop-primair" disabled={Boolean(bezig) || !editor} onClick={() => void sluit()}>
                {bezig === 'sluiten' ? 'Opslaan…' : 'Opslaan en sluiten'}
              </button>
            )}
          </>
        )}
      </ModuleKop>

      <div className="de">
        <div className="de-werk">
          {editor && <Werkbalk editor={editor} meld={meld} />}
          <div className="de-tafel">
            <style>{DOCUMENT_CSS + VELLEN_CSS}</style>
            {editor ? (
              <div className="de-papier" ref={papier}>
                <EditorContent editor={editor} />
                <VellenLaag vellen={vellen} koptekst={vulKoptekst(koptekst, (id) => veldWaarde(id, velden))} bewerken />
              </div>
            ) : (
              <div className="de-papier de-laden" aria-busy="true" />
            )}
          </div>
        </div>

        <aside className="de-zij" aria-label="Gegevens">
          {melding && (
            <p className="ag-fout" role="alert">
              {melding}
            </p>
          )}
          {zonderTeken && (
            <div className="dc-let-op" role="alert">
              <p>Dit document heeft nog geen plek voor de handtekening. Zonder die plek kun je het alleen als PDF delen.</p>
              <button
                type="button"
                className="db-knop"
                onClick={() => {
                  if (!editor) return;
                  editor.chain().insertContentAt(editor.state.doc.content.size, los('ondertekening')).focus('end').scrollIntoView().run();
                  setZonderTeken(false);
                }}
              >
                Onderaan toevoegen
              </button>
            </div>
          )}
          {info && info.plekken > 0 && (
            <div className="de-plekken">
              <p>
                Nog {info.plekken} {info.plekken === 1 ? 'plek' : 'plekken'} met voorbeeldtekst
              </p>
              <button type="button" className="db-knop" onClick={volgendePlek}>
                Volgende
              </button>
            </div>
          )}

          {sjab && (
            <section className="dc-groep">
              <h2>Sjabloon</h2>
              <TekstVeld id="de-naam" label="Naam" waarde={naam} max={120} zet={(w) => (setNaam(w), gewijzigd())} />
              <TekstVeld id="de-omschrijving" label="Omschrijving" waarde={omschrijving} max={300} zet={(w) => (setOmschrijving(w), gewijzigd())} />
            </section>
          )}

          {doc && (
            <section className="dc-groep">
              <h2>Gegevens</h2>
              {!doc.id && stand === 'schoon' && doc.sjablonen.length > 1 && (
                <label className="dc-veld">
                  <span>Sjabloon</span>
                  <Kies className="ag-veld" value={doc.sjabloon} onChange={(e) => {
                      const q = new URLSearchParams(inBestanden ? inBestanden.plek : klantId ? { klant: klantId } : {});
                      q.set('sjabloon', e.target.value);
                      router.push(`${inBestanden ? '/bestanden/document/nieuw' : '/documenten/nieuw'}?${q}`);
                    }}>
                    {doc.sjablonen.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.naam}
                      </option>
                    ))}
                  </Kies>
                </label>
              )}
              {doc.klanten.length > 0 && (
                <label className="dc-veld">
                  <span>Overnemen van klant</span>
                  <Kies
                    className="ag-veld"
                    value={klantId}
                    onChange={(e) => {
                      setKlantId(e.target.value);
                      const k = doc.klanten.find((x) => x.id === e.target.value);
                      if (k) {
                        setVelden((v) => ({ ...v, ...Object.fromEntries(VELDEN.filter((d) => d.klant && k[d.klant]).map((d) => [d.id, k[d.klant!]])) }));
                        setFouten({});
                      }
                      gewijzigd();
                    }}
                  >
                    <option value="">Geen klant gekozen</option>
                    {doc.klanten.map((k) => (
                      <option key={k.id} value={k.id}>
                        {k.naam}
                      </option>
                    ))}
                  </Kies>
                </label>
              )}
              {invoer.map((v) => (
                <VeldInvoer key={v.id} def={v} waarde={velden[v.id] ?? ''} fout={fouten[v.id]} zet={(w) => zetVeld(v.id, w)} klaar={() => controleerVeld(v.id)} />
              ))}
            </section>
          )}

          <section className="dc-groep">
            <h2>Document</h2>
            <TekstVeld id="de-titel" label="Naam van het document" waarde={titel} max={120} zet={(w) => (setTitel(w), gewijzigd())} hint={sjab ? undefined : inBestanden ? 'Dit wordt ook de bestandsnaam.' : 'Staat in de e-mail en op het bewijs van ondertekening.'} />
            <TekstVeld id="de-koptekst" label="Koptekst" waarde={koptekst} max={160} zet={(w) => (setKoptekst(w), gewijzigd())} hint="Staat rechtsboven op elke pagina. {bedrijfsnaam} wordt de naam van de klant." />
          </section>

          {sjab && (
            <section className="dc-groep">
              <p className="dc-hint">
                De gekleurde velden, zoals Bedrijfsnaam, vul je per document in. Je voegt ze toe via Veld in de werkbalk. Tekst tussen [haken] is voorbeeldtekst om over te typen.
              </p>
              {(!sjab.ingebouwd || sjab.aangepastOp) && (
                <button type="button" className="db-knop dc-gevaar" onClick={() => setTerugzetten(true)}>
                  {sjab.ingebouwd ? 'Origineel terugzetten' : 'Sjabloon verwijderen'}
                </button>
              )}
            </section>
          )}
        </aside>
      </div>

      {terugzetten && sjab && (
        <CrmDialoog titel={sjab.ingebouwd ? 'Origineel terugzetten?' : 'Sjabloon verwijderen?'} onSluit={() => setTerugzetten(false)}>
          <p className="dc-dialoog-tekst">
            {sjab.ingebouwd ? 'Alle aanpassingen aan dit sjabloon verdwijnen en het origineel geldt weer.' : 'Dit sjabloon wordt voorgoed verwijderd.'} Documenten die er al mee zijn gemaakt, veranderen niet.
          </p>
          <div className="kp-form-acties">
            <button type="button" className="db-knop" onClick={() => setTerugzetten(false)}>
              Annuleren
            </button>
            <button type="button" className="db-knop dc-gevaar" disabled={bezig === 'weg'} onClick={() => void verwijderSjabloon()}>
              {sjab.ingebouwd ? 'Terugzetten' : 'Verwijderen'}
            </button>
          </div>
        </CrmDialoog>
      )}
    </Omgeving.Provider>
  );
}

/** Om twee indelingen te vergelijken (de database bewaart de sleutels in een andere volgorde). */
const kortschrift = (i: Indeling | null | undefined): string => (i ? `${i.breuken.map((b) => `${b.p.join('.')}:${b.o ?? ''}`).join(' ')}|${(i.lang ?? []).join()}` : '');

function TekstVeld({ id, label, waarde, max, hint, zet }: { id: string; label: string; waarde: string; max: number; hint?: string; zet: (w: string) => void }) {
  return (
    <div className="dc-veld">
      <label htmlFor={id}>{label}</label>
      <input id={id} className="ag-veld" autoComplete="off" maxLength={max} value={waarde} aria-describedby={hint ? `${id}-hulp` : undefined} onChange={(e) => zet(e.target.value)} />
      {hint && (
        <p id={`${id}-hulp`} className="dc-hint">
          {hint}
        </p>
      )}
    </div>
  );
}
