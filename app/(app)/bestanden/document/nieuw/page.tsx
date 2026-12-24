import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { isUuid, vereisTeamlidPagina } from '@/lib/auth/team';
import { isDriveId } from '@/lib/drive/kern';
import { driveStatus } from '@/lib/drive/koppeling';
import { TekenFout } from '@/lib/ondertekenen/fout';
import { bestandenKlaar } from '@/lib/ondertekenen/in-bestanden';
import type { Plek } from '@/lib/ondertekenen/model';
import { nieuwDocument } from '@/lib/ondertekenen/start';
import { DocumentEditor } from '@/components/ondertekenen/editor/DocumentEditor';
import { NietIngericht } from '@/components/ondertekenen/NietIngericht';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Nieuw document · Studio Levant' };

// Een nieuw document in Bestanden, met dezelfde editor en sjablonen als E-sign.
//   ?map=<drive-id>  de map waarin het komt
//   ?klant=<id>      de map van die klant (en zijn gegevens alvast ingevuld)
//   ?project=<id>    de map van dat project (en de gegevens van de klant)
//   ?sjabloon=<id>   een ander sjabloon dan het standaardsjabloon
export default async function NieuwInBestandenPage({ searchParams }: { searchParams: Promise<{ map?: string; klant?: string; project?: string; sjabloon?: string }> }) {
  const lid = await vereisTeamlidPagina('/bestanden');
  const sp = await searchParams;
  const plek: Plek | null = isUuid(sp.klant) ? { klant: sp.klant } : isUuid(sp.project) ? { project: sp.project } : isDriveId(sp.map) ? { map: sp.map } : null;
  // Zonder map of zonder Drive: Bestanden zelf legt uit wat er moet gebeuren.
  if (!plek || !(await driveStatus(lid)).gekoppeld) redirect('/bestanden');
  if (!(await bestandenKlaar(lid))) return <NietIngericht bestanden />;
  let start;
  try {
    let klant = 'klant' in plek ? plek.klant : null;
    if ('project' in plek) klant = ((await lid.sb.from('projects').select('client_id').eq('id', plek.project).maybeSingle()).data as { client_id: string | null } | null)?.client_id ?? null;
    start = await nieuwDocument(lid, { klant, sjabloon: sp.sjabloon });
  } catch (e) {
    if (e instanceof TekenFout && e.code === 'niet_ingericht') return <NietIngericht />;
    throw e;
  }
  const terug = 'klant' in plek ? `/klanten/${plek.klant}` : 'project' in plek ? `/projecten/${plek.project}` : `/bestanden?map=${encodeURIComponent(plek.map)}`;
  return <DocumentEditor key={start.sjabloon} bron={{ ...start, bestanden: { plek, terug } }} />;
}
