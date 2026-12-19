'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { STATUS_LABEL, type DeelRegel } from '@/lib/delen/kern';
import { momentTekst } from '@/lib/ondertekenen/tekst';

function regelTekst(l: DeelRegel): string {
  switch (l.status) {
    case 'open':
      return `Geldig tot ${momentTekst(l.verlooptOp)}${l.pogingen ? ` · ${l.pogingen} onjuiste ${l.pogingen === 1 ? 'code' : 'codes'}` : ''}`;
    case 'geopend':
      return `Geopend op ${momentTekst(l.geopendOp!)} · gegevens verwijderd`;
    case 'verlopen':
      return `Verlopen ${momentTekst(l.geslotenOp ?? l.verlooptOp)} · gegevens verwijderd`;
    case 'ingetrokken':
      return `Ingetrokken ${momentTekst(l.geslotenOp!)} · gegevens verwijderd`;
    case 'geblokkeerd':
      return `Geblokkeerd na 5 onjuiste codes · gegevens verwijderd`;
  }
}

export function DeelLijst({ links }: { links: DeelRegel[] }) {
  const router = useRouter();
  const [bezig, setBezig] = useState<string | null>(null);
  const [fout, setFout] = useState('');

  async function actie(l: DeelRegel, soort: 'intrekken' | 'verwijderen') {
    const vraag =
      soort === 'intrekken'
        ? `"${l.naam}" intrekken? De link werkt dan niet meer en de gegevens worden direct verwijderd.`
        : l.status === 'open'
          ? `"${l.naam}" verwijderen? De link werkt dan niet meer en de gegevens worden direct verwijderd.`
          : `"${l.naam}" uit het overzicht halen?`;
    if (!window.confirm(vraag)) return;
    setBezig(l.id);
    setFout('');
    try {
      const res = await fetch(`/api/delen/${l.id}`, { method: soort === 'intrekken' ? 'PATCH' : 'DELETE', cache: 'no-store' }).catch(() => null);
      const d = res ? ((await res.json().catch(() => null)) as { error?: string } | null) : null;
      if (!res?.ok) setFout(d?.error || 'Er ging iets mis. Probeer het opnieuw.');
      router.refresh();
    } finally {
      setBezig(null);
    }
  }

  if (!links.length) {
    return (
      <div className="dc-leeg">
        <p className="db-melding-titel">Nog geen deellinks</p>
        <p className="db-melding-tekst">
          Deel inloggegevens, zoals een WordPress-login, veilig met een klant. Je stuurt een link en apart een code. Na één keer openen zijn de gegevens weg.
        </p>
        <Link href="/delen/nieuw" className="db-knop db-knop-primair">
          Nieuwe deellink
        </Link>
      </div>
    );
  }

  return (
    <>
      {fout && (
        <p className="dl-fout" role="alert">
          {fout}
        </p>
      )}
      <ul className="dc-lijst">
        {links.map((l) => (
          <li key={l.id} className="dc-rij dl-rij">
            <div className="dl-rij-hoofd">
              <span className="dc-rij-titel">{l.naam}</span>
              <span className="dc-rij-sub">
                {regelTekst(l)}
                {l.door ? ` · door ${l.door}` : ''}
              </span>
            </div>
            <span className={`dc-status dl-status-${l.status}`}>
              <span className="dc-status-stip" aria-hidden="true" />
              {STATUS_LABEL[l.status]}
            </span>
            <div className="dl-rij-actie">
              {l.status === 'open' ? (
                <button type="button" className="db-knop" disabled={bezig === l.id} onClick={() => void actie(l, 'intrekken')}>
                  Intrekken
                </button>
              ) : (
                <button type="button" className="db-knop" disabled={bezig === l.id} onClick={() => void actie(l, 'verwijderen')}>
                  Verwijderen
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
      <p className="dc-hint dl-voetnoot">De inhoud van een deellink is versleuteld en ook voor het team niet meer te lezen. Gesloten links verdwijnen na 90 dagen uit dit overzicht.</p>
    </>
  );
}
