// Datums en bedragen voor E-sign. Altijd expliciet in Nederlandse tijd: de server (Vercel)
// draait in UTC, en een handtekening om 00:30 moet de juiste dag tonen.

const MAANDEN = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];
const ZONE = 'Europe/Amsterdam';

/** "2026-12-16" → "16 december 2026"; iets anders → ''. */
export function datumNL(dag: string | undefined | null): string {
  if (!isDatum(dag)) return '';
  const [j, m, d] = dag.split('-').map(Number);
  return `${d} ${MAANDEN[m - 1]} ${j}`;
}

export function isDatum(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v && v >= '2000-01-01' && v <= '2100-12-31';
}

/** De dag (yyyy-mm-dd) in Nederland op dit moment. */
export function dagInNL(moment: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(moment);
}

/** "16 december 2026". */
export function momentDatum(iso: string | Date): string {
  return datumNL(dagInNL(new Date(iso)));
}

/** "16 december 2026 om 14:05" (met seconden: "14:05:09"). */
export function momentTekst(iso: string | Date, seconden = false): string {
  const d = new Date(iso);
  const tijd = new Intl.DateTimeFormat('nl-NL', {
    timeZone: ZONE,
    hour: '2-digit',
    minute: '2-digit',
    ...(seconden ? { second: '2-digit' } : {}),
    hour12: false
  }).format(d);
  return `${momentDatum(d)} om ${tijd}`;
}

/** "1250", "1.250", "1250,5" of "1250.50" → "1.250,00"; null als het geen (positief) bedrag is. */
export function normaliseerBedrag(invoer: string): string | null {
  const s = invoer.replace(/[€\s]/g, '');
  let heel: string;
  let cent = '';
  let m: RegExpExecArray | null;
  if ((m = /^(\d{1,3}(?:\.\d{3})+)(?:,(\d{1,2}|-))?$/.exec(s))) [heel, cent] = [m[1].replace(/\./g, ''), m[2] ?? ''];
  else if ((m = /^(\d{1,9})(?:[.,](\d{1,2}|-))?$/.exec(s))) [heel, cent] = [m[1], m[2] ?? ''];
  else return null;
  const centen = Number(heel) * 100 + Number((cent === '-' ? '' : cent).padEnd(2, '0'));
  if (!Number.isSafeInteger(centen) || centen <= 0 || centen > 99_999_999_99) return null;
  const euro = String(Math.floor(centen / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${euro},${String(centen % 100).padStart(2, '0')}`;
}

/** "jan@bakkerij.nl" → "j••@bakkerij.nl": genoeg om te herkennen, niet om te lekken. */
export function maskeerEmail(email: string): string {
  const [lokaal, domein] = email.split('@');
  if (!lokaal || !domein) return '';
  return `${lokaal[0]}${'•'.repeat(Math.min(6, Math.max(2, lokaal.length - 1)))}@${domein}`;
}

/** Het einde van de dag (23:59:59 in Nederland) over `dagen` dagen, als ISO-tijd. */
export function eindeVanDag(nu: Date, dagen: number): string {
  const dag = dagInNL(new Date(nu.getTime() + dagen * 86_400_000));
  const winter = new Date(`${dag}T23:59:59+01:00`);
  return (dagInNL(winter) === dag ? winter : new Date(`${dag}T23:59:59+02:00`)).toISOString();
}
