import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { isUuid, vereisTeamlidPagina } from '@/lib/auth/team';
import { TekenFout } from '@/lib/ondertekenen/fout';
import { afzenders, documentDetail, sleutelAanwezig } from '@/lib/ondertekenen/repo';
import { DocumentInhoud } from '@/components/ondertekenen/DocumentInhoud';
import { NietIngericht } from '@/components/ondertekenen/NietIngericht';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Document · Studio Levant' };

//   ?versturen=1   opent meteen de verstuurdialoog (vanuit het formulier)
export default async function DocumentPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ versturen?: string }> }) {
  const { id } = await params;
  const lid = await vereisTeamlidPagina(`/documenten/${id}`);
  if (!isUuid(id)) notFound();
  let doc, inboxen;
  try {
    [doc, inboxen] = await Promise.all([documentDetail(lid, id), afzenders(lid)]);
  } catch (e) {
    if (e instanceof TekenFout && e.code === 'niet_ingericht') return <NietIngericht />;
    if (e instanceof TekenFout && e.status === 404) notFound();
    throw e;
  }
  return (
    <DocumentInhoud
      key={doc.status}
      doc={doc}
      afzenders={inboxen}
      sleutel={sleutelAanwezig()}
      startVersturen={(await searchParams).versturen === '1'}
    />
  );
}
