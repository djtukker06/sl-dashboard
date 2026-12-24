import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';
import { maakRegel, maakRij, wisRuimte, zetRuimte, type Breuk } from '../vellen';

// De ruimte tussen twee vellen in de editor. Dat zijn decoraties: ze horen bij het beeld, niet
// bij het document, en komen dus nooit in de tekst, de PDF of 'ongedaan maken' terecht.

const sleutel = new PluginKey<DecorationSet>('vellen');

export const Vellen = Extension.create({
  name: 'vellen',
  addProseMirrorPlugins: () => [
    new Plugin<DecorationSet>({
      key: sleutel,
      state: {
        init: () => DecorationSet.empty,
        apply: (tr, oud) => (tr.getMeta(sleutel) as DecorationSet | undefined) ?? (tr.docChanged ? oud.map(tr.mapping, tr.doc) : oud)
      },
      props: { decorations: (s) => sleutel.getState(s) }
    })
  ]
});

const kenmerk = (d: Decoration) => `${d.from} ${(d.spec as { key: string }).key}`;

export function plaatsInEditor(view: EditorView, breuken: Breuk[]): void {
  // Tijdens het samenstellen van een teken (accenten, Chinees) blijft de tekst met rust.
  if (view.isDestroyed || view.composing) return;
  const deco: Decoration[] = [];
  view.dom.querySelectorAll('.ok-opgave').forEach(wisRuimte);
  for (const b of breuken) {
    // Afronden: een verschil van een haar is geen reden om alles opnieuw te zetten.
    const px = Math.round(b.px * 10) / 10;
    const key = `${b.soort} ${px}`;
    if (b.soort === 'regel') {
      const pos = b.knoop instanceof Text ? view.posAtDOM(b.knoop, b.positie) : voor(view, b.knoop);
      deco.push(Decoration.widget(pos, () => maakRegel(px), { key, side: -1, marks: [], ignoreSelection: true }));
      continue;
    }
    // De regels van de inhoudsopgave tekent React zelf; die staan niet in het document.
    if (b.soort !== 'rij' && b.el.closest('.ok-opgave')) {
      zetRuimte(b.el, b.soort, px);
      continue;
    }
    const pos = voor(view, b.el);
    const knoop = view.state.doc.nodeAt(pos);
    if (!knoop) continue;
    if (b.soort === 'rij') deco.push(Decoration.widget(pos, () => maakRij(b.el, px), { key, side: -1, ignoreSelection: true }));
    else deco.push(Decoration.node(pos, pos + knoop.nodeSize, { class: `ok-vel-${b.soort}`, style: `--vel:${px}px` }, { key }));
  }
  const oud = sleutel.getState(view.state)?.find() ?? [];
  if (oud.map(kenmerk).sort().join() === deco.map(kenmerk).sort().join()) return;
  view.dispatch(view.state.tr.setMeta(sleutel, DecorationSet.create(view.state.doc, deco)).setMeta('addToHistory', false));
}

/** De positie vlak vóór een element. */
function voor(view: EditorView, el: Node): number {
  const ouder = el.parentNode!;
  return view.posAtDOM(ouder, [...ouder.childNodes].indexOf(el as ChildNode));
}
