import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { isUuid, vereisTeamlidPagina } from '@/lib/auth/team';
import { TekenFout } from '@/lib/ondertekenen/fout';
import { bestaandDocument } from '@/lib/ondertekenen/start';
import { DocumentEditor } from '@/components/ondertekenen/editor/DocumentEditor';
import { NietIngericht } from '@/components/ondertekenen/NietIngericht';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Concept bewerken · Studio Levant' };

export default async function BewerkenPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const lid = await vereisTeamlidPagina(`/documenten/${id}/bewerken`);
  if (!isUuid(id)) notFound();
  let doc;
  try {
    doc = await bestaandDocument(lid, id);
  } catch (e) {
    if (e instanceof TekenFout && e.code === 'niet_ingericht') return <NietIngericht />;
    if (e instanceof TekenFout && e.status === 404) notFound();
    throw e;
  }
  if (doc.detail.status !== 'concept') redirect(`/documenten/${id}`);
  return <DocumentEditor bron={doc.start} />;
}
