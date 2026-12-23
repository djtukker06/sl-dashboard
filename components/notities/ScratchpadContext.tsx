'use client';

import { createContext, useContext } from 'react';
import type { BulkActie, NotitieMap, NotitieSamenvatting, NotitieTag } from '@/lib/notities/kern';
import type { MapWijziging } from '@/lib/notities/client';
import type { Blik } from '@/lib/notities/ordenen';

// Wat de zijbalk, het overzicht en een geopende notitie van elkaar moeten weten. De staat zelf leeft
// in ScratchpadApp.

export type Sleep = { soort: 'notitie'; ids: string[]; /** Van welke bordkolom (tag) hij komt. */ vanTag?: string } | { soort: 'map'; id: string };
export type Hernoem = { soort: 'map' | 'tag'; id: string } | null;

export interface ScratchpadCtx {
  mijnId: string;
  /** Alle notities die je mag zien (niet verwijderd). */
  lijst: NotitieSamenvatting[];
  mappen: NotitieMap[];
  tags: NotitieTag[];
  /** false = migratie 0052 is nog niet uitgevoerd: geen mappen, tags en kleuren. */
  ingericht: boolean;
  blik: Blik;
  openId: string | null;

  gaNaar: (b: Blik) => void;
  openNotitie: (id: string) => void;
  /** Zonder opties: map, tag of klant van de huidige weergave. */
  nieuweNotitie: (opties?: { mapId?: string | null; tagId?: string | null }) => void;

  /** Eén actie op een of meer notities; verplaatsen en verwijderen zijn ongedaan te maken. */
  doe: (actie: BulkActie, ids: string[]) => Promise<boolean>;
  /** "Verplaatsen naar…" openen. */
  verplaats: (ids: string[]) => void;
  dupliceer: (id: string) => void;
  kopieerLink: (id: string) => void;
  /** Een taak maken met deze notitie als bron. */
  maakTaak: (n: Pick<NotitieSamenvatting, 'id' | 'titel' | 'klant' | 'project'>, titel?: string) => void;

  maakMap: (b?: MapWijziging) => Promise<NotitieMap | null>;
  wijzigMap: (id: string, b: MapWijziging) => Promise<boolean>;
  maakTag: (naam: string) => Promise<NotitieTag | null>;
  wijzigTag: (id: string, b: { naam?: string; kleur?: NotitieTag['kleur'] }) => Promise<boolean>;

  hernoem: Hernoem;
  setHernoem: (h: Hernoem) => void;

  /** De menu's (rechtsklik en ···). */
  notitieMenu: (e: React.MouseEvent<HTMLElement>, n: NotitieSamenvatting) => void;
  mapMenu: (e: React.MouseEvent<HTMLElement>, m: NotitieMap) => void;
  tagMenu: (e: React.MouseEvent<HTMLElement>, t: NotitieTag) => void;

  sleep: Sleep | null;
  setSleep: (s: Sleep | null) => void;
}

const Ctx = createContext<ScratchpadCtx | null>(null);
export const ScratchpadProvider = Ctx.Provider;

export function useScratchpad(): ScratchpadCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('useScratchpad hoort binnen de Scratchpad.');
  return c;
}
