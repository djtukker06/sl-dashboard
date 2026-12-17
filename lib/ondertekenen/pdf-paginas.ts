/** Op welke pagina elke hoofdkop (kop-1, kop-2, ...) staat, uit de linkdoelen die Chrome in de
 *  PDF zet. Niet gevonden = leeg, dan komt de inhoudsopgave zonder nummers. */
export function paginasUitPdf(pdf: Buffer): Map<string, number> {
  const t = pdf.toString('latin1');
  const volgorde = [...t.matchAll(/\n(\d+) 0 obj\s*<<\s*\/Type \/Page\b/g)].map((m) => m[1]);
  const uit = new Map<string, number>();
  for (const [, id, ref] of t.matchAll(/\/(kop-\d+) \[(\d+) 0 R \/XYZ/g)) {
    const i = volgorde.indexOf(ref);
    if (i >= 0) uit.set(id, i + 1);
  }
  return uit;
}
