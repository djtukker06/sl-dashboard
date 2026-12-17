import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { isUuid, vereisTeamlidPagina } from '@/lib/auth/team';
import { TekenFout } from '@/lib/ondertekenen/fout';
import type { KlantKeuze, Waarden } from '@/lib/ondertekenen/model';
import { documentDetail, klantKeuzes } from '@/lib/ondertekenen/repo';
import { sjablonenLijst } from '@/lib/ondertekenen/sjabloon-repo';
import { STANDAARD } from '@/lib/ondertekenen/sjablonen';
import { dagInNL } from '@/lib/ondertekenen/tekst';
import { VELDEN } from '@/lib/ondertekenen/velden';
import { DocumentEditor } from '@/components/ondertekenen/editor/DocumentEditor';
import { NietIngericht } from '@/components/ondertekenen/NietIngericht';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Nieuw document · Studio Levant' };

const vanKlant = (k: KlantKeuze | undefined): Waarden => (k ? Object.fromEntries(VELDEN.filter((v) => v.klant && k[v.klant]).map((v) => [v.id, k[v.klant!]])) : {});

// Een nieuw document begint altijd met het standaardsjabloon (website analyse), tenzij:
//   ?sjabloon=<id>  een ander sjabloon
//   ?kopie=<id>     een bestaand document als begin (datum: vandaag)
//   ?klant=<id>     de gegevens van die klant alvast ingevuld
export default async function NieuwDocumentPage({ searchParams }: { searchParams: Promise<{ kopie?: string; klant?: string; sjabloon?: string }> }) {
  const lid = await vereisTeamlidPagina('/documenten/nieuw');
  const sp = await searchParams;
  const vandaag = dagInNL(new Date());
  let klanten, bron, sjablonen;
  try {
    [klanten, bron, sjablonen] = await Promise.all([klantKeuzes(lid), isUuid(sp.kopie) ? documentDetail(lid, sp.kopie) : null, sjablonenLijst(lid)]);
  } catch (e) {
    if (e instanceof TekenFout && e.code === 'niet_ingericht') return <NietIngericht />;
    if (e instanceof TekenFout && e.status === 404) notFound();
    throw e;
  }
  const sjabloon = sjablonen.find((s) => s.id === sp.sjabloon) ?? sjablonen.find((s) => s.id === STANDAARD)!;
  const opzet = bron?.inhoud ?? sjabloon;
  const klant = bron ? undefined : klanten.find((k) => k.id === sp.klant);
  const standaard = Object.fromEntries(VELDEN.filter((v) => v.standaard).map((v) => [v.id, v.standaard === 'vandaag' ? vandaag : v.standaard!]));
  return (
    <DocumentEditor
      key={`${sjabloon.id}-${bron?.id ?? ''}`}
      bron={{
        soort: 'document',
        id: null,
        updatedAt: null,
        sjabloon: bron?.sjabloon ?? sjabloon.id,
        opzet: { titel: opzet.titel, koptekst: opzet.koptekst, doc: opzet.doc },
        velden: { ...standaard, ...(bron ? { ...bron.velden, datum: vandaag } : vanKlant(klant)) },
        klantId: (bron ? bron.klant?.id : klant?.id) ?? '',
        klanten,
        sjablonen: bron ? [] : sjablonen.map((s) => ({ id: s.id, naam: s.naam }))
      }}
    />
  );
}
