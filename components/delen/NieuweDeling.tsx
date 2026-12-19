'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { GELDIGHEID, itemLeeg, leegItem, MAX_ITEMS, schoneInhoud, STANDAARD_UREN, VELD_MAX, type Item } from '@/lib/delen/kern';
import { toonCode, versleutel } from '@/lib/delen/sleutel';

// Nieuwe deellink. Alles wordt HIER, in de browser, versleuteld; naar de server gaan alleen
// versleutelde bytes en hashes. De link (met de sleutel achter de #) en de code bestaan alleen
// in dit scherm: na het sluiten kan niemand ze nog opvragen, ook het team niet.

interface Klaar {
  link: string;
  code: string;
  naam: string;
  geldig: string;
}

const WW_TEKENS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*?-_+=';

function sterkWachtwoord(lengte = 20): string {
  const n = WW_TEKENS.length;
  const grens = 256 - (256 % n);
  let uit = '';
  while (uit.length < lengte) {
    for (const b of crypto.getRandomValues(new Uint8Array(32))) if (b < grens && uit.length < lengte) uit += WW_TEKENS[b % n];
  }
  return uit;
}

export function NieuweDeling({ basis }: { basis: string | null }) {
  const router = useRouter();
  const [naam, setNaam] = useState('');
  const [items, setItems] = useState<Item[]>([{ ...leegItem(), label: 'WordPress' }]);
  const [bericht, setBericht] = useState('');
  const [uren, setUren] = useState<number>(STANDAARD_UREN);
  const [bezig, setBezig] = useState(false);
  const [fout, setFout] = useState('');
  const [naamFout, setNaamFout] = useState(false);
  const [klaar, setKlaar] = useState<Klaar | null>(null);
  const naamVeld = useRef<HTMLInputElement>(null);

  const zet = (i: number, veld: keyof Item, waarde: string) => setItems((lijst) => lijst.map((it, j) => (j === i ? { ...it, [veld]: waarde } : it)));

  function opnieuw() {
    setNaam('');
    setItems([{ ...leegItem(), label: 'WordPress' }]);
    setBericht('');
    setUren(STANDAARD_UREN);
    setFout('');
    setKlaar(null);
    setTimeout(() => naamVeld.current?.focus(), 0);
  }

  async function maak() {
    if (bezig) return;
    setFout('');
    if (!naam.trim()) {
      setNaamFout(true);
      setFout('Geef de deellink een naam, zodat je hem in het overzicht terugvindt.');
      naamVeld.current?.focus();
      return;
    }
    const inhoud = schoneInhoud({ v: 1, bericht, items });
    if (!inhoud.items.length) {
      setFout('Vul minstens één login in.');
      return;
    }
    setBezig(true);
    try {
      const { server, maker } = await versleutel(inhoud);
      const res = await fetch('/api/delen', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ naam, uren, ...server }),
        cache: 'no-store'
      }).catch(() => null);
      if (!res) throw new Error('Geen verbinding. Controleer je internet en probeer het opnieuw.');
      const d = (await res.json().catch(() => null)) as { error?: string; code?: string } | null;
      if (res.status === 401 || d?.code === 'niet_ingelogd') {
        router.push(`/login?next=${encodeURIComponent('/delen/nieuw')}`);
        return;
      }
      if (!res.ok) throw new Error(d?.error || 'Er ging iets mis. Probeer het opnieuw.');
      const origin = (basis || window.location.origin).replace(/\/$/, '');
      setKlaar({
        link: `${origin}/veilig/${maker.token}#${maker.linkSleutel}`,
        code: toonCode(maker.code),
        naam: naam.trim(),
        geldig: GELDIGHEID.find((g) => g.uren === uren)!.label
      });
      // De inloggegevens niet langer dan nodig in het geheugen van deze pagina.
      setItems([leegItem()]);
      setBericht('');
    } catch (e) {
      setFout(e instanceof Error ? e.message : 'Er ging iets mis.');
    } finally {
      setBezig(false);
    }
  }

  if (klaar) return <Resultaat klaar={klaar} opnieuw={opnieuw} />;

  return (
    <form
      className="dl-form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void maak();
      }}
    >
      <div className="dl-uitleg">
        <p>
          Wat je hier invult, wordt in je browser versleuteld voordat het wordt opgeslagen. De klant krijgt een link en opent die met een code die jij apart stuurt.
          Na één keer openen zijn de gegevens weg.
        </p>
      </div>

      <div className="dc-veld">
        <label htmlFor="dl-naam">
          Naam <em>(alleen voor jullie, in het overzicht)</em>
        </label>
        <input
          id="dl-naam"
          ref={naamVeld}
          className="ag-veld"
          maxLength={120}
          placeholder="bv. WordPress-login Bakkerij Jansen"
          value={naam}
          aria-invalid={naamFout}
          onChange={(e) => {
            setNaam(e.target.value);
            setNaamFout(false);
          }}
        />
      </div>

      {items.map((item, i) => (
        <fieldset key={i} className="dl-item">
          <legend className="dl-item-kop">
            <span>{items.length > 1 ? `Login ${i + 1}` : 'Login'}</span>
            {items.length > 1 && (
              <button type="button" className="dl-tekstknop" onClick={() => setItems((l) => l.filter((_, j) => j !== i))}>
                Verwijderen
              </button>
            )}
          </legend>
          <div className="dl-raster">
            <Veld id={`dl-label-${i}`} label="Wat is het?" placeholder="bv. WordPress, hosting, e-mail" max={VELD_MAX.label} waarde={item.label} zet={(v) => zet(i, 'label', v)} />
            <Veld id={`dl-url-${i}`} label="Website of inlogpagina" placeholder="bv. bakkerijjansen.nl/wp-admin" max={VELD_MAX.url} waarde={item.url} zet={(v) => zet(i, 'url', v)} type="url" />
            <Veld id={`dl-gebruiker-${i}`} label="Gebruikersnaam of e-mail" max={VELD_MAX.gebruiker} waarde={item.gebruiker} zet={(v) => zet(i, 'gebruiker', v)} />
            <div className="dc-veld">
              <label htmlFor={`dl-ww-${i}`}>Wachtwoord</label>
              <div className="dl-ww">
                <input
                  id={`dl-ww-${i}`}
                  className="ag-veld dl-mono"
                  maxLength={VELD_MAX.wachtwoord}
                  autoComplete="off"
                  spellCheck={false}
                  data-1p-ignore
                  data-lpignore="true"
                  value={item.wachtwoord}
                  onChange={(e) => zet(i, 'wachtwoord', e.target.value)}
                />
                <button type="button" className="db-knop" onClick={() => zet(i, 'wachtwoord', sterkWachtwoord())}>
                  Genereer
                </button>
              </div>
            </div>
          </div>
          <div className="dc-veld">
            <label htmlFor={`dl-notitie-${i}`}>
              Notitie <em>(optioneel, ook versleuteld)</em>
            </label>
            <textarea id={`dl-notitie-${i}`} className="ag-veld" rows={2} maxLength={VELD_MAX.notitie} value={item.notitie} onChange={(e) => zet(i, 'notitie', e.target.value)} />
          </div>
        </fieldset>
      ))}
      {items.length < MAX_ITEMS && (
        <button type="button" className="db-knop dl-erbij" onClick={() => setItems((l) => [...l, leegItem()])} disabled={items.some(itemLeeg)}>
          + Nog een login
        </button>
      )}

      <div className="dc-veld">
        <label htmlFor="dl-bericht">
          Bericht aan de klant <em>(optioneel, ook versleuteld)</em>
        </label>
        <textarea
          id="dl-bericht"
          className="ag-veld"
          rows={3}
          maxLength={VELD_MAX.bericht}
          placeholder="bv. Hier zijn de gegevens van je nieuwe website. Wijzig het wachtwoord na de eerste keer inloggen."
          value={bericht}
          onChange={(e) => setBericht(e.target.value)}
        />
      </div>

      <div className="dc-veld">
        <span id="dl-geldig">Link geldig</span>
        <div className="ag-segment" role="group" aria-labelledby="dl-geldig">
          {GELDIGHEID.map((g) => (
            <button key={g.uren} type="button" className={uren === g.uren ? 'is-aan' : ''} aria-pressed={uren === g.uren} onClick={() => setUren(g.uren)}>
              {g.label}
            </button>
          ))}
        </div>
        <p className="dc-hint">Niet geopend binnen deze tijd? Dan worden de gegevens automatisch verwijderd.</p>
      </div>

      {fout && (
        <p className="dl-fout" role="alert">
          {fout}
        </p>
      )}
      <div className="dl-acties">
        <button type="submit" className="db-knop db-knop-primair" disabled={bezig}>
          {bezig ? 'Versleutelen…' : 'Versleutel en maak link'}
        </button>
        <Link href="/delen" className="db-knop">
          Annuleren
        </Link>
      </div>
    </form>
  );
}

function Veld({ id, label, waarde, zet, max, placeholder, type = 'text' }: { id: string; label: string; waarde: string; zet: (v: string) => void; max: number; placeholder?: string; type?: string }) {
  return (
    <div className="dc-veld">
      <label htmlFor={id}>{label}</label>
      <input id={id} className="ag-veld" type={type} maxLength={max} placeholder={placeholder} autoComplete="off" value={waarde} onChange={(e) => zet(e.target.value)} />
    </div>
  );
}

function Resultaat({ klaar, opnieuw }: { klaar: Klaar; opnieuw: () => void }) {
  return (
    <div className="dl-klaar">
      <div className="dl-klaar-kop">
        <h2>Deellink klaar: {klaar.naam}</h2>
        <p>Geldig {klaar.geldig}, één keer te openen.</p>
      </div>
      <div className="dc-let-op" role="status">
        <strong>Je ziet de link en de code alleen nu.</strong> Ze worden nergens bewaard, ook niet bij ons. Kopieer ze voordat je dit scherm sluit. Kwijt? Maak een nieuwe
        deellink.
      </div>
      <div className="dl-stap">
        <span className="dl-stapnr">1</span>
        <div>
          <h3>Stuur de link</h3>
          <p className="dc-hint">Bijvoorbeeld per e-mail.</p>
          <KopieerVeld waarde={klaar.link} label="Link" />
        </div>
      </div>
      <div className="dl-stap">
        <span className="dl-stapnr">2</span>
        <div>
          <h3>Stuur de code apart</h3>
          <p className="dc-hint">Via een ander kanaal, bijvoorbeeld WhatsApp of sms. Nooit in hetzelfde bericht als de link.</p>
          <KopieerVeld waarde={klaar.code} label="Code" groot />
        </div>
      </div>
      <div className="dl-acties">
        <button type="button" className="db-knop db-knop-primair" onClick={opnieuw}>
          Nog een deellink
        </button>
        <Link href="/delen" className="db-knop">
          Naar het overzicht
        </Link>
      </div>
    </div>
  );
}

function KopieerVeld({ waarde, label, groot }: { waarde: string; label: string; groot?: boolean }) {
  const veld = useRef<HTMLInputElement>(null);
  const [gekopieerd, setGekopieerd] = useState(false);
  return (
    <div className="dl-kopie">
      <input ref={veld} className={`ag-veld${groot ? ' dl-code' : ' dl-mono'}`} readOnly value={waarde} aria-label={label} onFocus={(e) => e.currentTarget.select()} />
      <button
        type="button"
        className="db-knop"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(waarde);
            setGekopieerd(true);
            setTimeout(() => setGekopieerd(false), 2500);
          } catch {
            veld.current?.select();
          }
        }}
      >
        <span aria-live="polite">{gekopieerd ? 'Gekopieerd' : `Kopieer ${label.toLowerCase()}`}</span>
      </button>
    </div>
  );
}
