import type { Sjabloon } from '../model';
import { p } from './bouw';

/** Een leeg vel: voor een brief, notitie of wat er verder niet in een sjabloon past. */
export const leeg: Sjabloon = {
  id: 'leeg',
  naam: 'Leeg document',
  omschrijving: 'Een leeg A4 met het beeldmerk en paginanummers.',
  titel: 'Document',
  koptekst: '',
  doc: { type: 'doc', content: [p('')] }
};
