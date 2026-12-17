import type { Metadata } from 'next';
import Link from 'next/link';
import { vereisTeamlidPagina } from '@/lib/auth/team';
import { TekenFout } from '@/lib/ondertekenen/fout';
import { documentenLijst, sleutelAanwezig } from '@/lib/ondertekenen/repo';
import { ModuleKop } from '@/components/shell/ModuleKop';
import { DocumentenLijst } from '@/components/ondertekenen/DocumentenLijst';
import { GeenSleutel, NietIngericht } from '@/components/ondertekenen/NietIngericht';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Documenten · Studio Levant' };

// E-sign: alle documenten van het team, nieuwste eerst.
export default async function DocumentenPage() {
  const lid = await vereisTeamlidPagina('/documenten');
  let documenten;
  try {
    documenten = await documentenLijst(lid);
  } catch (e) {
    if (e instanceof TekenFout && e.code === 'niet_ingericht') return <NietIngericht />;
    throw e;
  }
  return (
    <>
      <ModuleKop label="E-sign" titel="Documenten">
        <Link href="/documenten/sjablonen" className="db-knop">
          Sjablonen
        </Link>
        <Link href="/documenten/nieuw" className="db-knop db-knop-primair">
          Nieuw document
        </Link>
      </ModuleKop>
      <div className="sl-inhoud dc">
        {!sleutelAanwezig() && <GeenSleutel />}
        <DocumentenLijst documenten={documenten} />
      </div>
    </>
  );
}
