'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { koptekstVan } from '@/lib/ondertekenen/kern';
import type { Inhoud } from '@/lib/ondertekenen/model';
import { DOCUMENT_CSS, documentHtml, type Ondertekening } from '@/lib/ondertekenen/weergave';
import { plaatsInHtml, VELLEN_CSS, volgBreedte, volgVellen, type Vel } from './vellen';
import { VellenLaag } from './VellenLaag';

/** Het document op wit papier, met precies dezelfde opmaak en dezelfde vellen als de PDF. De
 *  HTML komt volledig uit documentHtml(), dat elke waarde zelf escapet. `beeldPad` = waar de
 *  screenshots staan. Is de indeling van de editor bewaard, dan staan er letterlijk dezelfde
 *  vellen als in de PDF; anders (een ouder document) meet dit onderdeel ze zelf. */
export function Papier({ inhoud, beeldPad, ondertekening = null, concept = false }: { inhoud: Inhoud; beeldPad: string; ondertekening?: Ondertekening | null; concept?: boolean }) {
  const papier = useRef<HTMLDivElement>(null);
  const [vellen, setVellen] = useState<Vel[] | null>(null);
  const [breed, setBreed] = useState(false);
  const bladen = breed && Boolean(inhoud.indeling);
  const koptekst = koptekstVan(inhoud);
  const html = useMemo(
    () => documentHtml(inhoud, { beeld: (naam) => `${beeldPad}/${naam}`, ondertekening, concept, vel: bladen ? { koptekst, voet: 'Studio Levant', beeldmerk: '/brand/document/beeldmerk.png' } : undefined }),
    [inhoud, beeldPad, ondertekening, concept, bladen, koptekst]
  );

  useEffect(() => {
    const blad = papier.current?.querySelector<HTMLElement>('.ok-blad');
    if (!papier.current || !blad) return;
    if (inhoud.indeling) return volgBreedte(papier.current, setBreed);
    return volgVellen(papier.current, blad, (b) => plaatsInHtml(blad, b), setVellen).stop;
  }, [html, inhoud.indeling]);

  return (
    <div className={`dc-papier${bladen ? ' is-a4 is-bladen' : ''}`} ref={papier}>
      <style>{DOCUMENT_CSS + VELLEN_CSS}</style>
      <div dangerouslySetInnerHTML={{ __html: html }} />
      <VellenLaag vellen={vellen} koptekst={koptekst} />
    </div>
  );
}
