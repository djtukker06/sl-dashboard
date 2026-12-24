'use client';

import { NodeViewWrapper, useEditorState, type ReactNodeViewProps } from '@tiptap/react';
import { hoofdkoppen } from '@/lib/ondertekenen/doc';
import type { Knoop } from '@/lib/ondertekenen/model';
import { veldLabel } from '@/lib/ondertekenen/velden';
import { useOmgeving } from './waarden';

/** Een invulveld in de tekst: toont de waarde uit het zijpaneel; een klik brengt je erheen. */
export function VeldKnoop({ node, selected }: ReactNodeViewProps) {
  const { waarde, kiesVeld } = useOmgeving();
  const id = node.attrs.id as string;
  const w = waarde(id);
  return (
    <NodeViewWrapper
      as="span"
      className={`de-veld${w ? '' : ' is-leeg'}${selected ? ' is-gekozen' : ''}`}
      title={`${veldLabel(id)}: aanpassen in het zijpaneel`}
      onDoubleClick={() => kiesVeld(id)}
      onClick={() => !w && kiesVeld(id)}
    >
      {w || veldLabel(id)}
    </NodeViewWrapper>
  );
}

/** De inhoudsopgave, altijd gelijk aan de koppen in de tekst. */
export function OpgaveKnoop({ editor, selected }: ReactNodeViewProps) {
  const { waarde, paginas } = useOmgeving();
  const regels = useEditorState({
    editor,
    selector: ({ editor: e }) => hoofdkoppen(e.getJSON() as Knoop, (k) => (k.type === 'text' ? (k.text ?? '') : k.type === 'veld' ? `{${k.attrs?.id}}` : ' ')).opgave
  });
  const vul = (t: string) => t.replace(/\{([a-z]+)\}/g, (_h, id: string) => waarde(id) || veldLabel(id));
  return (
    <NodeViewWrapper className={`ok-opgave${selected ? ' de-gekozen' : ''}`} contentEditable={false} title="Volgt vanzelf de koppen (Kop 1).">
      {regels.length === 0 ? (
        <p className="ok-st-klein">Hier komt de inhoudsopgave, zodra er hierna een Kop 1 staat.</p>
      ) : (
        regels.map((r) => (
          <a key={r.id}>
            <span className="ok-opgave-nr">{r.nummer ?? ''}</span>
            <span>{vul(r.tekst) || 'Kop zonder tekst'}</span>
            {/* kop-1 is de eerste hoofdkop van het document. */}
            <span className="ok-opgave-pg">{paginas[Number(r.id.slice(4)) - 1] ?? ''}</span>
          </a>
        ))
      )}
    </NodeViewWrapper>
  );
}

/** De plek waar de ontvanger tekent. Invullen gebeurt op de ondertekenpagina. */
export function OndertekeningKnoop({ selected }: ReactNodeViewProps) {
  const bedrijf = useOmgeving().waarde('bedrijfsnaam');
  const lijn = <span className="ok-lijntje" />;
  return (
    <NodeViewWrapper className={`ok-teken${selected ? ' de-gekozen' : ''}`} contentEditable={false} title="De ontvanger vult dit in bij het ondertekenen">
      <h2>Ondertekening</h2>
      <p className="ok-st-label">NAMENS OPDRACHTGEVER</p>
      <div className="ok-teken-vak">
        <dl>
          <div>
            <dt>Naam</dt>
            <dd>{lijn}</dd>
          </div>
          <div>
            <dt>Bedrijfsnaam</dt>
            <dd>{bedrijf ? <strong>{bedrijf}</strong> : lijn}</dd>
          </div>
          <div>
            <dt>Datum</dt>
            <dd>{lijn}</dd>
          </div>
        </dl>
        <div>
          <span className="ok-teken-label">Handtekening</span>
          <div className="ok-inktvak" />
        </div>
      </div>
    </NodeViewWrapper>
  );
}
