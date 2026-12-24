'use client';

import { useRef, useState } from 'react';
import { NodeViewWrapper, type ReactNodeViewProps } from '@tiptap/react';
import type { Markering } from '@/lib/ondertekenen/model';
import { Kies } from '@/components/Kies';
import { beeldUrl, uploadBeeld } from './beeld-upload';
import { useOmgeving } from './waarden';

type Attrs = { naam: string | null; alt: string; hint: string; breedte: number; staand: boolean; markeringen: Markering[] };

/** Een screenshot. Leeg: klik, sleep of plak er een in. Gevuld: omcirkel de punten; de nummers
 *  horen bij de oranje bolletjes in de tekst. */
export function BeeldKnoop({ node, selected, updateAttributes, deleteNode, editor }: ReactNodeViewProps) {
  const { meld } = useOmgeving();
  const a = node.attrs as Attrs;
  const kiezer = useRef<HTMLInputElement>(null);
  const vak = useRef<HTMLDivElement>(null);
  const begin = useRef<{ x: number; y: number } | null>(null);
  const [bezig, setBezig] = useState(false);
  const [boven, setBoven] = useState(false);
  const [markeren, setMarkeren] = useState(false);
  const [nieuw, setNieuw] = useState<Markering | null>(null);

  async function plaats(f: File | undefined) {
    if (!f || bezig) return;
    setBezig(true);
    try {
      const naam = await uploadBeeld(f);
      if (!editor.isDestroyed) updateAttributes({ naam, markeringen: [] });
    } catch (e) {
      meld(e instanceof Error ? e.message : 'De afbeelding kon niet worden opgeslagen.');
    } finally {
      setBezig(false);
    }
  }

  const invoer = (
    <input
      ref={kiezer}
      type="file"
      accept="image/png,image/jpeg,image/webp"
      hidden
      onChange={(e) => {
        const f = e.currentTarget.files?.[0];
        e.currentTarget.value = '';
        void plaats(f);
      }}
    />
  );
  const sleep = {
    onDragOver: (e: React.DragEvent) => {
      if (!e.dataTransfer.types.includes('Files')) return;
      e.preventDefault();
      setBoven(true);
    },
    onDragLeave: () => setBoven(false),
    onDrop: (e: React.DragEvent) => {
      setBoven(false);
      if (!e.dataTransfer.files.length) return;
      e.preventDefault();
      e.stopPropagation();
      void plaats(e.dataTransfer.files[0]);
    }
  };

  if (!a.naam) {
    return (
      <NodeViewWrapper className={`ok-beeld ok-beeld-leeg${a.staand ? ' is-staand' : ''}${boven ? ' de-boven' : ''}${selected ? ' de-gekozen' : ''}`} contentEditable={false} {...sleep}>
        {invoer}
        <strong>{bezig ? 'Uploaden…' : 'Screenshot'}</strong>
        {a.hint && <span>{a.hint}</span>}
        <div className="de-beeld-acties">
          <button type="button" disabled={bezig} onClick={() => kiezer.current?.click()}>
            Afbeelding kiezen
          </button>
          <button type="button" disabled={bezig} onClick={deleteNode}>
            Verwijderen
          </button>
        </div>
        <span>Of sleep hem hierheen, of klik op dit vak en plak.</span>
      </NodeViewWrapper>
    );
  }

  const punt = (e: React.PointerEvent) => {
    const r = vak.current!.getBoundingClientRect();
    const pct = (n: number) => Math.round(Math.min(100, Math.max(0, n)) * 10) / 10;
    return { x: pct(((e.clientX - r.left) / r.width) * 100), y: pct(((e.clientY - r.top) / r.height) * 100) };
  };
  const tussen = (p: { x: number; y: number }, q: { x: number; y: number }): Markering => ({ x: Math.min(p.x, q.x), y: Math.min(p.y, q.y), w: Math.abs(p.x - q.x), h: Math.abs(p.y - q.y) });

  return (
    <NodeViewWrapper className={`ok-beeld${selected || markeren ? ' de-gekozen' : ''}`} style={{ width: `${a.breedte}%` }} contentEditable={false} {...sleep}>
      {invoer}
      <div className="de-beeld-balk" role="toolbar" aria-label="Screenshot">
        <button type="button" aria-pressed={markeren} className={markeren ? 'is-aan' : ''} onClick={() => setMarkeren((m) => !m)}>
          {markeren ? 'Klaar met omcirkelen' : 'Omcirkelen'}
        </button>
        <label>
          Breedte
          <Kies houdFocus aria-label="Breedte" value={a.breedte} onChange={(e) => updateAttributes({ breedte: Number(e.target.value) })}>
            {[...new Set([40, 50, 60, 75, 100, a.breedte])]
              .sort((x, y) => x - y)
              .map((b) => (
                <option key={b} value={b}>
                  {b}%
                </option>
              ))}
          </Kies>
        </label>
        <button type="button" disabled={bezig} onClick={() => kiezer.current?.click()}>
          {bezig ? 'Uploaden…' : 'Vervangen'}
        </button>
        <button type="button" onClick={deleteNode}>
          Verwijderen
        </button>
      </div>
      <div
        ref={vak}
        className={`de-beeld-vak${markeren ? ' is-markeren' : ''}`}
        onPointerDown={(e) => {
          if (!markeren || e.button !== 0) return;
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          begin.current = punt(e);
        }}
        onPointerMove={(e) => begin.current && setNieuw(tussen(begin.current, punt(e)))}
        onPointerUp={(e) => {
          if (!begin.current) return;
          const m = tussen(begin.current, punt(e));
          begin.current = null;
          setNieuw(null);
          if (m.w > 1.5 && m.h > 1.5) updateAttributes({ markeringen: [...a.markeringen, m].slice(0, 20) });
        }}
        onPointerCancel={() => {
          begin.current = null;
          setNieuw(null);
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={beeldUrl(a.naam)} alt={a.alt} draggable={false} />
        {[...a.markeringen, ...(nieuw ? [nieuw] : [])].map((m, i) => (
          <span key={i} className="ok-merk" style={{ left: `${m.x}%`, top: `${m.y}%`, width: `${m.w}%`, height: `${m.h}%` }}>
            {markeren && i < a.markeringen.length ? (
              <button
                type="button"
                className="de-merk-weg"
                aria-label={`Markering ${i + 1} verwijderen`}
                title="Verwijderen"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => updateAttributes({ markeringen: a.markeringen.filter((_, j) => j !== i) })}
              >
                {i + 1}
              </button>
            ) : (
              <b>{i + 1}</b>
            )}
          </span>
        ))}
      </div>
      {markeren && <p className="de-beeld-hulp">Sleep een cirkel om een punt. Klik op een nummer om hem weg te halen.</p>}
    </NodeViewWrapper>
  );
}
