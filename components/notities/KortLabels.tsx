import type { NotitieSamenvatting } from '@/lib/notities/kern';

/** Map en tags onder een notitie in een korte lijst (dashboard, klant- en projectpagina). */
export function KortLabels({ n }: { n: Pick<NotitieSamenvatting, 'map' | 'tags' | 'klant' | 'project'> }) {
  // Een map die net zo heet als de klant of het project zegt niets nieuws.
  const map = n.map && n.map.naam !== n.klant?.naam && n.map.naam !== n.project?.naam ? n.map : null;
  if (!map && !n.tags.length) return null;
  return (
    <span className="sp-kort-onder">
      {map && (
        <span className="sp-kort-map">
          {map.emoji ? <span aria-hidden="true">{map.emoji}</span> : <span className="sp-stip" data-kleur={map.kleur ?? undefined} aria-hidden="true" />}
          {map.naam}
        </span>
      )}
      {n.tags.map((t) => (
        <span key={t.id} className="sp-tag" data-kleur={t.kleur}>
          <span className="sp-tag-naam">{t.naam}</span>
        </span>
      ))}
    </span>
  );
}
