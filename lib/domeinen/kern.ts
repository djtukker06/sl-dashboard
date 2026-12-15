// Domeincheck (migratie 0047): pure hulpjes, zonder netwerk (ook voor de client).

export type DomeinStatus = 'onbekend' | 'bezet' | 'vrij';

export interface Domein {
  id: string;
  domein: string;
  status: DomeinStatus;
  detail: string | null;
  gecontroleerd_op: string | null;
  vrij_sinds: string | null;
}

const PATROON = /^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z0-9-]{2,63}$/;

/**
 * "https://www.Voorbeeld.nl/pagina" → "voorbeeld.nl". Geeft null bij iets dat geen domein is.
 * Internationale namen (café.nl) worden punycode (xn--caf-dma.nl), zoals de registers ze kennen.
 */
export function normaliseerDomein(invoer: unknown): string | null {
  if (typeof invoer !== 'string') return null;
  let s = invoer.trim().toLowerCase();
  if (!s || s.length > 300) return null;
  s = s.replace(/^[a-z][a-z0-9+.-]*:\/\//, '').split(/[/?#\s]/)[0].replace(/:\d+$/, '').replace(/\.$/, '');
  if (s.startsWith('www.')) s = s.slice(4);
  try {
    s = new URL(`http://${s}`).hostname;
  } catch {
    return null;
  }
  if (s.length < 3 || s.length > 253 || !PATROON.test(s) || !s.includes('.')) return null;
  return s;
}

/** RDAP-statussen die betekenen: nog geregistreerd, maar wordt opgeheven (komt binnenkort vrij). */
export function inOpheffing(statussen: unknown): boolean {
  if (!Array.isArray(statussen)) return false;
  return statussen.some((s) => typeof s === 'string' && /pending ?delete|redemption|quarantine|inactive/i.test(s));
}
