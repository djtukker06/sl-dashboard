import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { isUuid, vereisTeamlidPagina } from '@/lib/auth/team';
import { TekenFout } from '@/lib/ondertekenen/fout';
import { documentDetail, klantKeuzes } from '@/lib/ondertekenen/repo';
import { DocumentEditor } from '@/components/ondertekenen/editor/DocumentEditor';
import { NietIngericht } from '@/components/ondertekenen/NietIngericht';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Concept bewerken · Studio Levant' };

export default async function BewerkenPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const lid = await vereisTeamlidPagina(`/documenten/${id}/bewerken`);
  if (!isUuid(id)) notFound();
  let doc, klanten;
  try {
    [doc, klanten] = await Promise.all([documentDetail(lid, id), klantKeuzes(lid)]);
  } catch (e) {
    if (e instanceof TekenFout && e.code === 'niet_ingericht') return <NietIngericht />;
    if (e instanceof TekenFout && e.status === 404) notFound();
    throw e;
  }
  if (doc.status !== 'concept') redirect(`/documenten/${id}`);
  const { titel, koptekst, doc: tekst } = doc.inhoud;
  return (
    <DocumentEditor
      bron={{
        soort: 'document',
        id: doc.id,
        updatedAt: doc.updatedAt,
        sjabloon: doc.sjabloon,
        opzet: { titel, koptekst, doc: tekst },
        velden: doc.velden,
        klantId: doc.klant?.id ?? '',
        klanten,
        sjablonen: []
      }}
    />
  );
}
