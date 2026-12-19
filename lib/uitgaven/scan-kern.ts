// Bonnetje fotograferen met de telefoon (migratie 0050): vaste regels en pure hulpjes, zonder
// netwerk of '@/'-imports, zodat scripts/test-bon-scan.mjs ze direct kan testen.

/** Zo lang is een scanlink geldig. */
export const SCAN_MINUTEN = 15;
/** Maximaal zoveel foto's per scan (bv. een lange bon in delen). */
export const MAX_SCAN_FOTOS = 4;
/** Zoveel upload-URL's per scan (ruimte om een mislukte foto opnieuw te versturen). */
export const MAX_SCAN_POGINGEN = 8;
/** Token in de link: 32 willekeurige bytes als base64url (43 tekens). */
export const SCAN_TOKEN = /^[A-Za-z0-9_-]{43}$/;

export type ScanStatus = 'wacht' | 'klaar' | 'geannuleerd' | 'verlopen';

/** De status zoals de laptop hem ziet: een wachtende scan na de vervaltijd is verlopen. */
export function scanStatus(status: string, verlooptOp: string, nu: number): ScanStatus {
  if (status === 'klaar' || status === 'geannuleerd') return status;
  return Date.parse(verlooptOp) > nu ? 'wacht' : 'verlopen';
}

/**
 * Het adres voor de QR-code. Lokaal (localhost, alleen in development) kan de telefoon daar niet
 * bij: dan het IP-adres van de laptop in het eigen netwerk (zelfde poort), zodat een telefoon op
 * hetzelfde wifi-netwerk de pagina kan openen. Anders de vaste basis-URL van de site (live het
 * eigen domein), en zonder die het adres van het verzoek (preview).
 */
export function scanBasis(vast: string | null, verzoek: string, lanIp: string | null): string {
  const u = new URL(verzoek);
  if ((u.hostname === 'localhost' || u.hostname === '127.0.0.1' || u.hostname === '[::1]') && lanIp) {
    return `${u.protocol}//${lanIp}${u.port ? `:${u.port}` : ''}`;
  }
  return (vast ?? u.origin).replace(/\/+$/, '');
}

/**
 * Het IPv4-adres van deze computer in het netwerk: bij voorkeur een privé-adres (192.168.x, 10.x,
 * 172.16–31.x), anders het eerste andere niet-interne adres (sommige netwerken geven iets anders
 * uit). Link-local (169.254.x) telt niet. Null als er niets is.
 */
export function lanIpv4(adressen: { family: string | number; address: string; internal: boolean }[]): string | null {
  const v4 = adressen.filter((a) => (a.family === 'IPv4' || a.family === 4) && !a.internal && !/^169\.254\./.test(a.address));
  const prive = (a: string) => /^192\.168\./.test(a) || /^10\./.test(a) || /^172\.(1[6-9]|2\d|3[01])\./.test(a);
  return (v4.find((a) => prive(a.address)) ?? v4[0])?.address ?? null;
}
