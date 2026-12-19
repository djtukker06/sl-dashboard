import type { Metadata } from 'next';
import Link from 'next/link';
import { vereisTeamlidPagina } from '@/lib/auth/team';
import { DeelFout } from '@/lib/delen/kern';
import { deelLijst } from '@/lib/delen/repo';
import { ModuleKop } from '@/components/shell/ModuleKop';
import { DeelLijst } from '@/components/delen/DeelLijst';
import { DelenNietIngericht } from '@/components/delen/NietIngericht';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Wachtwoorden delen · Studio Levant' };

// Wachtwoorden delen: alle deellinks van het team, nieuwste eerst. Alleen namen en status; de
// inhoud is versleuteld en voor het team zelf niet meer te lezen.
export default async function DelenPage() {
  const lid = await vereisTeamlidPagina('/delen');
  let links;
  try {
    links = await deelLijst(lid);
  } catch (e) {
    if (e instanceof DeelFout && e.code === 'niet_ingericht') return <DelenNietIngericht />;
    throw e;
  }
  return (
    <>
      <ModuleKop label="Delen" titel="Wachtwoorden delen">
        <Link href="/delen/nieuw" className="db-knop db-knop-primair">
          Nieuwe deellink
        </Link>
      </ModuleKop>
      <div className="sl-inhoud dl">
        <DeelLijst links={links} />
      </div>
    </>
  );
}
