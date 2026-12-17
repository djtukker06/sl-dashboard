import type { Inhoud } from '@/lib/ondertekenen/model';
import { DOCUMENT_CSS, documentHtml, type Ondertekening } from '@/lib/ondertekenen/weergave';

/** Het document op wit papier, met precies dezelfde opmaak als de PDF. De HTML komt volledig
 *  uit documentHtml(), dat elke waarde zelf escapet. `beeldPad` = waar de screenshots staan. */
export function Papier({ inhoud, beeldPad, ondertekening = null, concept = false }: { inhoud: Inhoud; beeldPad: string; ondertekening?: Ondertekening | null; concept?: boolean }) {
  return (
    <div className="dc-papier">
      <style>{DOCUMENT_CSS}</style>
      <div dangerouslySetInnerHTML={{ __html: documentHtml(inhoud, { beeld: (naam) => `${beeldPad}/${naam}`, ondertekening, concept }) }} />
    </div>
  );
}
