'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { bkApi, BkApiFout } from '@/lib/boekhouding/client';
import { formatCenten } from '@/lib/boekhouding/kern/geld';
import { korteDatumNL } from '@/lib/uitgaven/model';
import type { BonBetaling as Betaling, BankRegelKort } from '@/lib/boekhouding/bon-betaling';

// Onder een geboekt bonnetje: met welke bankregel is het betaald? Al gekoppeld → die regel
// (met link naar Bank & boekingen). Anders de beste kandidaten (zelfde bedrag, datum in de
// buurt, naam van de leverancier) om met één klik te koppelen. Privé of contant betaald: geen
// bankregel nodig. Zonder toegang tot de boekhouding (403) of zonder ingerichte boekhouding
// toont dit blok niets.

type Staat = { soort: 'laden' } | { soort: 'klaar'; b: Betaling } | { soort: 'niets' } | { soort: 'fout'; tekst: string };

export function BonBetaling({ uitgaveId, versie }: { uitgaveId: string; versie: number }) {
  const [staat, setStaat] = useState<Staat>({ soort: 'laden' });
  const [herlaad, setHerlaad] = useState(0);
  const [bezig, setBezig] = useState<string | null>(null);
  const [fout, setFout] = useState('');

  useEffect(() => {
    let actief = true;
    bkApi<{ betaling: Betaling }>(`/api/boekhouding/bon-betaling?uitgave=${uitgaveId}`)
      .then(({ betaling }) => actief && setStaat({ soort: 'klaar', b: betaling }))
      .catch((e: BkApiFout) => {
        if (!actief) return;
        // Geen boekhoudrechten, nog niet ingericht of (nog) niet gevonden: blok weglaten.
        if ([403, 404, 503].includes(e.status)) setStaat({ soort: 'niets' });
        else setStaat({ soort: 'fout', tekst: e.message || 'Bankkoppeling laden mislukt.' });
      });
    return () => {
      actief = false;
    };
  }, [uitgaveId, versie, herlaad]);

  async function koppel(s: BankRegelKort) {
    setBezig(s.boekingId);
    setFout('');
    try {
      await bkApi('/api/boekhouding/koppelingen', { method: 'POST', body: { boekingId: s.boekingId, bron: 'uitgave', bronId: uitgaveId, bedrag: s.bedrag } });
      setHerlaad((n) => n + 1);
    } catch (e) {
      setFout((e as Error).message);
    } finally {
      setBezig(null);
    }
  }

  if (staat.soort === 'niets') return null;
  if (staat.soort === 'laden') return <p className="ug-betaling-noot">Bankkoppeling laden…</p>;
  if (staat.soort === 'fout') return <p className="ug-betaling-noot">{staat.tekst}</p>;

  const { b } = staat;
  const regel = (r: BankRegelKort) => (
    <span className="ug-betaling-tekst">
      <span className="ug-betaling-titel">{r.omschrijving}</span>
      <span className="ug-betaling-sub">
        {r.bank} · {korteDatumNL(r.datum)}
        {r.redenen.length ? ` · ${r.redenen.join(', ')}` : ''}
      </span>
    </span>
  );

  return (
    <section className="ug-betaling" aria-label="Betaling">
      <p className="db-label">Betaling</p>
      {b.teltNiet ? (
        <p className="ug-betaling-noot">Telt nog niet mee in de boekhouding: {b.teltNiet}.</p>
      ) : !b.viaBank && b.gekoppeld.length === 0 ? (
        <p className="ug-betaling-noot">Privé of contant betaald: er hoort geen bankregel bij.</p>
      ) : (
        <>
          {b.gekoppeld.map((r) => (
            <div key={r.boekingId} className="ug-betaling-item is-gekoppeld">
              {regel(r)}
              <span className="ug-betaling-bedrag">{formatCenten(r.bedrag)}</span>
              <Link className="ag-link-knop" href={`/boekhouding/bank?jaar=alle&open=${r.boekingId}`}>
                Bekijken
              </Link>
            </div>
          ))}
          {b.open !== 0 &&
            b.suggesties.map((r) => (
              <div key={r.boekingId} className="ug-betaling-item">
                {regel(r)}
                <span className="ug-betaling-bedrag">{formatCenten(r.bedrag)}</span>
                <button type="button" className="db-knop db-knop-primair" disabled={bezig !== null} onClick={() => koppel(r)}>
                  {bezig === r.boekingId ? 'Bezig…' : 'Koppelen'}
                </button>
              </div>
            ))}
          {b.open !== 0 && b.suggesties.length === 0 && (
            <p className="ug-betaling-noot">
              {b.gekoppeld.length ? `Nog ${formatCenten(b.open)} niet aan een bankregel gekoppeld.` : 'Nog geen passende bankregel gevonden.'} Na het importeren
              van het bankafschrift vind je hem terug onder <Link href="/boekhouding/openstaand">Openstaand</Link>.
            </p>
          )}
        </>
      )}
      {fout && <p className="ag-fout">{fout}</p>}
    </section>
  );
}
