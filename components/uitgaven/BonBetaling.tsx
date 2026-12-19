'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { bkApi, BkApiFout } from '@/lib/boekhouding/client';
import { formatCenten } from '@/lib/boekhouding/kern/geld';
import { korteDatumNL } from '@/lib/uitgaven/model';
import type { BonBetaling as Betaling, BankRegelKort, BonOverride } from '@/lib/boekhouding/bon-betaling';

// Onder het boekingsformulier van een bonnetje: staat deze uitgave al in de bank?
//   - Nog niet geboekt: we zoeken (met de waarden uit het formulier) bankregels die deze uitgave
//     al zijn. Gevonden → "Koppelen" boekt het bonnetje en koppelt het aan die bankregel; dan
//     komen kosten en btw uit het bonnetje en telt de uitgave niet dubbel. Ook een waarschuwing
//     als hetzelfde bonnetje al eerder geboekt lijkt.
//   - Geboekt: de gekoppelde bankregel, of de beste kandidaten.
//   - Altijd: "Zelf een bankregel kiezen" (handmatig koppelen, met zoeken).
// Zonder toegang tot de boekhouding (403) of zonder ingerichte boekhouding toont dit blok niets.

type Staat = { soort: 'laden' } | { soort: 'klaar'; b: Betaling } | { soort: 'niets' } | { soort: 'fout'; tekst: string };

export function BonBetaling({
  uitgaveId,
  versie,
  concept,
  waarden,
  voorKoppelen,
  naKoppelen,
  onSuggesties
}: {
  uitgaveId: string;
  /** Hoger = opnieuw laden (na boeken of opslaan). */
  versie: number;
  concept: boolean;
  /** Nog niet opgeslagen formulierwaarden (alleen bij een concept). */
  waarden?: BonOverride;
  /** Bij een concept: eerst boeken (opslaan als verwerkt). false = niet gelukt (melding staat al in het paneel). */
  voorKoppelen?: () => Promise<boolean>;
  /** Na een poging tot koppelen bij een concept (ok = gekoppeld; anders terug naar concept). */
  naKoppelen?: (ok: boolean) => Promise<void> | void;
  /** Aantal bankregels dat waarschijnlijk deze uitgave is (voor de waarschuwing bij "Boeken"). */
  onSuggesties?: (aantal: number) => void;
}) {
  const [staat, setStaat] = useState<Staat>({ soort: 'laden' });
  const [herlaad, setHerlaad] = useState(0);
  const [bezig, setBezig] = useState<string | null>(null);
  const [fout, setFout] = useState('');
  const [zelf, setZelf] = useState(false);
  const [zoek, setZoek] = useState('');

  const query = useMemo(() => {
    const p = new URLSearchParams({ uitgave: uitgaveId });
    if (concept && waarden) for (const [k, v] of Object.entries(waarden)) if (v !== undefined && v !== null) p.set(k, String(v));
    return p.toString();
  }, [uitgaveId, concept, waarden]);

  useEffect(() => {
    let actief = true;
    // Even wachten terwijl er getypt wordt.
    const t = window.setTimeout(() => {
      bkApi<{ betaling: Betaling }>(`/api/boekhouding/bon-betaling?${query}`)
        .then(({ betaling }) => {
          if (!actief) return;
          setStaat({ soort: 'klaar', b: betaling });
          onSuggesties?.(betaling.concept ? betaling.suggesties.length : 0);
        })
        .catch((e: BkApiFout) => {
          if (!actief) return;
          // Geen boekhoudrechten, nog niet ingericht of (nog) niet gevonden: blok weglaten.
          if ([403, 404, 503].includes(e.status)) setStaat({ soort: 'niets' });
          else setStaat({ soort: 'fout', tekst: e.message || 'Bankregels laden mislukt.' });
        });
    }, 350);
    return () => {
      actief = false;
      window.clearTimeout(t);
    };
    // onSuggesties is een callback van de ouder; alleen opnieuw laden als de vraag verandert.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, versie, herlaad]);

  async function koppel(r: BankRegelKort) {
    setBezig(r.boekingId);
    setFout('');
    if (concept && voorKoppelen && !(await voorKoppelen())) {
      setBezig(null);
      return;
    }
    let ok = false;
    try {
      await bkApi('/api/boekhouding/koppelingen', { method: 'POST', body: { boekingId: r.boekingId, bron: 'uitgave', bronId: uitgaveId, bedrag: r.bedrag } });
      ok = true;
      setZelf(false);
      setZoek('');
    } catch (e) {
      setFout((e as Error).message);
    }
    if (concept) await naKoppelen?.(ok);
    setHerlaad((n) => n + 1);
    setBezig(null);
  }

  if (staat.soort === 'niets') return null;
  if (staat.soort === 'laden') return <p className="ug-betaling-noot">Zoeken in de bank…</p>;
  if (staat.soort === 'fout') return <p className="ug-betaling-noot">{staat.tekst}</p>;

  const { b } = staat;
  const ontbreekt = b.teltNiet === 'datum of bedrag ontbreekt';
  return (
    <section className="ug-betaling" aria-label={concept ? 'Staat deze uitgave al in de bank?' : 'Betaling'}>
      <p className="db-label">{concept ? 'Al in de bank?' : 'Betaling'}</p>

      {b.dubbel.map((d) => (
        <p key={d.id} className="ug-betaling-let-op" role="status">
          <strong>Al geboekt?</strong> Er is al een geboekt bonnetje van {d.leverancier || 'onbekend'}
          {d.datum ? ` (${korteDatumNL(d.datum)})` : ''}
          {d.totaal !== null ? ` van ${formatCenten(d.totaal)}` : ''}.{' '}
          <Link href={`/boekhouding/bonnetjes?uitgave=${d.id}`}>Bekijken</Link>
        </p>
      ))}

      {b.gekoppeld.map((r) => (
        <div key={r.boekingId} className="ug-betaling-item is-gekoppeld">
          <Regel r={r} />
          <span className="ug-betaling-bedrag">{formatCenten(r.bedrag)}</span>
          <Link className="ag-link-knop" href={`/boekhouding/bank?jaar=alle&open=${r.boekingId}`}>
            Bekijken
          </Link>
        </div>
      ))}

      {ontbreekt ? (
        <p className="ug-betaling-noot">Vul datum en bedrag in; dan zoeken we of deze uitgave al in de bank staat.</p>
      ) : b.teltNiet && !concept ? (
        <p className="ug-betaling-noot">Telt nog niet mee in de boekhouding: {b.teltNiet}.</p>
      ) : !b.viaBank && b.gekoppeld.length === 0 ? (
        <p className="ug-betaling-noot">Privé of contant betaald: er hoort geen bankregel bij.</p>
      ) : b.open !== 0 ? (
        <>
          {b.suggesties.length > 0 && (
            <p className="ug-betaling-noot">
              {concept
                ? 'Deze bankregel lijkt deze uitgave te zijn. Koppel het bonnetje eraan, dan telt hij niet dubbel:'
                : 'Deze bankregel lijkt de betaling te zijn:'}
            </p>
          )}
          {b.suggesties.map((r) => (
            <div key={r.boekingId} className="ug-betaling-item is-suggestie">
              <Regel r={r} />
              <span className="ug-betaling-bedrag">{formatCenten(r.bedrag)}</span>
              <button type="button" className="db-knop db-knop-primair" disabled={bezig !== null} onClick={() => koppel(r)}>
                {bezig === r.boekingId ? 'Bezig…' : 'Koppelen'}
              </button>
            </div>
          ))}
          {b.suggesties.length === 0 && b.gekoppeld.length === 0 && (
            <p className="ug-betaling-noot">
              {concept ? 'Geen bankregel gevonden die deze uitgave al is. Boek het bonnetje; ' : 'Nog geen passende bankregel gevonden; '}
              staat de betaling er later in, dan koppel je hem hier of onder <Link href="/boekhouding/openstaand">Openstaand</Link>.
            </p>
          )}
          {b.gekoppeld.length > 0 && <p className="ug-betaling-noot">Nog {formatCenten(b.open)} niet aan een bankregel gekoppeld.</p>}

          {!zelf ? (
            <button type="button" className="ag-link-knop ug-betaling-zelf" onClick={() => setZelf(true)} disabled={b.kandidaten.length === 0}>
              {b.kandidaten.length ? 'Zelf een bankregel kiezen' : 'Geen andere open bankregels'}
            </button>
          ) : (
            <ZelfKiezen kandidaten={b.kandidaten} zoek={zoek} onZoek={setZoek} bezig={bezig} onKoppel={koppel} onSluit={() => setZelf(false)} />
          )}
        </>
      ) : null}
      {fout && <p className="ag-fout">{fout}</p>}
    </section>
  );
}

function Regel({ r }: { r: BankRegelKort }) {
  return (
    <span className="ug-betaling-tekst">
      <span className="ug-betaling-titel">{r.omschrijving}</span>
      <span className="ug-betaling-sub">
        {r.bank} · {korteDatumNL(r.datum)}
        {r.tegenpartij ? ` · ${r.tegenpartij}` : ''}
        {r.redenen.length ? ` · ${r.redenen.join(', ')}` : ''}
        {r.geboekt && <span className="ug-badge is-boeken">al geboekt</span>}
      </span>
    </span>
  );
}

function ZelfKiezen({
  kandidaten,
  zoek,
  onZoek,
  bezig,
  onKoppel,
  onSluit
}: {
  kandidaten: BankRegelKort[];
  zoek: string;
  onZoek: (v: string) => void;
  bezig: string | null;
  onKoppel: (r: BankRegelKort) => void;
  onSluit: () => void;
}) {
  const lijst = useMemo(() => {
    const woorden = zoek.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return kandidaten
      .filter((r) => {
        const tekst = `${r.omschrijving} ${r.tegenpartij} ${r.bank} ${korteDatumNL(r.datum)} ${r.datum} ${formatCenten(r.bedrag)} ${formatCenten(r.rest)}`.toLowerCase();
        return woorden.every((w) => tekst.includes(w));
      })
      .slice(0, 30);
  }, [kandidaten, zoek]);
  return (
    <div className="ug-betaling-kies">
      <input
        className="ag-veld"
        value={zoek}
        onChange={(e) => onZoek(e.target.value)}
        placeholder="Zoek op omschrijving, tegenpartij, datum of bedrag"
        aria-label="Bankregel zoeken"
        autoFocus
      />
      <div className="ug-betaling-kies-lijst">
        {lijst.map((r) => (
          <div key={r.boekingId} className="ug-betaling-item">
            <Regel r={r} />
            <span className="ug-betaling-bedrag">{formatCenten(r.bedrag)}</span>
            <button type="button" className="db-knop" disabled={bezig !== null} onClick={() => onKoppel(r)}>
              {bezig === r.boekingId ? 'Bezig…' : 'Koppelen'}
            </button>
          </div>
        ))}
        {lijst.length === 0 && <p className="ug-betaling-noot">Geen bankregel gevonden.</p>}
      </div>
      <button type="button" className="ag-link-knop ug-betaling-zelf" onClick={onSluit}>
        Annuleren
      </button>
    </div>
  );
}
