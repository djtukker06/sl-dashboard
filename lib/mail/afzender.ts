// De afzendernaam van uitgaande mail. Zonder imports: de server, de browser en
// scripts/test-account.mjs gebruiken dit bestand alle drie.
//
// Voor onze eigen adressen ligt de naam vast en volgt hij uit het adres, ongeacht wie de
// inbox koppelde of wat er eerder is opgeslagen:
//   info@studio-levant.nl → "Info - Studio Levant"
//   bram@studio-levant.nl → "Bram - Studio Levant"
// Voor andere adressen (bv. Gmail) geldt de ingestelde naam.

const DOMEIN = '@studio-levant.nl';

/** De vaste afzendernaam van een eigen adres, of null bij een adres van een ander domein. */
export function vasteAfzenderNaam(email: string): string | null {
  const adres = email.trim().toLowerCase();
  if (!adres.endsWith(DOMEIN)) return null;
  const naam = adres
    .slice(0, -DOMEIN.length)
    .split(/[._-]+/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(' ');
  return naam ? `${naam} - Studio Levant` : null;
}

export function afzenderNaam(email: string, ingesteld: string | null | undefined): string {
  return vasteAfzenderNaam(email) ?? (ingesteld?.trim() || '');
}
