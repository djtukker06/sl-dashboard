'use client';

import { NodeViewContent, NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { Details, DetailsContent, DetailsSummary } from '@tiptap/extension-details';
import { TableKit } from '@tiptap/extension-table';
import { weergaveTitel, type Kleur } from '@/lib/notities/kern';
import { Markering, Notitielink, Tekstkleur, Uitgelicht } from '@/lib/notities/schema';
import { KleurRij, Pop } from './Bouwstenen';
import { DocIcoon } from './DocIcoon';
import { useScratchpad } from './ScratchpadContext';

// Hoe de eigen blokken van de Scratchpad eruitzien (het schema staat in lib/notities/schema.ts).

const ICONEN = ['💡', '🎯', '❓', '⚠️', '✅', '📌', '📝', '🔥', '⭐', '💬', '📅', '💰'];

function UitgelichtBlok({ node, updateAttributes, editor }: NodeViewProps) {
  const { kleur, emoji } = node.attrs as { kleur: Kleur; emoji: string };
  return (
    <NodeViewWrapper className="sp-uitgelicht" data-kleur={kleur}>
      <div contentEditable={false}>
        <Pop label="Icoon en kleur" klasse="sp-uitgelicht-icoon" popKlasse="sp-pop-links" knop={emoji}>
          {(sluit) => (
            <div className="sp-uitgelicht-keuze">
              <div className="sp-emoji-raster">
                {ICONEN.map((e) => (
                  <button
                    key={e}
                    type="button"
                    className={`sp-emoji-optie${e === emoji ? ' is-aan' : ''}`}
                    aria-label={`Icoon ${e}`}
                    onClick={() => {
                      updateAttributes({ emoji: e });
                      sluit();
                      editor.commands.focus();
                    }}
                  >
                    {e}
                  </button>
                ))}
              </div>
              <KleurRij metGeen={false} waarde={kleur} onKies={(k) => updateAttributes({ kleur: k })} />
            </div>
          )}
        </Pop>
      </div>
      <NodeViewContent className="sp-uitgelicht-tekst" />
    </NodeViewWrapper>
  );
}

function NotitielinkChip({ node, selected }: NodeViewProps) {
  const { lijst, openNotitie } = useScratchpad();
  const { id, titel } = node.attrs as { id: string; titel: string };
  // De titel van nu; is de notitie weg (of privé van een ander), dan die van toen.
  const n = lijst.find((x) => x.id === id);
  return (
    <NodeViewWrapper as="span" className={`sp-notitielink${selected ? ' is-gekozen' : ''}${n ? '' : ' is-weg'}`}>
      <button type="button" contentEditable={false} disabled={!n} title={n ? 'Notitie openen' : 'Deze notitie is verwijderd of privé'} onClick={() => openNotitie(id)}>
        <span aria-hidden="true">{n?.emoji ?? <DocIcoon />}</span>
        {n ? weergaveTitel(n) : titel || 'Notitie'}
      </button>
    </NodeViewWrapper>
  );
}

export const EIGEN_BLOKKEN = [
  Tekstkleur,
  Markering,
  Uitgelicht.extend({ addNodeView: () => ReactNodeViewRenderer(UitgelichtBlok) }),
  Notitielink.extend({ addNodeView: () => ReactNodeViewRenderer(NotitielinkChip, { as: 'span', className: 'sp-notitielink-doos' }) }),
  // Open of dicht wordt niet bewaard (persist: false): openklappen is lezen, geen bewerken.
  Details.configure({
    persist: false,
    HTMLAttributes: { class: 'sp-uitklapblok' },
    renderToggleButton: ({ element, isOpen }) => {
      element.setAttribute('aria-label', isOpen ? 'Inklappen' : 'Uitklappen');
      element.setAttribute('aria-expanded', String(isOpen));
    }
  }),
  DetailsSummary,
  DetailsContent,
  TableKit.configure({ table: { resizable: true, cellMinWidth: 80, HTMLAttributes: { class: 'sp-tabel' } } })
];
