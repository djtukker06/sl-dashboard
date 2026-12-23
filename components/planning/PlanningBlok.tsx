import Link from 'next/link';
import type { Project } from '@/lib/agenda/types';
import { banen, dagNr, kortDag, lengteTekst, maandagNr, nrDag, periodeTekst, weekTekst, MAAND_KORT, type Rij, type Strook } from '@/lib/planning/kern';

/**
 * De planning van één of meer projecten als klein bord, op de project- en klantpagina. Alleen
 * kijken: een klik op een strook opent hem in de planning.
 */
export function PlanningBlok({ planning, projecten, vandaag }: { planning: { rijen: Rij[]; stroken: Strook[] }; projecten: Project[]; vandaag: string }) {
  const rijen = planning.rijen
    .map((r) => ({ rij: r, project: projecten.find((p) => p.id === r.projectId), stroken: planning.stroken.filter((s) => s.rijId === r.id) }))
    .filter((r) => r.stroken.length);
  const enkel = projecten.length === 1 ? projecten[0] : null;
  const naarPlanning = `/planning${enkel ? `?project=${enkel.id}` : ''}`;

  const alle = rijen.flatMap((r) => r.stroken);
  const nu = dagNr(vandaag);
  const deadlines = rijen.flatMap((r) => (r.project?.deadline ? [dagNr(r.project.deadline)] : []));
  const start = alle.length ? maandagNr(Math.min(...alle.map((s) => dagNr(s.van)))) : 0;
  const eind = Math.max(start + 27, ...alle.map((s) => maandagNr(dagNr(s.tot)) + 6), ...deadlines);
  const dagen = eind - start + 1;
  const pct = (nr: number) => ((nr - start) / dagen) * 100;

  // Hooguit zes maandnamen, zodat ze op een telefoon niet over elkaar vallen.
  const maanden: number[] = [];
  for (let nr = start; nr <= eind; nr++) if (nrDag(nr).endsWith('-01')) maanden.push(nr);
  const stap = Math.max(1, Math.ceil(maanden.length / 6));

  return (
    <section className="db-kaart" aria-labelledby="kp-planning">
      <header className="db-kaart-kop">
        <h2 id="kp-planning" className="db-label">
          Planning
        </h2>
        <Link className="db-kaart-link" href={naarPlanning}>
          {alle.length || !enkel ? 'Openen' : 'Inplannen'} <span aria-hidden="true">→</span>
        </Link>
      </header>
      <div className="db-kaart-inhoud">
        {!alle.length ? (
          <p className="kp-leeg">Nog niet ingepland. Zet het project in de strokenplanning, dan zie je hier wanneer wat gebeurt.</p>
        ) : (
          <div className="pl-mini">
            <div className="pl-mini-as" aria-hidden="true">
              {maanden
                .filter((_, i) => i % stap === 0)
                .map((nr) => (
                  <span key={nr} style={{ left: `${pct(nr)}%` }}>
                    {MAAND_KORT[Number(nrDag(nr).slice(5, 7)) - 1]}
                  </span>
                ))}
            </div>
            {rijen.map(({ rij, project, stroken }) => {
              const { baan, aantal } = banen(stroken, (s) => dagNr(s.tot) + (s.soort === 'mijlpaal' ? Math.ceil(dagen * 0.14) : 0));
              const deadline = project?.deadline ? dagNr(project.deadline) : null;
              return (
                <div key={rij.id} className="pl-mini-regel">
                  {!enkel && <Link href={`/projecten/${rij.projectId}`}>{project?.naam ?? rij.naam}</Link>}
                  <div className="pl-mini-spoor" style={{ height: aantal * 29 + 7 }}>
                    {nu >= start && nu <= eind && <div className="pl-nu" style={{ left: `${pct(nu)}%` }} title="Vandaag" />}
                    {deadline !== null && deadline >= start && <div className="pl-deadline" style={{ left: `calc(${pct(deadline + 1)}% - 2px)` }} title={`Deadline ${kortDag(project!.deadline!)}`} />}
                    {stroken.map((s) => {
                      const mijlpaal = s.soort === 'mijlpaal';
                      const tekst = s.titel || (mijlpaal ? 'Mijlpaal' : lengteTekst(s.van, s.tot));
                      const uitleg = `${tekst} · ${mijlpaal ? kortDag(s.van) : `${weekTekst(s.van, s.tot)} · ${periodeTekst(s.van, s.tot)}`}${s.klaar ? ' · klaar' : s.voorlopig ? ' · voorlopig' : ''}${s.notitie ? `\n${s.notitie}` : ''}`;
                      return (
                        <Link
                          key={s.id}
                          href={`/planning?strook=${s.id}`}
                          data-kleur={rij.kleur}
                          className={`pl-strook${mijlpaal ? ' is-mijlpaal' : ''}${s.voorlopig ? ' is-voorlopig' : ''}${s.klaar ? ' is-klaar' : ''}`}
                          style={{
                            left: mijlpaal ? `calc(${pct(dagNr(s.van))}% - 4px)` : `${pct(dagNr(s.van))}%`,
                            width: mijlpaal ? 16 : `max(8px, calc(${((dagNr(s.tot) - dagNr(s.van) + 1) / dagen) * 100}% - 2px))`,
                            top: 5 + (baan.get(s.id) ?? 0) * 29
                          }}
                          title={uitleg}
                          aria-label={uitleg}
                        >
                          {mijlpaal && <i className="pl-ruit" />}
                          <span className={`pl-label${mijlpaal ? ' is-buiten' : ''}`}>
                            {s.klaar && '✓ '}
                            {tekst}
                          </span>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
