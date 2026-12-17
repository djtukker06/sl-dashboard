import type { Sjabloon } from '../model';
import { h1, h2, kolom, kolommen, los, p, punten, voorblad } from './bouw';

// "Opleverings- en gebruiksovereenkomst website", in de huisstijl van het standaardsjabloon.
// Alleen de opdrachtgever ondertekent; daarom staat er geen ondertekenblok voor Studio Levant
// in en verklaart artikel 8 alleen het akkoord van de opdrachtgever.

const TITEL = 'Opleverings- en gebruiksovereenkomst website';
const INTRO =
  'Deze overeenkomst heeft betrekking op de oplevering en het gebruik van de website die Studio Levant in opdracht van de hieronder genoemde opdrachtgever heeft ontwikkeld.';

export const opleveringWebsite: Sjabloon = {
  id: 'oplevering-website',
  naam: TITEL,
  omschrijving: 'Oplevering, betaling, auteursrechten en gebruiksrecht van een website. Alleen de opdrachtgever ondertekent.',
  titel: TITEL,
  koptekst: 'Opleveringsovereenkomst {bedrijfsnaam}',
  doc: {
    type: 'doc',
    content: [
      voorblad('OVEREENKOMST · {website}', TITEL, 'Afspraken over oplevering, betaling, auteursrechten en het gebruik van de website.', [
        'Studio Levant',
        'Voor {bedrijfsnaam}',
        '{maand}'
      ]),
      h1(TITEL, false),
      p(INTRO),
      h2('Partijen', true),
      kolommen(
        kolom('vlak', p('OPDRACHTNEMER', 'label'), p('**Studio Levant V.O.F.**'), p('Gevestigd te Almelo'), p('Hierna te noemen: Studio Levant.', 'klein')),
        kolom(
          'vlak',
          p('OPDRACHTGEVER', 'label'),
          p('Bedrijfsnaam: **{bedrijfsnaam}**'),
          p('Contactpersoon: **{contactpersoon}**'),
          p('E-mailadres: **{email}**'),
          p('Hierna te noemen: Opdrachtgever.', 'klein')
        )
      ),
      kolommen(
        kolom('vlak', p('PROJECTGEGEVENS', 'label'), p('Website / domeinnaam: **{website}**'), p('Projectreferentie: **{referentie}**'), p('Datum: **{datum}**'))
      ),

      h2('Oplevering en betaling', true),
      p('Studio Levant heeft de overeengekomen werkzaamheden aan de website afgerond en stelt deze beschikbaar aan Opdrachtgever voor oplevering.'),
      punten(
        'De overeengekomen vergoeding bedraagt **{vergoeding}** {btw} btw.',
        'De factuur wordt na oplevering aan Opdrachtgever verstrekt.',
        'De betalingstermijn bedraagt 7 kalenderdagen na factuurdatum, tenzij schriftelijk anders overeengekomen.',
        'Eventuele aanvullende werkzaamheden die buiten de oorspronkelijke opdracht vallen, worden afzonderlijk in rekening gebracht.'
      ),
      p('Opdrachtgever verklaart kennis te hebben genomen van de opgeleverde werkzaamheden en akkoord te gaan met de oplevering, behoudens eventuele schriftelijk vastgelegde openstaande opleverpunten.'),

      h2('Intellectueel eigendom en auteursrechten', true),
      p('Alle intellectuele eigendomsrechten, waaronder auteursrechten, op de door Studio Levant ontwikkelde ontwerpen, vormgeving, maatwerkcode, technische oplossingen en overige originele onderdelen van de website blijven bij Studio Levant berusten, voor zover deze rechten aan Studio Levant toekomen.'),
      p('Het feit dat Opdrachtgever de website laat ontwikkelen of daarvoor betaalt, betekent niet dat de intellectuele eigendomsrechten automatisch worden overgedragen.'),
      p('Studio Levant behoudt tevens het recht om eigen technische oplossingen, generieke componenten, werkwijzen en herbruikbare code opnieuw toe te passen bij andere projecten.'),
      p('Materialen die door Opdrachtgever zelf zijn aangeleverd, zoals teksten, foto’s, logo’s en andere bedrijfsinformatie, blijven buiten deze rechten en vallen onder de rechten van Opdrachtgever of de betreffende rechthebbende.'),

      h2('Gebruiksrecht', true),
      p('Na volledige betaling van de overeengekomen vergoeding verkrijgt Opdrachtgever een permanent, niet-exclusief gebruiksrecht op de specifiek voor Opdrachtgever ontwikkelde website.'),
      p('Dit gebruiksrecht geeft Opdrachtgever het recht om:'),
      punten(
        'De website voor de eigen bedrijfsactiviteiten te gebruiken.',
        'De website online te houden en te publiceren.',
        'De inhoud van de website te laten aanpassen.',
        'Een andere partij in te schakelen voor toekomstig onderhoud of verdere ontwikkeling.'
      ),
      p('Het gebruiksrecht omvat niet het recht om de oorspronkelijke ontwerpen, maatwerkcode of andere beschermde onderdelen zelfstandig te verkopen, te verspreiden of als eigen product aan derden aan te bieden.'),
      p('Voor eventuele overdracht van intellectuele eigendomsrechten aan Opdrachtgever is een afzonderlijke schriftelijke overeenkomst vereist.'),

      h2('Beheer en toegang', true),
      p('Tijdens de ontwikkel- en opleverfase krijgt Studio Levant de benodigde beheerrechten om de overeengekomen werkzaamheden uit te voeren.'),
      p('Opdrachtgever zal gedurende deze fase de overeengekomen beheerstoegang niet zonder voorafgaand overleg intrekken of wijzigen op een manier die de uitvoering of oplevering van het project belemmert.'),
      p('Na volledige betaling staat het Opdrachtgever vrij om het beheer van de website zelfstandig uit te voeren of aan een andere partij over te dragen.'),
      p('Studio Levant behoudt geen automatisch of permanent recht op toegang tot de hostingomgeving of andere accounts van Opdrachtgever.'),

      h2('Niet-betaling en ongeoorloofd gebruik', true),
      p('Zolang de overeengekomen vergoeding niet volledig is voldaan, wordt geen definitief gebruiksrecht verleend, tenzij schriftelijk anders is overeengekomen.'),
      p('Het is Opdrachtgever gedurende deze periode niet toegestaan om de website of de beschermde onderdelen daarvan zonder toestemming van Studio Levant zelfstandig commercieel te exploiteren, te kopiëren, te verspreiden of door een derde partij over te laten nemen voor gebruik.'),
      p('Indien betaling uitblijft, behoudt Studio Levant zich het recht voor om betaling van de openstaande factuur en eventuele daaruit voortvloeiende wettelijke aanspraken te vorderen.'),
      p('Ongeoorloofd gebruik van auteursrechtelijk beschermde onderdelen kan daarnaast een inbreuk op de intellectuele eigendomsrechten van Studio Levant opleveren.'),

      h2('Hosting, domeinnaam en externe diensten', true),
      p('De domeinnaam, hostingomgeving en eventuele externe accounts die door Opdrachtgever zijn aangeschaft, blijven eigendom of onder controle van Opdrachtgever.'),
      p('Opdrachtgever is zelf verantwoordelijk voor de kosten en voorwaarden van externe diensten, zoals hosting, domeinregistratie, betaalde plugins, thema’s en softwarelicenties, tenzij schriftelijk anders overeengekomen.'),
      p('Voor software en materialen van externe leveranciers gelden de afzonderlijke licentievoorwaarden van deze leveranciers.'),

      h2('Akkoordverklaring', true),
      p('Met ondertekening van deze overeenkomst verklaart Opdrachtgever akkoord te gaan met de bovenstaande afspraken omtrent oplevering, betaling, intellectueel eigendom en het gebruik van de website.'),
      p('Deze overeenkomst vormt een aanvulling op de eerder overeengekomen opdracht en eventuele toepasselijke algemene voorwaarden. Bij tegenstrijdigheid prevaleren de specifiek voor dit project schriftelijk overeengekomen bepalingen.'),

      los('ondertekening')
    ]
  }
};
