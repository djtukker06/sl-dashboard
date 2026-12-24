import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { isUuid, vereisTeamlidPagina } from '@/lib/auth/team';
import { TekenFout } from '@/lib/ondertekenen/fout';
import { mapVan } from '@/lib/ondertekenen/in-bestanden';
import { bestaandDocument } from '@/lib/ondertekenen/start';
import { DocumentEditor } from '@/components/ondertekenen/editor/DocumentEditor';
import { NietIngericht } from '@/components/ondertekenen/NietIngericht';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Document bewerken · Studio Levant' };

// Een document uit Bestanden bewerken. ?klant=<id> of ?project=<id>: daar kwam je vandaan.
export default async function BestandBewerkenPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ klant?: string; project?: string }> }) {
  const { id } = await params;
  const lid = await vereisTeamlidPagina(`/bestanden/document/${id}`);
  const sp = await searchParams;
  if (!isUuid(id)) notFound();
  let doc, map;
  try {
    [doc, map] = await Promise.all([bestaandDocument(lid, id), mapVan(lid, id)]);
  } catch (e) {
    if (e instanceof TekenFout && e.code === 'niet_ingericht') return <NietIngericht />;
    if (e instanceof TekenFout && e.status === 404) notFound();
    throw e;
  }
  // Verstuurd ter ondertekening, of nooit in Bestanden gemaakt: dan hoort het bij E-sign.
  if (doc.detail.status !== 'concept' || !map) redirect(`/documenten/${id}`);
  const terug = isUuid(sp.klant) ? `/klanten/${sp.klant}` : isUuid(sp.project) ? `/projecten/${sp.project}` : `/bestanden?map=${encodeURIComponent(map)}`;
  return <DocumentEditor bron={{ ...doc.start, bestanden: { plek: { map }, terug } }} />;
}
