import { Extension, type Editor } from '@tiptap/core';
import type { Node as PmNode } from '@tiptap/pm/model';
import { NodeSelection, Plugin, PluginKey, TextSelection, type EditorState } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';
import { VEL } from '@/lib/ondertekenen/indeling';
import type { Breekpunt, Indeling } from '@/lib/ondertekenen/model';
import { maakRegel, maakRij, wisRuimte, zetRuimte, type Breuk, type Vel } from '../vellen';

// De ruimte tussen twee vellen in de editor. Dat zijn decoraties: ze horen bij het beeld, niet
// bij het document, en komen dus nooit in de tekst, de PDF of 'ongedaan maken' terecht.

const sleutel = new PluginKey<DecorationSet>('vellen');

export const Vellen = Extension.create({
  name: 'vellen',
  // Vóór Ctrl+Enter van het regeleinde.
  priority: 1000,
  addKeyboardShortcuts() {
    return {
      'Mod-Enter': ({ editor }) => breekHier(editor),
      Backspace: ({ editor }) => haalEindeWeg(editor)
    };
  },
  addProseMirrorPlugins: () => [
    new Plugin<DecorationSet>({
      key: sleutel,
      state: {
        init: () => DecorationSet.empty,
        apply: (tr, oud) => (tr.getMeta(sleutel) as DecorationSet | undefined) ?? (tr.docChanged ? oud.map(tr.mapping, tr.doc) : oud)
      },
      props: {
        decorations: (s) => sleutel.getState(s),
        // Naar de cursor scrollen kan pas als de vellen opnieuw zijn verdeeld: tot dan staat de
        // tekst misschien nog op een plek waar hij niet blijft. naarCursor() doet het daarna.
        handleScrollToSelection: (view) => {
          if (!view.dom.closest('.is-a4')) return false;
          wacht.add(view);
          // Is de tekst niet veranderd, dan wordt er niets verdeeld: na twee beelden alsnog.
          requestAnimationFrame(() => requestAnimationFrame(() => naarCursor(view)));
          return true;
        }
      }
    })
  ]
});

const wacht = new WeakSet<EditorView>();

/** Houdt de cursor in beeld, maar verschuift alleen als hij er echt buiten valt. */
export function naarCursor(view: EditorView): void {
  if (view.isDestroyed || !wacht.delete(view)) return;
  const { selection } = view.state;
  const blok = selection instanceof NodeSelection ? view.nodeDOM(selection.from) : null;
  const c = blok instanceof Element ? blok.getBoundingClientRect() : view.coordsAtPos(selection.head);
  const balk = view.dom.closest('.de-werk')?.querySelector('.de-balk')?.getBoundingClientRect().bottom ?? 0;
  const boven = Math.max(balk, 0) + 12;
  const onder = window.innerHeight - 12;
  if (c.top < boven || c.bottom - c.top > onder - boven) window.scrollBy({ top: c.top - boven, behavior: 'instant' });
  else if (c.bottom > onder) window.scrollBy({ top: c.bottom - onder, behavior: 'instant' });
}

const kenmerk = (d: Decoration) => `${d.from} ${(d.spec as { key: string }).key}`;

const gemeten = new WeakMap<EditorView, { doc: PmNode; indeling: Indeling | null }>();

/** De pagina's zoals ze nu in de editor staan, om bij het document te bewaren. `undefined` = nog
 *  niet gemeten voor deze tekst; `null` = geen vellen (telefoon). */
export function huidigeIndeling(view: EditorView): Indeling | null | undefined {
  const g = gemeten.get(view);
  return g?.doc === view.state.doc ? g.indeling : undefined;
}

/** Een positie in de editor als pad van volgnummers door het document. */
function pad(doc: PmNode, pos: number, inTekst: boolean): Breekpunt {
  const $p = doc.resolve(pos);
  const p = Array.from({ length: $p.depth + (inTekst ? 0 : 1) }, (_, d) => $p.index(d));
  return inTekst ? { p, o: $p.parentOffset } : { p };
}

export function plaatsInEditor(view: EditorView, breuken: Breuk[], vellen: Vel[] | null): void {
  // Tijdens het samenstellen van een teken (accenten, Chinees) blijft de tekst met rust.
  if (view.isDestroyed || view.composing) return;
  const deco: Decoration[] = [];
  const doc = view.state.doc;
  const punten: Breekpunt[] = [];
  view.dom.querySelectorAll('.ok-opgave').forEach(wisRuimte);
  for (const b of breuken) {
    // Afronden: een verschil van een haar is geen reden om alles opnieuw te zetten.
    const px = Math.round(b.px * 10) / 10;
    const key = `${b.soort} ${px}`;
    if (b.soort === 'regel') {
      const pos = b.knoop instanceof Text ? view.posAtDOM(b.knoop, b.positie) : voor(view, b.knoop);
      punten.push(pad(doc, pos, true));
      deco.push(Decoration.widget(pos, () => maakRegel(px), { key, side: -1, marks: [], ignoreSelection: true }));
      continue;
    }
    // De regels van de inhoudsopgave tekent React zelf; die staan niet in het document.
    if (b.soort !== 'rij' && b.el.closest('.ok-opgave')) {
      zetRuimte(b.el, b.soort, px);
      const opgave = b.el.closest('.ok-opgave')!;
      punten.push({ ...pad(doc, voor(view, opgave.closest('.react-renderer') ?? opgave), false), o: [...opgave.children].indexOf(b.el) });
      continue;
    }
    const pos = voor(view, b.el);
    const knoop = view.state.doc.nodeAt(pos);
    if (!knoop) continue;
    // Pagina-einden en het vel na het voorblad volgen al uit de tekst zelf.
    if (b.soort !== 'pagina' && doc.resolve(pos).nodeBefore?.type.name !== 'voorblad') punten.push(pad(doc, pos, false));
    if (b.soort === 'rij') deco.push(Decoration.widget(pos, () => maakRij(b.el, px), { key, side: -1, ignoreSelection: true }));
    else deco.push(Decoration.node(pos, pos + knoop.nodeSize, { class: `ok-vel-${b.soort}`, style: `--vel:${px}px` }, { key }));
  }
  const lang = (vellen ?? []).flatMap((v, i) => (v.hoogte > VEL.hoog + 1 ? [i] : []));
  gemeten.set(view, { doc, indeling: vellen && { breuken: punten, ...(lang.length ? { lang } : {}) } });
  const oud = sleutel.getState(view.state)?.find() ?? [];
  if (oud.map(kenmerk).sort().join() === deco.map(kenmerk).sort().join()) return;
  view.dispatch(view.state.tr.setMeta(sleutel, DecorationSet.create(view.state.doc, deco)).setMeta('addToHistory', false));
}

/** De positie vlak vóór een element. */
function voor(view: EditorView, el: Node): number {
  const ouder = el.parentNode!;
  return view.posAtDOM(ouder, [...ouder.childNodes].indexOf(el as ChildNode));
}

// ---------- iets naar de volgende pagina ----------
/** Het blok op de pagina zelf waar de cursor in staat (in een lijst: het punt). */
function blokBij(state: EditorState): { pos: number; inLijst: boolean } | null {
  const { $from } = state.selection;
  if (!$from.depth) return state.doc.nodeAt($from.pos) ? { pos: $from.pos, inLijst: false } : null;
  if ($from.node(1).type.name === 'voorblad') return null;
  if ($from.depth > 1 && $from.node(2).type.name === 'listItem' && $from.index(1) > 0) return { pos: $from.before(2), inLijst: true };
  return { pos: $from.before(1), inLijst: false };
}

/** 'zet' = kan naar de volgende pagina, 'terug' = staat daar al door een pagina-einde. */
export function paginaStand(state: EditorState): 'zet' | 'terug' | null {
  const b = blokBij(state);
  if (!b) return null;
  if (b.inLijst) return 'zet';
  const ervoor = state.doc.resolve(b.pos).nodeBefore;
  if (ervoor?.type.name === 'pagina') return 'terug';
  return !ervoor || ervoor.type.name === 'voorblad' || state.doc.nodeAt(b.pos)?.type.name === 'pagina' ? null : 'zet';
}

/** Zet het blok met de cursor bovenaan een nieuwe pagina, of haalt dat weer weg. */
export function wisselPagina(editor: Editor): boolean {
  const { state } = editor;
  const stand = paginaStand(state);
  const b = blokBij(state);
  if (!stand || !b) return false;
  const tr = state.tr;
  if (stand === 'terug') {
    tr.delete(b.pos - 1, b.pos);
    // Was het één lijst, dan wordt het dat weer.
    const $p = tr.doc.resolve(b.pos - 1);
    const [voor, na] = [$p.nodeBefore, $p.nodeAfter];
    const door = Number(voor?.attrs.start ?? 1) + (voor?.childCount ?? 0) === Number(na?.attrs.start ?? 0);
    if (voor && voor.type === na?.type && (voor.type.name === 'bulletList' || (voor.type.name === 'orderedList' && door))) tr.join(b.pos - 1);
  }
  else if (b.inLijst) {
    // De lijst wordt twee lijsten; een genummerde lijst telt gewoon door.
    const $p = state.doc.resolve(b.pos);
    const lijst = $p.parent;
    const attrs = lijst.type.name === 'orderedList' ? { ...lijst.attrs, start: Number(lijst.attrs.start ?? 1) + $p.index() } : lijst.attrs;
    tr.split(b.pos, 1, [{ type: lijst.type, attrs }]).insert(b.pos + 1, state.schema.nodes.pagina.create());
  } else tr.insert(b.pos, state.schema.nodes.pagina.create());
  editor.view.dispatch(tr.scrollIntoView());
  editor.view.focus();
  return true;
}

/** Ctrl+Enter, als in Word: wat er na de cursor staat, begint op een nieuwe pagina. */
function breekHier(editor: Editor): boolean {
  const { state } = editor;
  const { $from, empty } = state.selection;
  const midden = empty && $from.depth === 1 && $from.parent.isTextblock && $from.parentOffset > 0;
  if (!midden) return paginaStand(state) === 'zet' ? wisselPagina(editor) : true;
  const einde = $from.parentOffset === $from.parent.content.size;
  const tr = state.tr.split($from.pos, 1, einde ? [{ type: state.schema.nodes.paragraph }] : undefined);
  tr.insert($from.pos + 1, state.schema.nodes.pagina.create());
  tr.setSelection(TextSelection.create(tr.doc, $from.pos + 3));
  editor.view.dispatch(tr.scrollIntoView());
  return true;
}

/** Backspace helemaal vooraan een pagina: het pagina-einde ervoor verdwijnt in één keer. */
function haalEindeWeg(editor: Editor): boolean {
  const { $from, empty } = editor.state.selection;
  if (!empty || $from.depth !== 1 || $from.parentOffset > 0 || paginaStand(editor.state) !== 'terug') return false;
  return wisselPagina(editor);
}
