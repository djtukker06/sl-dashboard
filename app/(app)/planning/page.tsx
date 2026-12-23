import type { Metadata } from 'next';
import { vereisTeamlidPagina } from '@/lib/auth/team';
import { bronVan } from '@/lib/agenda/api';
import { vandaag as vandaagNL } from '@/lib/agenda/datum';
import { isUuid } from '@/lib/planning/kern';
import { isPlanningNietIngericht, planningScherm, type PlanningScherm } from '@/lib/planning/repo';
import { CrmNietIngericht } from '@/components/crm/CrmKop';
import { CrmProviders } from '@/components/crm/CrmProviders';
import { PlanningApp } from '@/components/planning/PlanningApp';
import { ModuleKop } from '@/components/shell/ModuleKop';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Planning · Studio Levant' };

// Strokenplanning (migratie 0053): elk project een rij, stroken en mijlpalen over de weken. De
// eerste stand komt van de server; daarna werkt het scherm via /api/planning. RLS: het team.
//   ?project=<id>   opent dat project (ook als het nog niet ingepland is)
//   ?strook=<id>    opent die strook
export default async function PlanningPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const lid = await vereisTeamlidPagina('/planning');
  if (lid.overgang) return <CrmNietIngericht actief="projecten" />;
  const sp = await searchParams;

  let start: PlanningScherm;
  try {
    start = await planningScherm(bronVan(lid));
  } catch (e) {
    if (!isPlanningNietIngericht(e)) throw e;
    return (
      <>
        <ModuleKop label="Strokenplanning" titel="Planning" />
        <div className="kp">
          <div className="db-melding db-melding-setup">
            <p className="db-melding-titel">Planning nog niet ingericht</p>
            <p className="db-melding-tekst">
              Deze pagina werkt zodra migratie 0053 is uitgevoerd. Voer in Supabase (SQL Editor) <code>supabase/UITVOEREN_0053.sql</code> uit en ververs daarna deze pagina.
            </p>
          </div>
        </div>
      </>
    );
  }

  return (
    <CrmProviders>
      <PlanningApp start={start} vandaag={vandaagNL()} openProject={isUuid(sp.project) ? sp.project : null} openStrook={isUuid(sp.strook) ? sp.strook : null} />
    </CrmProviders>
  );
}
