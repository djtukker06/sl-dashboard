import type { Sjabloon } from '../model';
import { leeg } from './leeg';
import { opleveringWebsite } from './oplevering-website';
import { websiteAnalyse } from './website-analyse';

// De originelen. Het team past ze aan in het dashboard (Documenten → Sjablonen); die versie
// staat in onderteken_sjablonen (migratie 0049) en gaat voor. "Origineel terugzetten" haalt hem
// weg en dan geldt weer wat hier staat. Het id nooit wijzigen: documenten verwijzen ernaar.
export const SJABLONEN: readonly Sjabloon[] = [websiteAnalyse, opleveringWebsite, leeg];

/** Elk nieuw document en elk nieuw sjabloon begint hiermee. */
export const STANDAARD = websiteAnalyse.id;

export function origineel(id: unknown): Sjabloon | null {
  return SJABLONEN.find((s) => s.id === id) ?? null;
}
