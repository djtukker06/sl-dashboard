/** Verzoek aan de eigen API; gooit een TekenApiFout met de melding van de server. */
export class TekenApiFout extends Error {
  code: string;
  velden: Record<string, string>;
  constructor(message: string, code: string, velden: Record<string, string> = {}) {
    super(message);
    this.code = code;
    this.velden = velden;
  }
}

/** `doorgaan`: ook afmaken als de pagina intussen sluit. */
export async function tekenApi<T = { ok: true }>(url: string, methode: 'POST' | 'PATCH' | 'DELETE', body?: unknown, doorgaan = false): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: methode,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
      keepalive: doorgaan
    });
  } catch {
    throw new TekenApiFout('Geen verbinding. Controleer je internet en probeer het opnieuw.', 'verbinding');
  }
  const data = (await res.json().catch(() => null)) as { error?: string; code?: string; velden?: Record<string, string> } | null;
  if (!res.ok) {
    // Het team is uitgelogd (de openbare routes geven deze code nooit).
    if (data?.code === 'niet_ingelogd') window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`;
    throw new TekenApiFout(data?.error || 'Er ging iets mis. Probeer het opnieuw.', data?.code ?? 'fout', data?.velden);
  }
  return data as T;
}
