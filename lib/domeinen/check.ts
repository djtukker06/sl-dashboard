import 'server-only';
import { promises as dns } from 'node:dns';
import type { SupabaseClient } from '@supabase/supabase-js';
import { logFout } from '@/lib/log';
import { inOpheffing, type DomeinStatus } from './kern';

// Domeincheck (migratie 0047): is een domein nog geregistreerd?
//
// 1. RDAP (de opvolger van WHOIS): het register zelf. De lijst met RDAP-servers per extensie
//    komt van IANA (data.iana.org/rdap/dns.json, 1 dag bewaard). 404 = niet geregistreerd = vrij,
//    200 = bezet (met "pending delete"/"redemption": in opheffing). Al het andere (429, storing)
//    = onbekend: dan blijft de vorige status staan en proberen we het de volgende ronde opnieuw.
// 2. Heeft de extensie geen RDAP (bv. .io)? Dan DNS: bestaat de naam niet (NXDOMAIN) en heeft hij
//    geen nameservers, dan is hij waarschijnlijk vrij. Dat staat er dan ook bij.

export interface CheckUitkomst {
  status: DomeinStatus;
  detail: string | null;
}

const BOOTSTRAP = 'https://data.iana.org/rdap/dns.json';
const TIMEOUT = 10_000;
let bootstrap: { tot: number; servers: Map<string, string> } | null = null;

async function rdapServer(tld: string): Promise<string | null> {
  if (!bootstrap || bootstrap.tot < Date.now()) {
    const res = await fetch(BOOTSTRAP, { cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT) });
    if (!res.ok) throw new Error(`IANA-bootstrap ${res.status}`);
    const data = (await res.json()) as { services?: [string[], string[]][] };
    const servers = new Map<string, string>();
    for (const [tlds, urls] of data.services ?? []) {
      const url = urls.find((u) => u.startsWith('https://')) ?? urls[0];
      if (url) for (const t of tlds) servers.set(t.toLowerCase(), url.endsWith('/') ? url : `${url}/`);
    }
    bootstrap = { tot: Date.now() + 24 * 3600_000, servers };
  }
  return bootstrap.servers.get(tld) ?? null;
}

async function viaDns(domein: string): Promise<CheckUitkomst> {
  try {
    const ns = await dns.resolveNs(domein);
    return { status: ns.length ? 'bezet' : 'onbekend', detail: null };
  } catch (e) {
    const code = (e as { code?: string }).code;
    if (code === 'ENOTFOUND') return { status: 'vrij', detail: 'waarschijnlijk (via DNS; deze extensie heeft geen RDAP)' };
    // ENODATA: de naam bestaat wel (dus geregistreerd), alleen zonder eigen NS-record.
    if (code === 'ENODATA') return { status: 'bezet', detail: null };
    return { status: 'onbekend', detail: null };
  }
}

export async function controleerDomein(domein: string): Promise<CheckUitkomst> {
  const tld = domein.slice(domein.lastIndexOf('.') + 1);
  let server: string | null;
  try {
    server = await rdapServer(tld);
  } catch (e) {
    logFout('[domeinen] IANA-bootstrap', e);
    return { status: 'onbekend', detail: null };
  }
  if (!server) return viaDns(domein);
  try {
    const res = await fetch(`${server}domain/${encodeURIComponent(domein)}`, {
      headers: { Accept: 'application/rdap+json' },
      cache: 'no-store',
      redirect: 'follow',
      signal: AbortSignal.timeout(TIMEOUT)
    });
    if (res.status === 404) return { status: 'vrij', detail: null };
    if (!res.ok) return { status: 'onbekend', detail: null };
    const data = (await res.json().catch(() => ({}))) as { status?: unknown };
    return { status: 'bezet', detail: inOpheffing(data.status) ? 'in opheffing, komt binnenkort vrij' : null };
  } catch {
    return { status: 'onbekend', detail: null };
  }
}

/**
 * Controleert de gegeven domeinen (of allemaal) en schrijft de uitkomst weg met de service-role.
 * Onbekend (storing, te veel verzoeken) laat de vorige status staan. Eén voor één, met een
 * korte pauze: registers als SIDN begrenzen het aantal verzoeken streng.
 */
export async function controleerEnBewaar(service: SupabaseClient, ids?: string[]) {
  let q = service.from('domeinen').select('id, domein, status, vrij_sinds').order('gecontroleerd_op', { ascending: true, nullsFirst: true });
  if (ids) q = q.in('id', ids);
  const { data, error } = await q;
  if (error) throw error;
  const telling = { gecontroleerd: 0, vrij: 0, onbekend: 0 };
  for (const [i, d] of (data ?? []).entries()) {
    if (i > 0) await new Promise((r) => setTimeout(r, 1500));
    const u = await controleerDomein(d.domein);
    telling.gecontroleerd++;
    if (u.status === 'onbekend') {
      telling.onbekend++;
      continue;
    }
    if (u.status === 'vrij') telling.vrij++;
    const nu = new Date().toISOString();
    const { error: fout } = await service
      .from('domeinen')
      .update({
        status: u.status,
        detail: u.detail,
        gecontroleerd_op: nu,
        vrij_sinds: u.status === 'vrij' ? (d.status === 'vrij' && d.vrij_sinds ? d.vrij_sinds : nu) : null
      })
      .eq('id', d.id);
    if (fout) logFout('[domeinen] opslaan', fout);
  }
  return telling;
}
