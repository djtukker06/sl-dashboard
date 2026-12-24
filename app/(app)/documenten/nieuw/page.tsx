import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { vereisTeamlidPagina } from '@/lib/auth/team';
import { TekenFout } from '@/lib/ondertekenen/fout';
import { nieuwDocument } from '@/lib/ondertekenen/start';
import { DocumentEditor } from '@/components/ondertekenen/editor/DocumentEditor';
import { NietIngericht } from '@/components/ondertekenen/NietIngericht';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Nieuw document · Studio Levant' };

// Een nieuw document begint altijd met het standaardsjabloon (website analyse), tenzij:
//   ?sjabloon=<id>  een ander sjabloon
//   ?kopie=<id>     een bestaand document als begin (datum: vandaag)
//   ?klant=<id>     de gegevens van die klant alvast ingevuld
export default async function NieuwDocumentPage({ searchParams }: { searchParams: Promise<{ kopie?: string; klant?: string; sjabloon?: string }> }) {
  const lid = await vereisTeamlidPagina('/documenten/nieuw');
  const sp = await searchParams;
  let start;
  try {
    start = await nieuwDocument(lid, sp);
  } catch (e) {
    if (e instanceof TekenFout && e.code === 'niet_ingericht') return <NietIngericht />;
    if (e instanceof TekenFout && e.status === 404) notFound();
    throw e;
  }
  return <DocumentEditor key={`${start.sjabloon}-${sp.kopie ?? ''}`} bron={start} />;
}
