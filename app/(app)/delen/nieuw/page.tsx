import type { Metadata } from 'next';
import { vereisTeamlidPagina } from '@/lib/auth/team';
import { deelUrl } from '@/lib/auth/site';
import { ModuleKop } from '@/components/shell/ModuleKop';
import { NieuweDeling } from '@/components/delen/NieuweDeling';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Nieuwe deellink · Studio Levant' };

export default async function NieuweDelingPage() {
  await vereisTeamlidPagina('/delen/nieuw');
  return (
    <>
      <ModuleKop label="Delen" titel="Nieuwe deellink" />
      <div className="sl-inhoud dl">
        <NieuweDeling basis={deelUrl()} />
      </div>
    </>
  );
}
