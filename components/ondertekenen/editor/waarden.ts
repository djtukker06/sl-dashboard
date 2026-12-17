'use client';

import { createContext, useContext } from 'react';

/** Wat de knopen in de editor van het scherm eromheen nodig hebben. */
export interface EditorOmgeving {
  /** De waarde van een veld zoals hij in de tekst komt; '' = nog leeg. */
  waarde: (id: string) => string;
  /** Springt naar het invoerveld in het zijpaneel. */
  kiesVeld: (id: string) => void;
  meld: (tekst: string) => void;
}

export const Omgeving = createContext<EditorOmgeving>({ waarde: () => '', kiesVeld: () => {}, meld: () => {} });
export const useOmgeving = (): EditorOmgeving => useContext(Omgeving);
