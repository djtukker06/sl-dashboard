'use client';

import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/agenda/client';
import type { FeedStatus } from '@/lib/agenda/feed-status';
import { BELTONEN, speelGeluid, useBeltoon, useMeldingen, zetBeltoon, zetMeldingen, type Beltoon } from '@/lib/agenda/meldingen';
import { KLEUREN } from '@/lib/google-agenda/kern';
import type { AgendaWijziging, ExternAccount, ExternAgenda, ExternStatus } from '@/lib/agenda/extern-types';
import { Kies } from '@/components/Kies';

// Welke agenda's je ziet. Twee plekken:
//   - AgendaChips: een rij gekleurde knopjes boven de agenda (je eigen afspraken en je
//     gekoppelde agenda's): één klik = tonen of verbergen. Dit is ook de legenda van de kleuren.
//   - AgendaBeheer: het venster achter de knop "Agenda's": je gekoppelde agenda's per account
//     (kleur, tonen, "ook in je agenda-link" bij Google, verversen, ontkoppelen), Google Agenda en
//     Apple Agenda koppelen, de agenda-link en meldingen vooraf.

export const EIGEN_KLEUR = '#c8a97e';
const EIGEN_NAAM = 'Studio Levant';

const BRON_NAAM: Record<string, string> = { apple: 'Apple Agenda', google: 'Google Agenda' };

/** In de rij met knopjes: je eigen (schrijfbare) agenda's en alles wat je aanzette. */
const inRij = (a: ExternAgenda) => a.zichtbaar || a.schrijfbaar;

export function AgendaChips({
  status,
  eigenZichtbaar,
  onEigen,
  onWijzig
}: {
  status: ExternStatus;
  eigenZichtbaar: boolean;
  onEigen: (zichtbaar: boolean) => void;
  onWijzig: (agenda: ExternAgenda, w: AgendaWijziging) => void;
}) {
  const agendas = status.accounts.flatMap((a) => a.agendas.filter(inRij));
  if (!agendas.length) return null;
  return (
    <div className="ag-kal-rij" role="group" aria-label="Agenda's tonen">
      <Chip naam={EIGEN_NAAM} kleur={EIGEN_KLEUR} aan={eigenZichtbaar} onClick={() => onEigen(!eigenZichtbaar)} />
      {status.accounts.map((acc) =>
        acc.agendas.filter(inRij).map((a) => (
          <Chip
            key={a.id}
            naam={a.naam}
            titel={`${a.naam} · ${BRON_NAAM[acc.bron]} (${acc.email})`}
            kleur={a.kleur}
            aan={a.zichtbaar}
            fout={!!acc.fout}
            onClick={() => onWijzig(a, { zichtbaar: !a.zichtbaar })}
          />
        ))
      )}
    </div>
  );
}

function Chip({ naam, titel, kleur, aan, fout, onClick }: { naam: string; titel?: string; kleur: string; aan: boolean; fout?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      className={`ag-kal-chip${aan ? ' is-aan' : ''}${fout ? ' is-fout' : ''}`}
      style={{ '--ag-kleur': kleur } as React.CSSProperties}
      aria-pressed={aan}
      title={`${titel ?? naam} — ${aan ? 'klik om te verbergen' : 'klik om te tonen'}`}
      onClick={onClick}
    >
      <span className="ag-kal-stip" aria-hidden="true" />
      <span className="ag-kal-chip-naam">{naam}</span>
    </button>
  );
}

export function AgendaBeheer({
  status,
  eigenZichtbaar,
  fouten,
  open,
  onOpen,
  onEigen,
  onWijzig,
  onVernieuw,
  onOntkoppel,
  onKoppelApple
}: {
  status: ExternStatus | null;
  eigenZichtbaar: boolean;
  fouten: { accountId: string; melding: string }[];
  open: boolean;
  onOpen: (open: boolean) => void;
  onEigen: (zichtbaar: boolean) => void;
  onWijzig: (agenda: ExternAgenda, w: AgendaWijziging) => void;
  onVernieuw: (account: ExternAccount) => Promise<void>;
  onOntkoppel: (account: ExternAccount) => Promise<void>;
  onKoppelApple: (appleId: string, wachtwoord: string) => Promise<void>;
}) {
  const doos = useRef<HTMLDivElement>(null);
  const knop = useRef<HTMLButtonElement>(null);
  const [details, setDetails] = useState<string | null>(null);
  const [bezig, setBezig] = useState<string | null>(null);
  const [zekerWeg, setZekerWeg] = useState<string | null>(null);
  const [appleOpen, setAppleOpen] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    function buiten(e: PointerEvent) {
      const t = e.target as Node;
      if (doos.current && !doos.current.contains(t) && !knop.current?.contains(t)) onOpen(false);
    }
    function toets(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        onOpen(false);
        knop.current?.focus();
      }
    }
    const t = setTimeout(() => document.addEventListener('pointerdown', buiten), 0);
    document.addEventListener('keydown', toets);
    return () => {
      clearTimeout(t);
      document.removeEventListener('pointerdown', buiten);
      document.removeEventListener('keydown', toets);
    };
  }, [open, onOpen]);

  async function doe(sleutel: string, fn: () => Promise<void>) {
    setBezig(sleutel);
    try {
      await fn();
    } finally {
      setBezig(null);
    }
  }

  const apple = status?.apple ?? null;
  const appleAccounts = status?.accounts.filter((a) => a.bron === 'apple') ?? [];
  const google = status?.google ?? null;
  const googleAccounts = status?.accounts.filter((a) => a.bron === 'google') ?? [];

  return (
    <div className="ag-kal">
      <button
        ref={knop}
        type="button"
        className="db-knop ag-kal-knop"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => onOpen(!open)}
        title="Agenda's tonen, kleuren, Google en Apple Agenda koppelen"
      >
        <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
          <rect x="3.5" y="5" width="17" height="15" rx="2" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <path d="M3.5 9.5h17M8 3v4M16 3v4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
        <span>Agenda&rsquo;s</span>
        {(fouten.length > 0 || status?.accounts.some((a) => a.fout)) && <span className="ag-kal-let" aria-label="Er is iets mis met een koppeling" />}
      </button>
      {open && (
        <div ref={doos} className="ag-popover ag-kal-venster" role="dialog" aria-label="Agenda's">
          <p className="db-label ag-popover-titel">Agenda&rsquo;s</p>

          <ul className="ag-kal-lijst">
            <li className="ag-kal-item">
              <label className="ag-kal-regel">
                <input type="checkbox" checked={eigenZichtbaar} onChange={(e) => onEigen(e.target.checked)} />
                <span className="ag-kal-stip" style={{ '--ag-kleur': EIGEN_KLEUR } as React.CSSProperties} aria-hidden="true" />
                <span className="ag-kal-naam">
                  {EIGEN_NAAM}
                  <small>Afspraken uit het systeem</small>
                </span>
              </label>
            </li>
          </ul>
          <StudioLevantIcloud open={open} heeftApple={appleAccounts.length > 0} />

          {status?.accounts.map((acc) => {
            const melding = acc.fout ? 'De toegang werkt niet meer (wachtwoord ingetrokken?).' : fouten.find((f) => f.accountId === acc.id)?.melding;
            return (
              <section key={acc.id} className="ag-kal-account">
                <header className="ag-kal-account-kop">
                  <span className="ag-kal-account-naam" title={`${BRON_NAAM[acc.bron]} · ${acc.email}`}>
                    {acc.bron === 'apple' ? 'iCloud' : 'Google'} · {acc.email}
                  </span>
                  {zekerWeg === acc.id ? (
                    <span className="ag-kal-account-acties">
                      <button
                        type="button"
                        className="ag-link-knop ag-link-gevaar"
                        disabled={bezig === acc.id}
                        onClick={() => void doe(acc.id, () => onOntkoppel(acc)).then(() => setZekerWeg(null))}
                      >
                        Ja, ontkoppelen
                      </button>
                      <button type="button" className="ag-link-knop" onClick={() => setZekerWeg(null)}>
                        Nee
                      </button>
                    </span>
                  ) : (
                    <span className="ag-kal-account-acties">
                      {!acc.fout && (
                        <button
                          type="button"
                          className="ag-link-knop"
                          disabled={bezig === acc.id}
                          title="Nieuwe of verwijderde agenda's ophalen"
                          onClick={() => void doe(acc.id, () => onVernieuw(acc))}
                        >
                          {bezig === acc.id ? 'Bezig…' : 'Vernieuwen'}
                        </button>
                      )}
                      <button type="button" className="ag-link-knop" onClick={() => setZekerWeg(acc.id)}>
                        Ontkoppelen
                      </button>
                    </span>
                  )}
                </header>
                {melding && (
                  <div className="ag-kal-melding" role="alert">
                    <span>{melding}</span>
                    {acc.fout && acc.bron === 'google' && <KoppelKnop tekst="Opnieuw koppelen" klein />}
                    {acc.fout && acc.bron === 'apple' && (
                      <button type="button" className="ag-link-knop" onClick={() => setAppleOpen(acc.email)}>
                        Opnieuw koppelen
                      </button>
                    )}
                  </div>
                )}
                <ul className="ag-kal-lijst">
                  {acc.agendas.map((a) => (
                    <li key={a.id} className="ag-kal-item">
                      <div className="ag-kal-regel-rij">
                        <label className="ag-kal-regel">
                          <input type="checkbox" checked={a.zichtbaar} onChange={(e) => onWijzig(a, { zichtbaar: e.target.checked })} />
                          <span className="ag-kal-stip" style={{ '--ag-kleur': a.kleur } as React.CSSProperties} aria-hidden="true" />
                          <span className="ag-kal-naam">
                            {a.naam}
                            {!a.schrijfbaar && <small>Alleen lezen</small>}
                          </span>
                        </label>
                        <button
                          type="button"
                          className="ag-icoonknop ag-kal-meer"
                          aria-expanded={details === a.id}
                          aria-label={`Kleur en instellingen van ${a.naam}`}
                          title="Kleur en instellingen"
                          onClick={() => setDetails(details === a.id ? null : a.id)}
                        >
                          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                            <circle cx="6" cy="12" r="1.4" fill="currentColor" />
                            <circle cx="12" cy="12" r="1.4" fill="currentColor" />
                            <circle cx="18" cy="12" r="1.4" fill="currentColor" />
                          </svg>
                        </button>
                      </div>
                      {details === a.id && (
                        <div className="ag-kal-details">
                          <div className="ag-kal-kleuren" role="radiogroup" aria-label={`Kleur van ${a.naam}`}>
                            {KLEUREN.map((k) => (
                              <button
                                key={k.kleur}
                                type="button"
                                role="radio"
                                aria-checked={a.kleur === k.kleur}
                                aria-label={k.naam}
                                title={k.naam}
                                className="ag-kal-kleur"
                                style={{ '--ag-kleur': k.kleur } as React.CSSProperties}
                                onClick={() => onWijzig(a, { kleur: k.kleur })}
                              />
                            ))}
                          </div>
                          {a.bron === 'google' && (
                            <label className="ag-schakel ag-kal-feed">
                              <input type="checkbox" checked={a.inFeed} onChange={(e) => onWijzig(a, { inFeed: e.target.checked })} />
                              <span>
                                Ook in je agenda-link
                                <small>Apple Agenda op je iPhone en Mac (zet uit als die deze Google-agenda al toont)</small>
                              </span>
                            </label>
                          )}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}

          {google && !google.tabellen ? (
            <p className="ag-kal-uitleg">
              Google Agenda koppelen kan zodra migratie 0035 is uitgevoerd (<code>supabase/UITVOEREN_0035.sql</code> in de Supabase SQL Editor).
            </p>
          ) : google && !google.ingericht ? (
            <p className="ag-kal-uitleg">Google Agenda is nog niet ingericht op de server (GOOGLE_CLIENT_ID en GOOGLE_CLIENT_SECRET).</p>
          ) : google ? (
            <div className="ag-kal-voet">
              <KoppelKnop tekst={googleAccounts.length ? '+ Nog een Google-account' : 'Google Agenda koppelen'} primair={!googleAccounts.length && !appleAccounts.length} />
              {!googleAccounts.length && (
                <p className="ag-kal-uitleg">
                  Je afspraken uit Google (met Meet-links, beschrijving en gasten) verschijnen hier in hun eigen kleur. Je kunt ze hier ook maken,
                  wijzigen en verwijderen. Alleen jij ziet ze.
                </p>
              )}
            </div>
          ) : null}

          {apple && !apple.tabellen ? (
            <p className="ag-kal-uitleg">
              Apple Agenda koppelen kan zodra migratie 0040 is uitgevoerd (<code>supabase/UITVOEREN_0040.sql</code> in de Supabase SQL Editor).
            </p>
          ) : apple && !apple.ingericht ? (
            <p className="ag-kal-uitleg">Apple Agenda koppelen is nog niet ingericht op de server (MAIL_ENCRYPTION_KEY).</p>
          ) : apple ? (
            <div className="ag-kal-voet">
              {appleOpen !== null ? (
                <AppleKoppelen
                  standaardId={appleOpen}
                  onKlaar={async (id, ww) => {
                    await onKoppelApple(id, ww);
                    setAppleOpen(null);
                  }}
                  onAnnuleer={() => setAppleOpen(null)}
                />
              ) : (
                <>
                  <button type="button" className="db-knop" onClick={() => setAppleOpen('')}>
                    <AppleIcoon />
                    {appleAccounts.length ? '+ Nog een Apple ID' : 'Apple Agenda koppelen'}
                  </button>
                  {!appleAccounts.length && (
                    <p className="ag-kal-uitleg">
                      Je agenda&rsquo;s uit Apple Agenda (iCloud), zoals je werk- en privé-agenda, verschijnen hier in hun eigen kleur. Je kunt
                      er hier ook afspraken in zetten; die staan dan meteen op je iPhone. Alleen jij ziet ze.
                    </p>
                  )}
                </>
              )}
            </div>
          ) : null}

          <AgendaLink open={open} />
          <MeldingenInstelling />
        </div>
      )}
    </div>
  );
}

function AppleIcoon() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
      <path
        fill="currentColor"
        d="M16.4 12.6c0-2.5 2-3.7 2.1-3.8-1.2-1.7-3-1.9-3.6-2-1.5-.2-3 .9-3.7.9-.8 0-2-.9-3.2-.8-1.7 0-3.2 1-4 2.4-1.7 3-.4 7.4 1.2 9.8.8 1.2 1.8 2.5 3 2.4 1.2 0 1.7-.8 3.1-.8 1.5 0 1.9.8 3.2.8 1.3 0 2.1-1.2 2.9-2.4.9-1.4 1.3-2.7 1.3-2.8 0 0-2.5-1-2.3-3.7ZM14 5.2c.7-.8 1.1-1.9 1-3-1 0-2.1.7-2.8 1.5-.6.7-1.2 1.8-1 2.9 1.1.1 2.1-.6 2.8-1.4Z"
      />
    </svg>
  );
}

/** Het formulier om Apple Agenda te koppelen: Apple ID + app-specifiek wachtwoord. */
function AppleKoppelen({
  standaardId,
  onKlaar,
  onAnnuleer
}: {
  standaardId: string;
  onKlaar: (appleId: string, wachtwoord: string) => Promise<void>;
  onAnnuleer: () => void;
}) {
  const [appleId, setAppleId] = useState(standaardId);
  const [wachtwoord, setWachtwoord] = useState('');
  const [bezig, setBezig] = useState(false);
  const [fout, setFout] = useState<string | null>(null);

  async function verstuur(e: React.FormEvent) {
    e.preventDefault();
    setBezig(true);
    setFout(null);
    try {
      await onKlaar(appleId.trim(), wachtwoord);
      setWachtwoord('');
    } catch (err) {
      setFout(err instanceof Error ? err.message : 'Koppelen is niet gelukt.');
    } finally {
      setBezig(false);
    }
  }

  return (
    <form className="ag-apple" onSubmit={verstuur}>
      <p className="ag-apple-titel">
        <AppleIcoon /> Apple Agenda koppelen
      </p>
      <ol className="ag-apple-stappen">
        <li>
          Ga naar{' '}
          <a href="https://account.apple.com/account/manage" target="_blank" rel="noopener noreferrer">
            account.apple.com
          </a>{' '}
          en log in.
        </li>
        <li>
          Kies <strong>Inloggen en beveiliging</strong> → <strong>App-specifieke wachtwoorden</strong> en maak er een aan (bijvoorbeeld met de naam
          &ldquo;Studio Levant&rdquo;).
        </li>
        <li>Vul hieronder je Apple ID en dat wachtwoord in.</li>
      </ol>
      <label className="ag-label">
        Apple ID
        <input
          className="ag-veld"
          type="email"
          inputMode="email"
          autoComplete="username"
          placeholder="naam@icloud.com"
          value={appleId}
          onChange={(e) => setAppleId(e.target.value)}
          required
        />
      </label>
      <label className="ag-label">
        App-specifiek wachtwoord
        <input
          className="ag-veld"
          type="password"
          autoComplete="off"
          placeholder="xxxx-xxxx-xxxx-xxxx"
          value={wachtwoord}
          onChange={(e) => setWachtwoord(e.target.value)}
          required
        />
      </label>
      <p className="ag-uitleg">Niet je gewone Apple-wachtwoord. Het wordt versleuteld bewaard en alleen gebruikt voor je agenda.</p>
      {fout && (
        <p className="ag-fout" role="alert">
          {fout}
        </p>
      )}
      <div className="ag-apple-acties">
        <button type="submit" className="db-knop db-knop-primair" disabled={bezig || !appleId.trim() || !wachtwoord.trim()}>
          {bezig ? 'Koppelen…' : 'Koppelen'}
        </button>
        <button type="button" className="ag-link-knop" onClick={onAnnuleer} disabled={bezig}>
          Annuleren
        </button>
      </div>
    </form>
  );
}

const APP_NAAM: Record<string, string> = { apple: 'Apple Agenda', google: 'Google Agenda', outlook: 'Outlook', overig: 'je agenda-app' };

function geleden(iso: string | null): string {
  if (!iso) return '';
  const min = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (min < 2) return 'net';
  if (min < 60) return `${min} min geleden`;
  if (min < 48 * 60) return `${Math.round(min / 60)} uur geleden`;
  return `${Math.round(min / 1440)} dagen geleden`;
}

interface SlStatus {
  accountId: string;
  aan: boolean;
  gemaakt: boolean;
  gesynctOp: string | null;
  fout: string | null;
}

const tijdTekst = (iso: string) =>
  new Date(iso).toLocaleString('nl-NL', { timeZone: 'Europe/Amsterdam', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/**
 * De agenda "Studio Levant" in je iCloud (migratie 0046): het systeem zet je taken en afspraken
 * daar zelf in, zodat ze meteen op je iPhone, Mac en Watch staan. Aan zodra je Apple Agenda
 * koppelt; hier zie je of het goed gaat en zet je het uit.
 */
function StudioLevantIcloud({ open, heeftApple }: { open: boolean; heeftApple: boolean }) {
  const [sl, setSl] = useState<SlStatus | null | undefined>(undefined);
  const [bezig, setBezig] = useState(false);
  const [zekerUit, setZekerUit] = useState(false);
  const [fout, setFout] = useState('');

  useEffect(() => {
    if (!open) return;
    let weg = false;
    api<{ studioLevant: SlStatus | null }>('/api/apple-agenda/studio-levant')
      .then((r) => !weg && setSl(r.studioLevant))
      .catch(() => !weg && setSl(null));
    return () => {
      weg = true;
    };
  }, [open, heeftApple]);

  async function doe(init: RequestInit) {
    setBezig(true);
    setFout('');
    try {
      const r = await api<{ studioLevant: SlStatus | null }>('/api/apple-agenda/studio-levant', init);
      setSl(r.studioLevant);
      setZekerUit(false);
    } catch (e) {
      setFout(e instanceof Error ? e.message : 'Dat lukte niet.');
    } finally {
      setBezig(false);
    }
  }

  if (sl === undefined) return null;
  if (!sl) {
    return heeftApple ? null : (
      <p className="ag-kal-uitleg">Koppel hieronder Apple Agenda: dan zet het systeem deze agenda ook op je iPhone, Mac en Watch.</p>
    );
  }

  const melding = fout || sl.fout;
  return (
    <div className="ag-kal-sl">
      <label className="ag-schakel ag-kal-feed">
        <input
          type="checkbox"
          checked={sl.aan}
          disabled={bezig}
          onChange={(e) => (e.target.checked ? void doe({ method: 'PATCH', body: JSON.stringify({ aan: true }) }) : setZekerUit(true))}
        />
        <span>
          Ook op je iPhone (iCloud)
          <small>
            {!sl.aan
              ? 'Uit: je taken en afspraken staan niet in Apple Agenda.'
              : sl.gesynctOp
                ? `Agenda “Studio Levant” in iCloud · bijgewerkt ${tijdTekst(sl.gesynctOp)}`
                : 'Agenda “Studio Levant” wordt in je iCloud gezet…'}
          </small>
        </span>
      </label>
      {zekerUit && (
        <p className="ag-kal-uitleg">
          De agenda &ldquo;Studio Levant&rdquo; gaat dan uit je iCloud (niet uit het systeem).{' '}
          <button type="button" className="ag-link-knop ag-link-gevaar" disabled={bezig} onClick={() => void doe({ method: 'PATCH', body: JSON.stringify({ aan: false }) })}>
            Ja, uitzetten
          </button>{' '}
          <button type="button" className="ag-link-knop" onClick={() => setZekerUit(false)}>
            Nee
          </button>
        </p>
      )}
      {sl.aan && (
        <p className="ag-kal-uitleg">
          Wat je op je iPhone in &ldquo;Studio Levant&rdquo; zet of wijzigt, komt hier ook. Heb je de agenda-link ook nog als abonnement? Verwijder die
          dan op je iPhone, anders zie je alles dubbel.{' '}
          <button type="button" className="ag-link-knop" disabled={bezig} onClick={() => void doe({ method: 'POST' })}>
            {bezig ? 'Bezig…' : 'Nu bijwerken'}
          </button>
        </p>
      )}
      {melding && (
        <p className="ag-kal-uitleg ag-kal-fout" role="alert">
          {melding}
        </p>
      )}
    </div>
  );
}

/**
 * De agenda-link (ICS, migratie 0029): je taken en afspraken uit Studio Levant in Apple Agenda
 * (iPhone, Mac) of een andere agenda-app. Zelfde API als /agenda-koppelen (die blijft voor de
 * verplichte eerste keer). Een nieuwe link maakt de oude ongeldig; de link zelf zie je alleen
 * direct na het maken.
 */
function AgendaLink({ open }: { open: boolean }) {
  const [status, setStatus] = useState<FeedStatus | null>(null);
  const [pad, setPad] = useState<string | null>(null);
  const [zeker, setZeker] = useState(false);
  const [bezig, setBezig] = useState(false);
  const [fout, setFout] = useState('');
  const [gekopieerd, setGekopieerd] = useState(false);
  const [wacht, setWacht] = useState(false);

  useEffect(() => {
    if (!open) return;
    let weg = false;
    api<FeedStatus>('/api/account/agenda')
      .then((s) => !weg && setStatus(s))
      .catch(() => undefined);
    return () => {
      weg = true;
    };
  }, [open]);

  // Na "In Apple Agenda zetten": elke 3 s kijken of de agenda-app de link al ophaalde.
  useEffect(() => {
    if (!wacht || status?.gekoppeld) return;
    const t = setInterval(async () => {
      try {
        const s = await api<FeedStatus>('/api/account/agenda');
        if (s.gekoppeld) {
          setStatus(s);
          setWacht(false);
        }
      } catch {
        /* volgende ronde */
      }
    }, 3000);
    return () => clearInterval(t);
  }, [wacht, status?.gekoppeld]);

  if (!status?.ingericht) return null;
  const url = pad ? `${window.location.origin}${pad}` : '';
  const webcal = url.replace(/^https?:\/\//, 'webcal://');

  async function maak() {
    setBezig(true);
    setFout('');
    try {
      const r = await api<{ pad: string }>('/api/account/agenda', { method: 'POST', body: JSON.stringify({ actie: 'nieuw' }) });
      setPad(r.pad);
      setStatus((s) => s && { ...s, heeftLink: true, gekoppeld: false, client: null, laatstOpgehaald: null });
      setZeker(false);
    } catch (e) {
      setFout(e instanceof Error ? e.message : 'Link maken mislukt.');
    } finally {
      setBezig(false);
    }
  }

  async function kopieer() {
    try {
      await navigator.clipboard.writeText(url);
      setGekopieerd(true);
      setTimeout(() => setGekopieerd(false), 2000);
      setWacht(true);
    } catch {
      /* selecteer handmatig */
    }
  }

  return (
    <section className="ag-kal-sectie" aria-label="Agenda-link">
      <p className="ag-kal-sectie-kop">Studio Levant in je agenda-app</p>
      <p className="ag-kal-uitleg">
        {status.gekoppeld
          ? `Gekoppeld met ${APP_NAAM[status.client ?? 'overig']}${status.laatstOpgehaald ? `, bijgewerkt ${geleden(status.laatstOpgehaald)}` : ''}.`
          : 'Je taken en afspraken uit Studio Levant in Apple Agenda op je iPhone en Mac, of een andere agenda-app.'}
      </p>
      {!pad ? (
        zeker ? (
          <div className="ag-kal-acties">
            <span className="ag-kal-uitleg">De huidige link stopt dan.</span>
            <button type="button" className="ag-link-knop" disabled={bezig} onClick={() => void maak()}>
              Ja, nieuwe link
            </button>
            <button type="button" className="ag-link-knop" onClick={() => setZeker(false)}>
              Nee
            </button>
          </div>
        ) : (
          <div className="ag-kal-acties">
            <button type="button" className="db-knop" disabled={bezig} onClick={() => (status.heeftLink ? setZeker(true) : void maak())}>
              {status.gekoppeld ? 'Opnieuw koppelen' : 'Koppelen met Apple Agenda'}
            </button>
          </div>
        )
      ) : (
        <>
          <div className="ag-kal-acties">
            <a className="db-knop db-knop-primair" href={webcal} onClick={() => setWacht(true)}>
              In Apple Agenda zetten
            </a>
            <button type="button" className="db-knop" onClick={() => void kopieer()}>
              {gekopieerd ? 'Gekopieerd' : 'Link kopiëren'}
            </button>
          </div>
          <p className="ag-kal-uitleg">
            {status.gekoppeld
              ? `Gekoppeld met ${APP_NAAM[status.client ?? 'overig']}.`
              : wacht
                ? 'Wachten tot je agenda-app de link ophaalt… (kies daar ‘Abonneer’)'
                : 'Op de iPhone of Mac: tik op ‘In Apple Agenda zetten’ en kies ‘Abonneer’. Andere app: kopieer de link en voeg hem toe als agenda-abonnement (deel hem met niemand).'}
          </p>
        </>
      )}
      {fout && (
        <p className="ag-kal-melding" role="alert">
          {fout}
        </p>
      )}
    </section>
  );
}

/** Meldingen 10 en 1 minuut vóór een afspraak (components/agenda/AfspraakMeldingen). */
function MeldingenInstelling() {
  const { aan, toestemming } = useMeldingen();
  const beltoon = useBeltoon();
  const [bezig, setBezig] = useState(false);

  async function zet(nieuw: boolean) {
    setBezig(true);
    try {
      await zetMeldingen(nieuw);
    } finally {
      setBezig(false);
    }
  }

  function test(minuten: 10 | 1) {
    speelGeluid(minuten);
    try {
      new Notification(minuten === 10 ? 'Over 10 minuten: Voorbeeldafspraak' : 'Over 1 minuut: Voorbeeldafspraak', {
        body: 'Zo ziet een melding eruit (met dit geluid).',
        tag: `sl-test-${minuten}`,
        icon: '/brand/app/apple-touch-icon.png',
        silent: true
      });
    } catch {
      /* alleen het geluid */
    }
  }

  return (
    <section className="ag-kal-sectie" aria-label="Meldingen">
      <p className="ag-kal-sectie-kop">Meldingen</p>
      {toestemming === 'niet-ondersteund' ? (
        <p className="ag-kal-uitleg">Deze browser kan geen meldingen tonen.</p>
      ) : (
        <>
          <label className="ag-schakel ag-kal-feed">
            <input type="checkbox" checked={aan} disabled={bezig || toestemming === 'denied'} onChange={(e) => void zet(e.target.checked)} />
            <span>
              Melding 10 minuten en 1 minuut vóór een afspraak
              <small>Met een eigen geluid. Werkt zolang het dashboard ergens in een tabblad open staat.</small>
            </span>
          </label>
          {toestemming === 'denied' && (
            <p className="ag-kal-melding">
              Meldingen zijn geblokkeerd in je browser. Sta ze toe via het slotje links in de adresbalk en zet ze daarna hier aan.
            </p>
          )}
          {aan && (
            <label className="ag-kal-beltoon">
              <span>Geluid 10 minuten vooraf</span>
              <Kies
                className="ag-veld"
                value={beltoon}
                onChange={(e) => {
                  const b = e.target.value as Beltoon;
                  zetBeltoon(b);
                  speelGeluid(10, b);
                }}
              >
                {BELTONEN.map((b) => (
                  <option key={b.waarde} value={b.waarde}>
                    {b.label}
                  </option>
                ))}
              </Kies>
            </label>
          )}
          {aan && (
            <div className="ag-kal-acties">
              <span className="ag-kal-uitleg">Proberen:</span>
              <button type="button" className="ag-link-knop" onClick={() => test(10)}>
                10 minuten
              </button>
              <button type="button" className="ag-link-knop" onClick={() => test(1)}>
                1 minuut
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

/** Formulier-knop naar Google (POST, zodat de koppeling nooit via een link te starten is). */
function KoppelKnop({ tekst, primair, klein }: { tekst: string; primair?: boolean; klein?: boolean }) {
  return (
    <form method="post" action="/api/google-agenda/koppelen" className="ag-kal-koppel">
      <button type="submit" className={klein ? 'ag-link-knop' : `db-knop${primair ? ' db-knop-primair' : ''}`}>
        {!klein && (
          <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
            <path
              d="M21.6 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.4a4.6 4.6 0 0 1-2 3v2.5h3.2c1.9-1.7 3-4.3 3-7.3Z"
              fill="currentColor"
              opacity=".9"
            />
            <path d="M12 22c2.7 0 5-.9 6.6-2.4l-3.2-2.5c-.9.6-2 1-3.4 1-2.6 0-4.8-1.8-5.6-4.1H3.1v2.6A10 10 0 0 0 12 22Z" fill="currentColor" opacity=".7" />
            <path d="M6.4 14c-.2-.6-.3-1.3-.3-2s.1-1.4.3-2V7.4H3.1a10 10 0 0 0 0 9.2L6.4 14Z" fill="currentColor" opacity=".5" />
            <path d="M12 5.9c1.5 0 2.8.5 3.8 1.5l2.9-2.9A10 10 0 0 0 3.1 7.4L6.4 10C7.2 7.7 9.4 5.9 12 5.9Z" fill="currentColor" opacity=".8" />
          </svg>
        )}
        {tekst}
      </button>
    </form>
  );
}
