'use client';

import {
  MAX_BIJLAGE_BYTES,
  type Bijlage,
  type BulkActie,
  type Kleur,
  type Notitie,
  type NotitieFilter,
  type NotitieMap,
  type NotitieSamenvatting,
  type NotitieTag,
  type Organisatie,
  type TiptapKnoop
} from './kern';

// Browser-kant van de Scratchpad: fetch-hulpjes voor /api/notities. Gebruikt door de
// pagina /scratchpad en het blok op de klant- en projectpagina.

export class NotitieApiFout extends Error {
  status: number;
  code?: string;
  /** Bij een conflict (409): de versie die nu in de database staat. */
  huidig?: Notitie;
  constructor(status: number, message: string, code?: string, huidig?: Notitie) {
    super(message);
    this.status = status;
    this.code = code;
    this.huidig = huidig;
  }
  get conflict() {
    return this.status === 409 && this.code === 'conflict';
  }
  get nietIngericht() {
    return this.code === 'tabel_ontbreekt';
  }
}

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      headers: init?.body ? { 'Content-Type': 'application/json' } : undefined,
      cache: 'no-store'
    });
  } catch {
    throw new NotitieApiFout(0, 'Geen verbinding. Je wijzigingen worden opgeslagen zodra je weer online bent.');
  }
  if (res.status === 401) {
    const data = await res.json().catch(() => null);
    // 2FA- of wachtwoordstap: niet wegnavigeren (dan raak je je tekst kwijt), alleen melden.
    if (data?.code === 'niet_ingelogd') {
      throw new NotitieApiFout(401, 'Je bent uitgelogd. Kopieer je tekst en log opnieuw in.', 'niet_ingelogd');
    }
    throw new NotitieApiFout(401, data?.error || 'Je sessie is verlopen.', data?.code);
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new NotitieApiFout(res.status, (data && data.error) || 'Er ging iets mis.', data?.code, data?.huidig);
  return data as T;
}

export interface NotitieWijziging {
  titel?: string;
  emoji?: string | null;
  inhoud?: TiptapKnoop;
  klantId?: string | null;
  projectId?: string | null;
  prive?: boolean;
  vastgepind?: boolean;
  mapId?: string | null;
  kleur?: Kleur | null;
  tags?: string[];
  verwijderd?: false;
  sinds?: string;
}

export interface MapWijziging {
  naam?: string;
  emoji?: string | null;
  kleur?: Kleur | null;
  ouderId?: string | null;
  klantId?: string | null;
  projectId?: string | null;
  positie?: number;
}

function qs(p: Record<string, string | null | undefined>): string {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(p)) if (v) u.set(k, v);
  const t = u.toString();
  return t ? `?${t}` : '';
}

export const notitieApi = {
  lijst: (o: { q?: string; filter?: NotitieFilter; klant?: string; project?: string; limiet?: number } = {}) =>
    api<{ notities: NotitieSamenvatting[] }>(
      `/api/notities${qs({ q: o.q?.trim() || null, filter: o.filter && o.filter !== 'alles' ? o.filter : null, klant: o.klant, project: o.project, limiet: o.limiet ? String(o.limiet) : null })}`
    ),
  ophalen: (id: string) => api<{ notitie: Notitie }>(`/api/notities/${id}`),
  maak: (b: Omit<NotitieWijziging, 'sinds' | 'verwijderd' | 'vastgepind'> = {}) =>
    api<{ notitie: Notitie }>('/api/notities', { method: 'POST', body: JSON.stringify(b) }),
  wijzig: (id: string, b: NotitieWijziging, opties: { keepalive?: boolean } = {}) =>
    api<{ notitie: NotitieSamenvatting }>(`/api/notities/${id}`, { method: 'PATCH', body: JSON.stringify(b), keepalive: opties.keepalive }),
  verwijder: (id: string) => api<{ ok: true }>(`/api/notities/${id}`, { method: 'DELETE' }),
  herstel: (id: string) => api<{ notitie: NotitieSamenvatting }>(`/api/notities/${id}`, { method: 'PATCH', body: JSON.stringify({ verwijderd: false }) }),
  verwijzingen: (id: string) => api<{ notities: NotitieSamenvatting[] }>(`/api/notities/${id}/verwijzingen`),
  prullenbak: () => api<{ notities: NotitieSamenvatting[] }>('/api/notities/prullenbak'),
  /** Eén actie op meerdere notities (map, kleur, tag, vastpinnen, verwijderen, terugzetten). */
  actie: ({ soort, ...rest }: BulkActie, ids: string[]) =>
    api<{ notities: NotitieSamenvatting[] }>('/api/notities/acties', { method: 'POST', body: JSON.stringify({ ids, actie: soort, ...rest }) }),
  organisatie: () => api<{ organisatie: Organisatie | null }>('/api/notities/organisatie'),
  maakMap: (b: MapWijziging & { naam: string }) => api<{ map: NotitieMap }>('/api/notities/mappen', { method: 'POST', body: JSON.stringify(b) }),
  wijzigMap: (id: string, b: MapWijziging) => api<{ map: NotitieMap }>(`/api/notities/mappen/${id}`, { method: 'PATCH', body: JSON.stringify(b) }),
  verwijderMap: (id: string) => api<{ ok: true }>(`/api/notities/mappen/${id}`, { method: 'DELETE' }),
  maakTag: (b: { naam: string; kleur?: Kleur }) => api<{ tag: NotitieTag }>('/api/notities/tags', { method: 'POST', body: JSON.stringify(b) }),
  wijzigTag: (id: string, b: { naam?: string; kleur?: Kleur }) => api<{ tag: NotitieTag }>(`/api/notities/tags/${id}`, { method: 'PATCH', body: JSON.stringify(b) }),
  verwijderTag: (id: string) => api<{ ok: true }>(`/api/notities/tags/${id}`, { method: 'DELETE' })
};

/**
 * Foto of bestand bij een notitie: signed URL ophalen → PUT rechtstreeks naar Storage →
 * aanmelden. Geeft de bijlage terug (met de eigen URL voor in de tekst).
 */
export async function uploadBijlage(notitieId: string, f: File): Promise<Bijlage> {
  if (f.size > MAX_BIJLAGE_BYTES) throw new NotitieApiFout(400, `“${f.name}” is te groot (max. 25 MB).`);
  const type = f.type || 'application/octet-stream';
  const doel = await api<{ pad: string; signedUrl: string }>(`/api/notities/${notitieId}/bestanden`, {
    method: 'POST',
    body: JSON.stringify({ naam: f.name, type, grootte: f.size })
  });
  let put: Response;
  try {
    put = await fetch(doel.signedUrl, { method: 'PUT', headers: { 'Content-Type': type }, body: f });
  } catch {
    throw new NotitieApiFout(0, 'Uploaden mislukt: geen verbinding.');
  }
  if (!put.ok) throw new NotitieApiFout(put.status, put.status === 413 ? `“${f.name}” is te groot (max. 25 MB).` : `Uploaden mislukt (${put.status}).`);
  const { bijlage } = await api<{ bijlage: Bijlage }>(`/api/notities/${notitieId}/bestanden`, {
    method: 'POST',
    body: JSON.stringify({ pad: doel.pad, naam: f.name, type })
  });
  return bijlage;
}

// ---------- concept in de browser (vangnet) ----------
// Elke wijziging staat tot hij is opgeslagen ook in localStorage (per gebruiker en notitie).
// Lukt opslaan niet (geen verbinding, tabblad gesloten), dan biedt de editor bij het
// openen aan om het concept terug te zetten. Uitloggen wist deze sleutels (shell.js).

export interface Concept {
  titel: string;
  inhoud: TiptapKnoop;
  /** bewerktOp van de versie waarop het concept is gebaseerd. */
  basis: string;
  tijd: number;
}

const conceptSleutel = (gebruiker: string, id: string) => `sl-notitie-concept:${gebruiker}:${id}`;

export function bewaarConcept(gebruiker: string, id: string, c: Concept): void {
  try {
    localStorage.setItem(conceptSleutel(gebruiker, id), JSON.stringify(c));
  } catch {
    /* geen opslag of vol: niet erg, opslaan naar de server gaat gewoon door */
  }
}

export function leesConcept(gebruiker: string, id: string): Concept | null {
  try {
    const ruw = localStorage.getItem(conceptSleutel(gebruiker, id));
    if (!ruw) return null;
    const c = JSON.parse(ruw) as Concept;
    return c && typeof c.titel === 'string' && c.inhoud && typeof c.inhoud === 'object' ? c : null;
  } catch {
    return null;
  }
}

export function wisConcept(gebruiker: string, id: string): void {
  try {
    localStorage.removeItem(conceptSleutel(gebruiker, id));
  } catch {
    /* geen opslag */
  }
}
