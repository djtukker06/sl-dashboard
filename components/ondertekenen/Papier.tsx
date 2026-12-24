'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { koptekstVan } from '@/lib/ondertekenen/kern';
import type { Inhoud } from '@/lib/ondertekenen/model';
import { DOCUMENT_CSS, documentHtml, type Ondertekening } from '@/lib/ondertekenen/weergave';
import { plaatsInHtml, VELLEN_CSS, volgVellen, type Vel } from './vellen';
import { VellenLaag } from './VellenLaag';

/** Het document op wit papier, met precies dezelfde opmaak en dezelfde vellen als de PDF. De
 *  HTML komt volledig uit documentHtml(), dat elke waarde zelf escapet. `beeldPad` = waar de
 *  screenshots staan. */
export function Papier({ inhoud, beeldPad, ondertekening = null, concept = false }: { inhoud: Inhoud; beeldPad: string; ondertekening?: Ondertekening | null; concept?: boolean }) {
  const papier = useRef<HTMLDivElement>(null);
  const [vellen, setVellen] = useState<Vel[] | null>(null);
  const html = useMemo(() => documentHtml(inhoud, { beeld: (naam) => `${beeldPad}/${naam}`, ondertekening, concept }), [inhoud, beeldPad, ondertekening, concept]);

  useEffect(() => {
    const blad = papier.current?.querySelector<HTMLElement>('.ok-blad');
    if (!papier.current || !blad) return;
    return volgVellen(papier.current, blad, (b) => plaatsInHtml(blad, b), setVellen).stop;
  }, [html]);

  return (
    <div className="dc-papier" ref={papier}>
      <style>{DOCUMENT_CSS + VELLEN_CSS}</style>
      <div dangerouslySetInnerHTML={{ __html: html }} />
      <VellenLaag vellen={vellen} koptekst={koptekstVan(inhoud)} />
    </div>
  );
}
