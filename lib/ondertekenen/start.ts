import 'server-only';
import { isUuid, type Teamlid } from '@/lib/auth/team';
import type { DocumentDetail, Indeling, KlantKeuze, Opzet, Waarden } from './model';
import { documentDetail, klantKeuzes } from './repo';
import { sjablonenLijst } from './sjabloon-repo';
import { STANDAARD } from './sjablonen';
import { dagInNL } from './tekst';
import { VELDEN } from './velden';

// Waarmee de editor opent, vanuit E-sign én vanuit Bestanden.

export interface EditorStart {
  soort: 'document';
  /** null = nog niet bewaard. */
  id: string | null;
  updatedAt: string | null;
  sjabloon: string;
  opzet: Opzet;
  /** De pagina's bij de laatste keer bewaren. */
  indeling?: Indeling;
  velden: Waarden;
  klantId: string;
  klanten: KlantKeuze[];
  /** Om bij een nieuw document een ander sjabloon te kiezen. */
  sjablonen: { id: string; naam: string }[];
}

const vanKlant = (k: KlantKeuze | undefined): Waarden => (k ? Object.fromEntries(VELDEN.filter((v) => v.klant && k[v.klant]).map((v) => [v.id, k[v.klant!]])) : {});

/** Een nieuw document: het standaardsjabloon (website analyse), tenzij `sjabloon` een ander
 *  noemt of `kopie` een bestaand document. `klant` vult de gegevens van die klant alvast in. */
export async function nieuwDocument(lid: Teamlid, o: { kopie?: string; klant?: string | null; sjabloon?: string }): Promise<EditorStart> {
  const vandaag = dagInNL(new Date());
  const [klanten, bron, sjablonen] = await Promise.all([klantKeuzes(lid), isUuid(o.kopie) ? documentDetail(lid, o.kopie) : null, sjablonenLijst(lid)]);
  const sjabloon = sjablonen.find((s) => s.id === o.sjabloon) ?? sjablonen.find((s) => s.id === STANDAARD)!;
  const { titel, koptekst, doc } = bron?.inhoud ?? sjabloon;
  const klant = bron ? undefined : klanten.find((k) => k.id === o.klant);
  const standaard = Object.fromEntries(VELDEN.filter((v) => v.standaard).map((v) => [v.id, v.standaard === 'vandaag' ? vandaag : v.standaard!]));
  return {
    soort: 'document',
    id: null,
    updatedAt: null,
    sjabloon: bron?.sjabloon ?? sjabloon.id,
    opzet: { titel, koptekst, doc },
    velden: { ...standaard, ...(bron ? { ...bron.velden, datum: vandaag } : vanKlant(klant)) },
    klantId: (bron ? bron.klant?.id : klant?.id) ?? '',
    klanten,
    sjablonen: bron ? [] : sjablonen.map((s) => ({ id: s.id, naam: s.naam }))
  };
}

/** Een concept verder bewerken. */
export async function bestaandDocument(lid: Teamlid, id: string): Promise<{ detail: DocumentDetail; start: EditorStart }> {
  const [detail, klanten] = await Promise.all([documentDetail(lid, id), klantKeuzes(lid)]);
  const { titel, koptekst, doc } = detail.inhoud;
  return {
    detail,
    start: {
      soort: 'document',
      id: detail.id,
      updatedAt: detail.updatedAt,
      sjabloon: detail.sjabloon,
      opzet: { titel, koptekst, doc },
      indeling: detail.inhoud.indeling,
      velden: detail.velden,
      klantId: detail.klant?.id ?? '',
      klanten,
      sjablonen: []
    }
  };
}
