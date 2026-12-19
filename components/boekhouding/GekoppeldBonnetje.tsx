'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { bestandUrl, euro, uitgavenApi } from '@/lib/uitgaven/client';
import { korteDatumNL, type Uitgave } from '@/lib/uitgaven/model';

// Het bonnetje achter een gekoppelde uitgave, in het zijpaneel van een boeking (bank en
// boekingen). Alleen in het detail: het paneel haalt het bonnetje pas op als je de boeking
// opent, zodat de lijst met alle boekingen niet zwaarder wordt. Afbeeldingen tonen als
// miniatuur (via de beveiligde bestandsroute), een PDF als tegel; klikken opent het bestand.

type Staat = { soort: 'laden' } | { soort: 'klaar'; uitgave: Uitgave } | { soort: 'weg' } | { soort: 'fout'; tekst: string };

export function GekoppeldBonnetje({ uitgaveId }: { uitgaveId: string }) {
  const [staat, setStaat] = useState<Staat>({ soort: 'laden' });

  useEffect(() => {
    let actief = true;
    uitgavenApi
      .uitgave(uitgaveId)
      .then(({ uitgave }) => actief && setStaat({ soort: 'klaar', uitgave }))
      .catch((e: { status?: number; message?: string }) => {
        if (!actief) return;
        setStaat(e?.status === 404 ? { soort: 'weg' } : { soort: 'fout', tekst: e?.message || 'Bonnetje laden mislukt.' });
      });
    return () => {
      actief = false;
    };
  }, [uitgaveId]);

  if (staat.soort === 'weg') return null;
  if (staat.soort === 'laden') {
    return (
      <div className="bh-bon is-laden" aria-busy="true">
        <span className="bh-koppel-noot">Bonnetje laden…</span>
      </div>
    );
  }
  if (staat.soort === 'fout') return <p className="bh-koppel-noot">{staat.tekst}</p>;

  const u = staat.uitgave;
  const titel = u.leverancier || u.omschrijving || 'Bonnetje';
  const regel = [korteDatumNL(u.datum), u.totaal !== null ? euro(u.totaal, u.valuta) : null, u.factuurnummer ? `nr. ${u.factuurnummer}` : null]
    .filter(Boolean)
    .join(' · ');

  return (
    <section className="bh-bon" aria-label="Gekoppeld bonnetje">
      {u.bestanden.length > 0 ? (
        <div className="bh-bon-bestanden">
          {u.bestanden.map((b) => (
            <a key={b.id} className="bh-bon-tegel" href={bestandUrl(u.id, b.id)} target="_blank" rel="noopener noreferrer" title={`${b.naam || 'Bestand'} openen`}>
              {b.type === 'application/pdf' ? (
                <span className="bh-bon-pdf">PDF</span>
              ) : (
                // eslint-disable-next-line @next/next/no-img-element -- signed URL achter een redirect; next/image staat uit
                <img src={bestandUrl(u.id, b.id)} alt={`Bonnetje ${titel}`} loading="lazy" />
              )}
            </a>
          ))}
        </div>
      ) : (
        <p className="bh-koppel-noot">Bij dit bonnetje is geen bestand opgeslagen.</p>
      )}
      <div className="bh-bon-info">
        <span className="bh-koppel-titel">{titel}</span>
        {regel && <span className="bh-koppel-sub">{regel}</span>}
        <span className="bh-bon-acties">
          <Link href={`/boekhouding/bonnetjes?uitgave=${u.id}`}>Bonnetje openen</Link>
          {u.bestanden[0] && (
            <a href={bestandUrl(u.id, u.bestanden[0].id, true)} download>
              Downloaden
            </a>
          )}
        </span>
      </div>
    </section>
  );
}
