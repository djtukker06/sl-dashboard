'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { schoneInhoud, veiligeUrl, type Inhoud } from '@/lib/delen/kern';
import { bereidOpenen, CODE_LENGTE, CODE_TEKENS, ontsleutel, schoneCode } from '@/lib/delen/sleutel';

// De klant opent hier de gedeelde gegevens. De sleutel staat achter de # van de link (komt
// nooit bij de server); met de code leidt de browser daaruit de toegang af. Pas bij de juiste
// toegang geeft de server één keer de versleutelde inhoud, en die wordt hier geopend.

type Fase = { soort: 'code' } | { soort: 'bezig' } | { soort: 'open'; inhoud: Inhoud } | { soort: 'dicht'; titel: string; tekst: string };

const DICHT: Record<string, { titel: string; tekst: string }> = {
  geopend: { titel: 'Deze link is al geopend', tekst: 'De gegevens zijn één keer bekeken en daarna verwijderd. Heb jij ze niet geopend? Laat het Studio Levant direct weten.' },
  verlopen: { titel: 'Deze link is verlopen', tekst: 'De gegevens zijn verwijderd. Vraag Studio Levant om een nieuwe link.' },
  ingetrokken: { titel: 'Deze link is ingetrokken', tekst: 'Studio Levant heeft deze link ingetrokken en de gegevens verwijderd.' },
  geblokkeerd: { titel: 'Deze link is geblokkeerd', tekst: 'Er is te vaak een onjuiste code ingevuld. Daarom zijn de gegevens verwijderd. Vraag Studio Levant om een nieuwe link.' },
  onbekend: { titel: 'Deze link werkt niet', tekst: 'Controleer of je de hele link hebt geopend.' }
};

const leesHash = () => window.location.hash.slice(1);
const abonneer = (f: () => void) => {
  window.addEventListener('hashchange', f);
  return () => window.removeEventListener('hashchange', f);
};

/** "abcd efgh" → "ABCD-EFGH" tijdens het typen. */
function opmaak(invoer: string): string {
  const c = invoer
    .toUpperCase()
    .split('')
    .filter((t) => CODE_TEKENS.includes(t))
    .join('')
    .slice(0, CODE_LENGTE);
  return c.length > 4 ? `${c.slice(0, 4)}-${c.slice(4)}` : c;
}

export function VeiligOpenen({ token, salt, iteraties, geldigTot, pogingenOver }: { token: string; salt: string; iteraties: number; geldigTot: string; pogingenOver: number }) {
  const sleutelUitLink = useSyncExternalStore(abonneer, leesHash, () => null);
  // Na het openen halen we de sleutel uit de adresbalk; dan blijft de laatst gelezen waarde staan.
  const [vast, setVast] = useState<string | null>(null);
  const linkSleutel = vast ?? sleutelUitLink;
  const [fase, setFase] = useState<Fase>({ soort: 'code' });
  const [code, setCode] = useState('');
  const [fout, setFout] = useState('');
  const veld = useRef<HTMLInputElement>(null);

  const open = fase.soort === 'open';
  useEffect(() => {
    if (!open) return;
    // Waarschuwen bij sluiten of verversen: daarna zijn de gegevens echt weg.
    const w = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', w);
    return () => window.removeEventListener('beforeunload', w);
  }, [open]);

  if (linkSleutel === null) return <p className="ot-klein">Even laden…</p>;
  if (!/^[A-Za-z0-9_-]{43}$/.test(linkSleutel) && fase.soort !== 'open') {
    return (
      <>
        <h1>De link is niet compleet</h1>
        <p>Het laatste deel van de link (na het #-teken) ontbreekt. Kopieer de hele link uit het bericht van Studio Levant en plak hem in de adresbalk.</p>
      </>
    );
  }

  async function openen() {
    if (fase.soort === 'bezig') return;
    const c = schoneCode(code);
    if (!c) {
      setFout(`Vul de code van ${CODE_LENGTE} tekens in die je van Studio Levant hebt gekregen.`);
      veld.current?.focus();
      return;
    }
    setFout('');
    setFase({ soort: 'bezig' });
    try {
      const { toegang, sleutel } = await bereidOpenen({ linkSleutel: linkSleutel!, code: c, salt, iteraties });
      let res: Response;
      try {
        res = await fetch(`/api/veilig/${token}/openen`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ toegang }), cache: 'no-store' });
      } catch {
        throw new Error('Geen verbinding. Controleer je internet en probeer het opnieuw.');
      }
      const d = (await res.json().catch(() => null)) as { iv?: string; data?: string; error?: string; code?: string } | null;
      if (!res.ok || !d?.iv || !d.data) {
        const dicht = d?.code ? DICHT[d.code] : undefined;
        if (dicht) {
          setFase({ soort: 'dicht', ...dicht });
          return;
        }
        throw new Error(d?.error || 'Er ging iets mis. Probeer het opnieuw.');
      }
      let inhoud: Inhoud;
      try {
        inhoud = schoneInhoud(await ontsleutel(sleutel, token, d.iv, d.data));
      } catch {
        setFase({ soort: 'dicht', titel: 'De gegevens konden niet worden geopend', tekst: 'De link lijkt beschadigd. Vraag Studio Levant om een nieuwe link.' });
        return;
      }
      setVast(linkSleutel);
      // De sleutel uit de adresbalk (en de geschiedenis) halen: hij heeft geen nut meer.
      window.history.replaceState(null, '', window.location.pathname);
      setFase({ soort: 'open', inhoud });
    } catch (e) {
      setFase({ soort: 'code' });
      setFout(e instanceof Error ? e.message : 'Er ging iets mis.');
      setCode('');
      setTimeout(() => veld.current?.focus(), 0);
    }
  }

  if (fase.soort === 'dicht') {
    return (
      <>
        <h1>{fase.titel}</h1>
        <p>{fase.tekst}</p>
      </>
    );
  }

  if (fase.soort === 'open') return <Gegevens inhoud={fase.inhoud} />;

  const bezig = fase.soort === 'bezig';
  return (
    <>
      <svg className="vl-slot" viewBox="0 0 48 48" width="48" height="48" aria-hidden="true">
        <rect x="9" y="21" width="30" height="21" rx="4" />
        <path d="M16 21v-6a8 8 0 0 1 16 0v6" />
        <circle cx="24" cy="31" r="2.6" />
      </svg>
      <h1>Er zijn gegevens met je gedeeld</h1>
      <p>Studio Levant heeft inloggegevens veilig met je gedeeld. Vul de code in die je los van deze link hebt gekregen.</p>
      <div className="vl-let-op">
        <strong>Je kunt dit maar één keer openen.</strong> Daarna worden de gegevens direct verwijderd. Zet ze meteen in je wachtwoordmanager of schrijf ze op.
      </div>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void openen();
        }}
      >
        <label className="ot-veld">
          <span>Code</span>
          <input
            ref={veld}
            className="ot-code vl-code"
            autoComplete="off"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            placeholder="XXXX-XXXX"
            maxLength={CODE_LENGTE + 1}
            value={code}
            readOnly={bezig}
            aria-invalid={Boolean(fout)}
            aria-describedby={fout ? 'vl-fout' : 'vl-hint'}
            onChange={(e) => setCode(opmaak(e.target.value))}
          />
        </label>
        <button type="submit" className="ot-knop" disabled={bezig}>
          {bezig ? 'Controleren…' : 'Gegevens openen'}
        </button>
        <p id="vl-hint" className="ot-klein">
          Geldig tot {geldigTot}. {pogingenOver < 5 ? `Nog ${pogingenOver} ${pogingenOver === 1 ? 'poging' : 'pogingen'}.` : 'Na 5 onjuiste codes worden de gegevens verwijderd.'}
        </p>
      </form>
      {fout && (
        <p id="vl-fout" className="ot-fout" role="alert">
          {fout}
        </p>
      )}
    </>
  );
}

function Gegevens({ inhoud }: { inhoud: Inhoud }) {
  return (
    <>
      <h1>Je gegevens</h1>
      <div className="vl-let-op" role="status">
        <strong>Deze gegevens zijn nu van onze server verwijderd.</strong> Sluit of ververs je deze pagina, dan zijn ze ook hier weg. Bewaar ze dus eerst.
      </div>
      {inhoud.bericht && <p className="vl-bericht">{inhoud.bericht}</p>}
      {inhoud.items.length === 0 && <p>Er staan geen gegevens in deze link.</p>}
      {inhoud.items.map((item, i) => {
        const href = item.url ? veiligeUrl(item.url) : null;
        return (
          <section key={i} className="vl-item" aria-label={item.label || `Login ${i + 1}`}>
            {(item.label || inhoud.items.length > 1) && <h2>{item.label || `Login ${i + 1}`}</h2>}
            {item.url && (
              <Regel label="Website">
                {href ? (
                  <a href={href} target="_blank" rel="noopener noreferrer">
                    {item.url}
                  </a>
                ) : (
                  <span>{item.url}</span>
                )}
              </Regel>
            )}
            {item.gebruiker && (
              <Regel label="Gebruikersnaam" kopie={item.gebruiker}>
                <span className="vl-waarde">{item.gebruiker}</span>
              </Regel>
            )}
            {item.wachtwoord && <Wachtwoord waarde={item.wachtwoord} />}
            {item.notitie && (
              <Regel label="Notitie">
                <span className="vl-notitie">{item.notitie}</span>
              </Regel>
            )}
          </section>
        );
      })}
    </>
  );
}

function Regel({ label, kopie, children }: { label: string; kopie?: string; children: React.ReactNode }) {
  return (
    <div className="vl-regel">
      <span className="vl-label">{label}</span>
      <div className="vl-rij">
        {children}
        {kopie !== undefined && <Kopieer waarde={kopie} label={label} />}
      </div>
    </div>
  );
}

function Wachtwoord({ waarde }: { waarde: string }) {
  const [zien, setZien] = useState(false);
  return (
    <Regel label="Wachtwoord" kopie={waarde}>
      <span className="vl-waarde vl-geheim">{zien ? waarde : '•'.repeat(Math.min(16, Math.max(8, waarde.length)))}</span>
      <button type="button" className="vl-knopje" aria-pressed={zien} onClick={() => setZien((z) => !z)}>
        {zien ? 'Verberg' : 'Toon'}
      </button>
    </Regel>
  );
}

function Kopieer({ waarde, label }: { waarde: string; label: string }) {
  const [klaar, setKlaar] = useState(false);
  return (
    <button
      type="button"
      className="vl-knopje"
      aria-label={`${label} kopiëren`}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(waarde);
          setKlaar(true);
          setTimeout(() => setKlaar(false), 2000);
        } catch {
          // Geen klembord: de waarde staat zichtbaar (of via Toon) en is te selecteren.
        }
      }}
    >
      <span aria-live="polite">{klaar ? 'Gekopieerd' : 'Kopieer'}</span>
    </button>
  );
}
