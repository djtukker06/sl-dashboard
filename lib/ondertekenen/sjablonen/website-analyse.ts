import type { Sjabloon } from '../model';
import { gekleurd, h1, h2, kolom, kolommen, los, onderdeelLiggend, onderdeelStaand, p, pillen, punten, stappen, voorblad } from './bouw';

// Het standaardsjabloon: "Template website analyse - Studio Levant" (Word), met dezelfde
// pagina's, teksten en opmaak. Elk nieuw document en elk nieuw sjabloon begint hiermee.

const schets = (label: string, zakelijk: boolean, kop: string, tekst: string) =>
  kolom(
    'kader',
    p(label, 'label'),
    pillen(['Particulier', !zakelijk], ['Zakelijk', zakelijk]),
    gekleurd(kop, { type: 'bold' }, { type: 'grootte', attrs: { maat: 12.5 } }),
    p(tekst, 'klein'),
    los('balken'),
    pillen(['[Knoptekst]', true])
  );

export const websiteAnalyse: Sjabloon = {
  id: 'website-analyse',
  naam: 'Website analyse',
  omschrijving: 'Voorblad, inleiding, onderdelen met screenshots en een conclusie. Het startpunt voor elk nieuw document.',
  titel: 'Website analyse',
  koptekst: 'Website analyse {bedrijfsnaam}',
  doc: {
    type: 'doc',
    content: [
      voorblad(
        'WEBSITE ANALYSE · {website}',
        '[Titel van het document, bijvoorbeeld: Een website die net zo hard werkt als jullie.]',
        '[Korte ondertitel in één of twee zinnen: wat er in dit document staat en wat het de klant oplevert.]',
        ['Studio Levant', 'Voor {bedrijfsnaam}', '{maand}']
      ),
      h1('Inleiding'),
      p('Beste {contactpersoon},'),
      p('[Openingsalinea: wie wij zijn, waarom we naar de website hebben gekeken en wat de lezer in dit document vindt.]'),
      h2('[De grootste fout: kernprobleem in één zin]'),
      p('[Leg het belangrijkste probleem uit in gewone taal. Waar loopt een bezoeker vast, en waarom is dat jammer voor het bedrijf?]'),
      p('[Tweede alinea met een voorbeeld uit de huidige site.]'),
      h2('[Tweede belangrijke observatie]'),
      p('[Korte toelichting.]'),
      h2('Inhoud'),
      los('inhoudsopgave'),

      ...onderdeelLiggend(
        '[Onderdeel]: [korte omschrijving van het probleem]',
        '[Inleidende alinea van twee à drie zinnen: wat de bezoeker hier ziet en waarom dat beter kan.]',
        'Liggende screenshot op volledige breedte. Omcirkel de problemen in oranje en zet er genummerde bolletjes bij die terugkomen in de kolommen hieronder.'
      ),

      los('pagina'),
      h1('[De kans: kop]'),
      p('[Beschrijf de kans die je ziet en voor wie.]'),
      p('[Leg uit hoe het voorstel werkt, bijvoorbeeld een switch tussen Particulier en Zakelijk bovenaan de site.]'),
      kolommen(
        schets('VOOR GASTEN', false, '[Kop voor gasten]', '[Wat gasten hier vinden, bijvoorbeeld alle woningen en direct boeken.]'),
        schets('VOOR HUISEIGENAREN', true, '[Kop voor eigenaren]', '[Wat eigenaren hier vinden, bijvoorbeeld hoe het beheer werkt.]')
      ),
      {
        type: 'paragraph',
        attrs: { stijl: 'klein' },
        content: [
          {
            type: 'text',
            text: 'Let op: dit is een eenvoudige schets om het idee te laten zien. Het echte ontwerp ziet er anders uit en wordt helemaal afgestemd op jullie uitstraling.',
            marks: [{ type: 'italic' }]
          }
        ]
      },
      kolommen(
        kolom('gewoon', p('WAT ZIEN WE', 'kolomkop'), punten('[Hoe het nu is.]', '[Tweede punt.]')),
        kolom('gewoon', p('WAT KAN BETER', 'kolomkop'), punten('[Wat de schets oplost.]', '[Tweede punt.]')),
        kolom('groen', p('WAT LEVERT HET OP', 'kolomkop'), punten('[Opbrengst.]', '[Tweede opbrengst.]'))
      ),

      ...onderdeelStaand('[Onderdeel met staande screenshot]', '[Gebruik deze opzet voor een hoge, smalle screenshot: links het beeld, rechts de drie kolommen onder elkaar.]'),

      ...onderdeelLiggend(
        '[Onderdeel]: [korte omschrijving]',
        '[Kopieer deze pagina voor elk volgend onderdeel van de website: Invoegen, Onderdeel met liggende screenshot.]',
        'Liggende screenshot met omcirkelde, genummerde punten.'
      ),

      los('pagina'),
      h1('Conclusie en vervolg'),
      p('[Vat in een paar zinnen samen wat er nu niet werkt en waarom een nieuwe website het verschil maakt.]'),
      p('[Wat een nieuwe website oplevert:]'),
      punten(
        '**[Duidelijkheid.]** [Toelichting.]',
        '**[Directe boekingen.]** [Toelichting.]',
        '**[Meer aanvragen.]** [Toelichting.]',
        '**[Professionele uitstraling.]** [Toelichting.]',
        '**[Klaar voor groei.]** [Toelichting.]'
      ),
      h2('Hoe nu verder?'),
      stappen(
        '**Kennismaken.** We lopen deze punten samen door en horen wat jullie wensen zijn.',
        '**Ontwerp.** We maken een ontwerp dat volledig past bij de uitstraling van jullie bedrijf.',
        '**Bouwen en live.** We bouwen de site, zorgen dat die online komt en regelen alles zonder extra gedoe voor jullie.'
      ),
      p('[Afsluitende zin, bijvoorbeeld een uitnodiging om te bellen of langs te komen.]'),
      p('Met vriendelijke groet,'),
      p('**Studio Levant**'),
      p('studio-levant.nl · info@studio-levant.nl', 'klein')
    ]
  }
};

