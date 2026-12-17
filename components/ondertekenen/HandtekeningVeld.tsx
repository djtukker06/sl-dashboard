'use client';

import { useEffect, useRef, useState } from 'react';
import { lijnPad } from '@/lib/ondertekenen/kern';

export interface Tekening {
  breedte: number;
  hoogte: number;
  lijnen: number[][];
}

/**
 * Tekenveld voor de handtekening (muis, vinger, pen). Bewaart alleen punten, geen afbeelding;
 * de server tekent er zelf de handtekening van. Getekend als SVG: scherp op elk scherm.
 */
export function HandtekeningVeld({ tekening, zet, fout }: { tekening: Tekening; zet: (t: Tekening) => void; fout: boolean }) {
  const vak = useRef<SVGSVGElement>(null);
  const actief = useRef<{ id: number; lijn: number[] } | null>(null);
  const [lopend, setLopend] = useState<number[] | null>(null);

  // Maat van het veld zolang er niets op staat (daarna schaalt de tekening mee via de viewBox).
  const leeg = tekening.lijnen.length === 0;
  useEffect(() => {
    const el = vak.current;
    if (!el || !leeg) return;
    const meet = () => {
      const r = el.getBoundingClientRect();
      const breedte = Math.min(2000, Math.max(100, Math.round(r.width)));
      const hoogte = Math.min(1200, Math.max(50, Math.round(r.height)));
      if (!actief.current && r.width && (breedte !== tekening.breedte || hoogte !== tekening.hoogte)) zet({ breedte, hoogte, lijnen: [] });
    };
    const ro = new ResizeObserver(meet);
    ro.observe(el);
    return () => ro.disconnect();
  }, [leeg, tekening.breedte, tekening.hoogte, zet]);

  function punt(e: { clientX: number; clientY: number }): [number, number] {
    const r = vak.current!.getBoundingClientRect();
    // Zelfde schaal en uitlijning als de viewBox (xMidYMid meet).
    const s = Math.min(r.width / tekening.breedte, r.height / tekening.hoogte);
    const x = (e.clientX - r.left - (r.width - tekening.breedte * s) / 2) / s;
    const y = (e.clientY - r.top - (r.height - tekening.hoogte * s) / 2) / s;
    const rond = (n: number, max: number) => Math.round(Math.min(max, Math.max(0, n)) * 10) / 10;
    return [rond(x, tekening.breedte), rond(y, tekening.hoogte)];
  }

  function voegToe(e: { clientX: number; clientY: number }) {
    const l = actief.current!.lijn;
    const [x, y] = punt(e);
    if (Math.hypot(x - l[l.length - 2], y - l[l.length - 1]) >= 1.5) l.push(x, y);
  }

  function klaar(e: React.PointerEvent) {
    if (actief.current?.id !== e.pointerId) return;
    const { lijn } = actief.current;
    actief.current = null;
    setLopend(null);
    zet({ ...tekening, lijnen: [...tekening.lijnen, lijn] });
  }

  return (
    <svg
      ref={vak}
      className={`ot-tekenvak${fout ? ' is-fout' : ''}`}
      viewBox={`0 0 ${tekening.breedte} ${tekening.hoogte}`}
      role="img"
      aria-label={leeg ? 'Tekenveld voor je handtekening, nog leeg' : 'Je handtekening'}
      onPointerDown={(e) => {
        if (actief.current || (e.pointerType === 'mouse' && e.button !== 0) || tekening.lijnen.length >= 190) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        actief.current = { id: e.pointerId, lijn: punt(e) };
        setLopend([...actief.current.lijn]);
      }}
      onPointerMove={(e) => {
        if (actief.current?.id !== e.pointerId) return;
        const samen = e.nativeEvent.getCoalescedEvents?.() ?? [];
        for (const p of samen.length ? samen : [e.nativeEvent]) voegToe(p);
        setLopend([...actief.current.lijn]);
      }}
      onPointerUp={klaar}
      onPointerCancel={klaar}
    >
      <line className="ot-lijn" x1={tekening.breedte * 0.06} x2={tekening.breedte * 0.94} y1={tekening.hoogte * 0.78} y2={tekening.hoogte * 0.78} />
      {[...tekening.lijnen, ...(lopend ? [lopend] : [])].map((l, i) => (
        <path key={i} d={lijnPad(l)} />
      ))}
    </svg>
  );
}
