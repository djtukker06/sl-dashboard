'use client';

import { useState } from 'react';
import { useScratchpad, type Sleep } from './ScratchpadContext';

export type Plek = 'voor' | 'in' | 'na';

/** Eigenschappen voor iets dat je kunt slepen. */
export function useSleepbaar(wat: () => Sleep, titel: string) {
  const { setSleep } = useScratchpad();
  return {
    draggable: true,
    onDragStart: (e: React.DragEvent) => {
      e.stopPropagation();
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', titel);
      const s = wat();
      // Na deze tik: Chrome breekt het slepen af als de pagina er tijdens dragstart door verandert.
      setTimeout(() => setSleep(s), 0);
    },
    onDragEnd: () => setSleep(null)
  };
}

/**
 * Een plek waar je iets kunt loslaten. `mag` zegt of en waar (vóór, in of na dit element, `deel` is
 * hoe ver de muis van boven is, 0–1); `laat` voert het uit.
 */
export function useDoel(mag: (s: Sleep, deel: number) => Plek | null, laat: (s: Sleep, plek: Plek) => void) {
  const { sleep, setSleep } = useScratchpad();
  const [plek, setPlek] = useState<Plek | null>(null);
  const waar = (e: React.DragEvent): Plek | null => {
    if (!sleep) return null;
    const r = e.currentTarget.getBoundingClientRect();
    return mag(sleep, (e.clientY - r.top) / Math.max(1, r.height));
  };
  return {
    plek: sleep ? plek : null,
    props: {
      onDragOver: (e: React.DragEvent) => {
        const p = waar(e);
        if (p !== plek) setPlek(p);
        if (!p) return;
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = 'move';
      },
      onDragLeave: (e: React.DragEvent) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setPlek(null);
      },
      onDrop: (e: React.DragEvent) => {
        const p = waar(e);
        setPlek(null);
        if (!p || !sleep) return;
        e.preventDefault();
        e.stopPropagation();
        const s = sleep;
        setSleep(null);
        laat(s, p);
      }
    }
  };
}
