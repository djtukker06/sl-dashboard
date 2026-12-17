import { bedrijf } from '@/lib/config';

export function OtKop({ rechts }: { rechts?: React.ReactNode }) {
  return (
    <header className="ot-kop">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/banner-licht.png" width={119} height={44} alt="Studio Levant" />
      {rechts && <p>{rechts}</p>}
    </header>
  );
}

export function OtVoet() {
  return (
    <footer className="ot-voet">
      <p>
        Studio Levant V.O.F., {bedrijf.adresregel}, {bedrijf.postcode}
      </p>
      <p>
        Vragen? <a href={`mailto:${bedrijf.email}`}>{bedrijf.email}</a>
      </p>
    </footer>
  );
}

/** Eén blok in het midden: de code, een melding of de bevestiging. */
export function Kader({ children }: { children: React.ReactNode }) {
  return (
    <div className="ot">
      <OtKop />
      <main className="ot-midden">
        <div className="ot-kaart">{children}</div>
      </main>
      <OtVoet />
    </div>
  );
}
