import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { vereisTeamlidPagina } from '@/lib/auth/team';
import { TekenFout } from '@/lib/ondertekenen/fout';
import { haalSjabloon } from '@/lib/ondertekenen/sjabloon-repo';
import { DocumentEditor } from '@/components/ondertekenen/editor/DocumentEditor';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Sjabloon bewerken · Studio Levant' };

export default async function SjabloonPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const lid = await vereisTeamlidPagina(`/documenten/sjablonen/${encodeURIComponent(id)}`);
  let sjabloon;
  try {
    sjabloon = await haalSjabloon(lid, id);
  } catch (e) {
    if (e instanceof TekenFout && e.status === 404) notFound();
    throw e;
  }
  return <DocumentEditor bron={{ soort: 'sjabloon', sjabloon }} />;
}
