// De eigen bouwstenen van de Scratchpad-editor (naast de standaard van Tiptap): tekstkleur,
// markering, uitgelicht blok en een verwijzing naar een andere notitie. Zonder weergave (die
// zit in components/notities/Knopen.tsx), zodat scripts/test-notities.mjs hetzelfde schema laadt:
// wat kern.ts doorlaat moet de editor kunnen openen, anders zou hij de inhoud weggooien.
import { Mark, mergeAttributes, Node } from '@tiptap/core';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    slKleur: {
      /** Tekstkleur of markering op de selectie; null haalt hem weg. */
      zetKleur: (mark: 'tekstkleur' | 'markering', kleur: string | null) => ReturnType;
    };
    uitgelicht: {
      wisselUitgelicht: () => ReturnType;
    };
  }
}

const kleurAttr = (standaard: string | null) => ({
  kleur: {
    default: standaard,
    parseHTML: (el: HTMLElement) => el.getAttribute('data-kleur') ?? standaard,
    renderHTML: (a: Record<string, unknown>) => (a.kleur ? { 'data-kleur': String(a.kleur) } : {})
  }
});

export const Tekstkleur = Mark.create({
  name: 'tekstkleur',
  addAttributes: () => kleurAttr(null),
  parseHTML: () => [{ tag: 'span.sp-tk[data-kleur]' }],
  renderHTML: ({ HTMLAttributes }) => ['span', mergeAttributes(HTMLAttributes, { class: 'sp-tk' }), 0],
  addCommands() {
    return {
      zetKleur:
        (mark, kleur) =>
        ({ commands }) =>
          kleur ? commands.setMark(mark, { kleur }) : commands.unsetMark(mark)
    };
  }
});

export const Markering = Mark.create({
  name: 'markering',
  addAttributes: () => kleurAttr('geel'),
  parseHTML: () => [{ tag: 'mark' }],
  renderHTML: ({ HTMLAttributes }) => ['mark', mergeAttributes(HTMLAttributes, { class: 'sp-mk' }), 0]
});

export const Uitgelicht = Node.create({
  name: 'uitgelicht',
  group: 'block',
  content: 'block+',
  defining: true,
  addAttributes: () => ({
    ...kleurAttr('grijs'),
    emoji: { default: '💡', parseHTML: (el: HTMLElement) => el.getAttribute('data-emoji') ?? '💡', renderHTML: (a: Record<string, unknown>) => ({ 'data-emoji': String(a.emoji) }) }
  }),
  parseHTML: () => [{ tag: 'div[data-uitgelicht]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-uitgelicht': '' }), 0],
  addCommands() {
    return {
      wisselUitgelicht:
        () =>
        ({ commands }) =>
          commands.toggleWrap('uitgelicht')
    };
  },
  addKeyboardShortcuts() {
    return {
      // Backspace aan het begin van het eerste blok: het blok wordt weer gewone tekst.
      Backspace: ({ editor }) => {
        const { empty, $from } = editor.state.selection;
        if (!empty || $from.parentOffset !== 0 || $from.depth < 2) return false;
        const vak = $from.node($from.depth - 1);
        if (vak.type.name !== 'uitgelicht' || $from.index($from.depth - 1) !== 0) return false;
        return editor.commands.lift('uitgelicht');
      },
      // Enter op een lege laatste regel: eruit, verder onder het blok.
      Enter: ({ editor }) => {
        const { empty, $from } = editor.state.selection;
        if (!empty || $from.depth < 2 || $from.parent.type.name !== 'paragraph' || $from.parent.content.size) return false;
        const vak = $from.node($from.depth - 1);
        if (vak.type.name !== 'uitgelicht' || vak.childCount < 2 || $from.index($from.depth - 1) !== vak.childCount - 1) return false;
        return editor.commands.liftEmptyBlock();
      }
    };
  }
});

export const Notitielink = Node.create({
  name: 'notitielink',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  addAttributes: () => ({
    id: { default: null, parseHTML: (el: HTMLElement) => el.getAttribute('data-id'), renderHTML: (a: Record<string, unknown>) => ({ 'data-id': String(a.id) }) },
    titel: { default: '', parseHTML: (el: HTMLElement) => el.textContent ?? '', renderHTML: () => ({}) }
  }),
  parseHTML: () => [{ tag: 'span[data-notitielink]' }],
  renderHTML: ({ node, HTMLAttributes }) => ['span', mergeAttributes(HTMLAttributes, { 'data-notitielink': '' }), String(node.attrs.titel || 'Notitie')],
  renderText: ({ node }) => String(node.attrs.titel || 'Notitie')
});
