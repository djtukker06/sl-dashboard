import { Extension, Mark, mergeAttributes, Node, type Editor, type JSONContent } from '@tiptap/core';
import Heading from '@tiptap/extension-heading';
import Paragraph from '@tiptap/extension-paragraph';
import Placeholder from '@tiptap/extension-placeholder';
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table';
import TextAlign from '@tiptap/extension-text-align';
import type { Node as PmNode } from '@tiptap/pm/model';
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { ReactNodeViewRenderer } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { HAKEN, veiligeUrl } from '@/lib/ondertekenen/doc';
import { BeeldKnoop } from './BeeldKnoop';
import { OndertekeningKnoop, OpgaveKnoop, VeldKnoop } from './Knopen';
import { Vellen } from './vellen-plugin';

// De bouwstenen van de editor. Namen, attributen en toegestane inhoud zijn dezelfde als in
// lib/ondertekenen/doc.ts (de server laat niets anders door) en de klassen dezelfde als in
// lib/ondertekenen/weergave.ts, zodat de editor eruitziet als de PDF.

const eigen = (naam: string, standaard: unknown, attr: string) => ({
  [naam]: {
    default: standaard,
    parseHTML: (el: HTMLElement) => {
      const v = el.getAttribute(attr);
      return v === null ? standaard : typeof standaard === 'boolean' ? v === 'true' : v;
    },
    renderHTML: (a: Record<string, unknown>) => (a[naam] === standaard || a[naam] === null ? {} : { [attr]: String(a[naam]) })
  }
});

// ---------- alinea en kop ----------
const Alinea = Paragraph.extend({
  addAttributes() {
    return eigen('stijl', null, 'data-stijl');
  },
  renderHTML({ node, HTMLAttributes }) {
    return ['p', mergeAttributes(HTMLAttributes, node.attrs.stijl ? { class: `ok-st-${node.attrs.stijl}` } : {}), 0];
  }
});

const Kop = Heading.extend({
  addAttributes() {
    return { ...this.parent?.(), ...eigen('nummer', false, 'data-nummer') };
  },
  renderHTML({ node, HTMLAttributes }) {
    return [`h${node.attrs.level}`, mergeAttributes(HTMLAttributes, node.attrs.nummer ? { class: 'ok-nr' } : {}), 0];
  }
}).configure({ levels: [1, 2, 3] });

// ---------- opmaak ----------
const Kleur = Mark.create({
  name: 'kleur',
  addAttributes: () => eigen('kleur', 'grijs', 'data-kleur'),
  parseHTML: () => [{ tag: 'span[data-kleur]' }],
  renderHTML: ({ mark, HTMLAttributes }) => ['span', mergeAttributes(HTMLAttributes, { class: `ok-kl-${mark.attrs.kleur}`, 'data-kleur': mark.attrs.kleur }), 0]
});

const Grootte = Mark.create({
  name: 'grootte',
  addAttributes: () => ({
    maat: { default: 11, parseHTML: (el: HTMLElement) => Number(el.dataset.maat), renderHTML: (a: Record<string, unknown>) => ({ 'data-maat': String(a.maat) }) }
  }),
  parseHTML: () => [{ tag: 'span[data-maat]' }],
  renderHTML: ({ mark, HTMLAttributes }) => ['span', mergeAttributes(HTMLAttributes, { style: `font-size:${mark.attrs.maat / 10}em` }), 0]
});

const Pil = Mark.create({
  name: 'pil',
  addAttributes: () => eigen('vol', false, 'data-vol'),
  parseHTML: () => [{ tag: 'span.ok-pil' }],
  renderHTML: ({ mark, HTMLAttributes }) => ['span', mergeAttributes(HTMLAttributes, { class: `ok-pil${mark.attrs.vol ? ' ok-pil-vol' : ''}` }), 0]
});

// ---------- voorblad ----------
const Voorblad = Node.create({
  name: 'voorblad',
  content: 'vbLabel vbTitel vbTekst vbVoet',
  isolating: true,
  defining: true,
  selectable: false,
  parseHTML: () => [{ tag: 'section.ok-vb' }],
  renderHTML: () => ['section', { class: 'ok-vb' }, 0]
});
const vbRegel = (name: string, klasse: string) =>
  Node.create({
    name,
    content: 'inline*',
    defining: true,
    selectable: false,
    parseHTML: () => [{ tag: `p.${klasse}`, priority: 60 }],
    renderHTML: () => ['p', { class: klasse }, 0],
    // Enter in het voorblad: naar het volgende deel, geen nieuwe alinea.
    addKeyboardShortcuts() {
      return { Enter: ({ editor }) => editor.state.selection.$from.parent.type.name === name && volgendDeel(editor) };
    }
  });
const VbVoet = Node.create({
  name: 'vbVoet',
  content: 'vbCel{3}',
  selectable: false,
  parseHTML: () => [{ tag: 'div.ok-vb-voet' }],
  renderHTML: () => ['div', { class: 'ok-vb-voet' }, 0]
});
const VbCel = Node.create({
  name: 'vbCel',
  content: 'inline*',
  selectable: false,
  parseHTML: () => [{ tag: 'div.ok-vb-cel' }],
  renderHTML: () => ['div', { class: 'ok-vb-cel' }, 0],
  addKeyboardShortcuts() {
    return { Enter: ({ editor }) => editor.state.selection.$from.parent.type.name === 'vbCel' && volgendDeel(editor) };
  }
});

function volgendDeel(editor: Editor): boolean {
  const { $from } = editor.state.selection;
  const na = TextSelection.findFrom(editor.state.doc.resolve($from.after()), 1, true);
  if (na) editor.view.dispatch(editor.state.tr.setSelection(na).scrollIntoView());
  return true;
}

// ---------- kolommen ----------
const Kolommen = Node.create({
  name: 'kolommen',
  group: 'block',
  content: 'kolom+',
  isolating: true,
  defining: true,
  parseHTML: () => [{ tag: 'div.ok-kolommen' }],
  renderHTML: () => ['div', { class: 'ok-kolommen' }, 0]
});
const Kolom = Node.create({
  name: 'kolom',
  content: 'binnen+',
  isolating: true,
  defining: true,
  selectable: false,
  addAttributes: () => eigen('soort', 'gewoon', 'data-soort'),
  parseHTML: () => [{ tag: 'div.ok-kolom' }],
  renderHTML: ({ node, HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { class: `ok-kolom ok-kolom-${node.attrs.soort}` }), 0]
});

// ---------- losse blokken ----------
const los = (name: string, klasse: string, inhoud: unknown[] = []) =>
  Node.create({
    name,
    group: 'block',
    atom: true,
    parseHTML: () => [{ tag: `div.${klasse}` }],
    renderHTML: () => ['div', { class: klasse }, ...inhoud] as never
  });
const Pagina = los('pagina', 'ok-pagina');
const Balken = Node.create({
  name: 'balken',
  group: 'block binnen',
  atom: true,
  parseHTML: () => [{ tag: 'div.ok-balken' }],
  renderHTML: () => ['div', { class: 'ok-balken' }, ['i'], ['i'], ['i'], ['i']]
});
const Inhoudsopgave = Node.create({
  name: 'inhoudsopgave',
  group: 'block',
  atom: true,
  parseHTML: () => [{ tag: 'nav.ok-opgave' }],
  renderHTML: () => ['nav', { class: 'ok-opgave' }],
  addNodeView: () => ReactNodeViewRenderer(OpgaveKnoop)
});
const Ondertekening = Node.create({
  name: 'ondertekening',
  group: 'block',
  atom: true,
  parseHTML: () => [{ tag: 'section.ok-teken' }],
  renderHTML: () => ['section', { class: 'ok-teken' }],
  addNodeView: () => ReactNodeViewRenderer(OndertekeningKnoop)
});
const Beeld = Node.create({
  name: 'beeld',
  group: 'block binnen',
  atom: true,
  draggable: true,
  addAttributes() {
    const json = (naam: string, standaard: unknown) => ({
      default: standaard,
      parseHTML: (el: HTMLElement) => {
        try {
          return (JSON.parse(el.dataset.beeld ?? '{}') as Record<string, unknown>)[naam] ?? standaard;
        } catch {
          return standaard;
        }
      },
      rendered: false
    });
    return { naam: json('naam', null), alt: json('alt', ''), hint: json('hint', ''), breedte: json('breedte', 100), staand: json('staand', false), markeringen: json('markeringen', []) };
  },
  parseHTML: () => [{ tag: 'figure[data-beeld]' }],
  renderHTML: ({ node }) => ['figure', { 'data-beeld': JSON.stringify(node.attrs) }],
  addNodeView: () => ReactNodeViewRenderer(BeeldKnoop)
});
const Veld = Node.create({
  name: 'veld',
  group: 'inline',
  inline: true,
  atom: true,
  addAttributes: () => eigen('id', 'bedrijfsnaam', 'data-veld'),
  parseHTML: () => [{ tag: 'span[data-veld]' }],
  renderHTML: ({ node }) => ['span', { 'data-veld': node.attrs.id }],
  addNodeView: () => ReactNodeViewRenderer(VeldKnoop, { as: 'span' })
});

// ---------- tabel ----------
const Tabel = Table.extend({
  group: 'block binnen',
  addAttributes() {
    return { ...this.parent?.(), ...eigen('kaal', false, 'data-kaal') };
  }
}).configure({ resizable: true, cellMinWidth: 48, lastColumnResizable: false });

// ---------- voorbeeldtekst tussen [haken] ----------
export interface Plek {
  van: number;
  tot: number;
}

/** Alle plekken met voorbeeldtekst, en lege screenshotvakken. */
export function zoekPlekken(doc: PmNode): Plek[] {
  const uit: Plek[] = [];
  doc.descendants((n, pos) => {
    if (n.type.name === 'beeld' && !n.attrs.naam) uit.push({ van: pos, tot: pos + n.nodeSize });
    if (!n.isTextblock) return true;
    const t = n.textBetween(0, n.content.size, undefined, '￼');
    for (const m of t.matchAll(HAKEN)) uit.push({ van: pos + 1 + m.index, tot: pos + 1 + m.index + m[0].length });
    return false;
  });
  return uit;
}

const Voorbeeldtekst = Extension.create({
  name: 'voorbeeldtekst',
  addProseMirrorPlugins() {
    const sleutel = new PluginKey<DecorationSet>('voorbeeldtekst');
    const maak = (doc: PmNode) =>
      DecorationSet.create(
        doc,
        zoekPlekken(doc)
          .filter((p) => doc.nodeAt(p.van)?.type.name !== 'beeld')
          .map((p) => Decoration.inline(p.van, p.tot, { class: 'de-haken' }))
      );
    return [
      new Plugin<DecorationSet>({
        key: sleutel,
        state: { init: (_c, s) => maak(s.doc), apply: (tr, oud) => (tr.docChanged ? maak(tr.doc) : oud) },
        props: {
          decorations: (s) => sleutel.getState(s),
          // Eén klik selecteert de hele voorbeeldtekst: typen vervangt hem meteen.
          handleClick(view, pos) {
            const d = sleutel.getState(view.state)?.find(pos, pos)[0];
            if (!d || !view.editable || !view.state.selection.empty) return false;
            view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, d.from, d.to)));
            return true;
          }
        }
      })
    ];
  }
});

// Waar een blok mag staan. In kolommen en cellen ('binnen') mag minder dan op de pagina zelf.
const Blokken = StarterKit.configure({
  paragraph: false,
  heading: false,
  document: false,
  code: false,
  codeBlock: false,
  trailingNode: false,
  link: { openOnClick: false, autolink: true, linkOnPaste: true, defaultProtocol: 'https', isAllowedUri: (url) => veiligeUrl(url) !== null },
  dropcursor: { color: '#e4572e', width: 2 }
}).extend({
  addExtensions() {
    return (this.parent?.() ?? []).map((e) => {
      if (e.name === 'horizontalRule') return (e as Node).extend({ group: 'block binnen' });
      if (e.name === 'blockquote') return (e as Node).extend({ group: 'block binnen', content: '(paragraph | list)+' });
      if (e.name === 'bulletList') return (e as Node).extend({ group: 'block binnen list' });
      if (e.name === 'orderedList') {
        return (e as Node).extend({
          group: 'block binnen list',
          addAttributes() {
            return { ...(this.parent as (() => object) | undefined)?.(), ...eigen('stijl', null, 'data-stijl') };
          },
          renderHTML({ node, HTMLAttributes }) {
            const start = Number(node.attrs.start ?? 1);
            return ['ol', mergeAttributes(HTMLAttributes, node.attrs.stijl === 'markering' ? { class: 'ok-merklijst' } : {}, start > 1 ? { style: `counter-reset:punt ${start - 1}` } : {}), 0];
          }
        });
      }
      if (e.name === 'listItem') return (e as Node).extend({ content: 'paragraph (paragraph | list)*' });
      return e;
    });
  }
});

// Als 'binnen', maar geen tabel in een tabel.
const CEL = '(paragraph | heading | list | blockquote | horizontalRule | beeld | balken)+';

export const UITBREIDINGEN = [
  Node.create({ name: 'doc', topNode: true, content: 'voorblad? block+' }),
  Blokken,
  Alinea.extend({ group: 'block binnen' }),
  Kop.extend({ group: 'block binnen' }),
  Kleur,
  Grootte,
  Pil,
  Voorblad,
  vbRegel('vbLabel', 'ok-vb-label'),
  vbRegel('vbTitel', 'ok-vb-titel'),
  vbRegel('vbTekst', 'ok-vb-tekst'),
  VbVoet,
  VbCel,
  Kolommen,
  Kolom,
  Pagina,
  Balken,
  Inhoudsopgave,
  Ondertekening,
  Beeld,
  Veld,
  Tabel,
  TableRow,
  TableCell.extend({ content: CEL }),
  TableHeader.extend({ content: CEL }),
  TextAlign.configure({ types: ['heading', 'paragraph'], alignments: ['left', 'center', 'right', 'justify'], defaultAlignment: null as never }),
  Placeholder.configure({
    includeChildren: true,
    showOnlyCurrent: true,
    placeholder: ({ node }) => (node.type.name === 'heading' ? 'Kop' : node.type.name === 'vbTitel' ? 'Titel' : node.type.name === 'paragraph' ? 'Typ hier je tekst' : '')
  }),
  Voorbeeldtekst,
  Vellen
];

/** Voegt een blok toe op de plek van de cursor, altijd buiten kolommen, lijsten en tabellen. */
export function voegBlokToe(editor: Editor, inhoud: JSONContent | JSONContent[]): void {
  const { $to } = editor.state.selection;
  const blokken = Array.isArray(inhoud) ? inhoud : [inhoud];
  const top = $to.depth ? $to.node(1) : null;
  // Een lege alinea op de pagina zelf wordt vervangen in plaats van blijven staan.
  const vervang = $to.depth === 1 && top?.type.name === 'paragraph' && !top.content.size;
  const pos = $to.depth ? $to.after(1) : $to.pos;
  const keten = editor.chain().focus();
  if (vervang) keten.insertContentAt({ from: $to.before(1), to: pos }, blokken);
  else keten.insertContentAt(pos, blokken);
  keten.scrollIntoView().run();
}

/** Voegt iets toe op de cursor zelf (in een kolom mag dat ook). */
export function voegHierToe(editor: Editor, inhoud: JSONContent): void {
  const { $from } = editor.state.selection;
  for (let d = $from.depth; d > 0; d--) {
    const ouder = $from.node(d).type.name;
    if (ouder === 'kolom' || ouder === 'tableCell') {
      editor.chain().focus().insertContentAt($from.after(d + 1), inhoud).run();
      return;
    }
  }
  voegBlokToe(editor, inhoud);
}
