'use client';

import type { Project } from '@/lib/agenda/types';
import { naarWijziging, type Planning, type PlanTaak, type Stap } from './kern';

// Browser-kant van de planning: ophalen en opslaan via /api/planning.

export interface PlanningData {
  planning: Planning;
  projecten: Project[];
  taken: PlanTaak[];
  klanten: Record<string, string>;
}

async function api<T>(init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch('/api/planning', { ...init, headers: init?.body ? { 'Content-Type': 'application/json' } : undefined, cache: 'no-store' });
  } catch {
    throw new Error('Niet opgeslagen: geen verbinding. Controleer je internet en probeer het opnieuw.');
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error((data && data.error) || 'Er ging iets mis. Probeer het opnieuw.');
  return data as T;
}

export const planningApi = {
  ophalen: () => api<PlanningData>(),
  opslaan: (stappen: Stap[]) => api<{ gemist: number }>({ method: 'POST', body: JSON.stringify(naarWijziging(stappen)) })
};
