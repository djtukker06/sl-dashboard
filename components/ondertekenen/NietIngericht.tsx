import { ModuleKop } from '@/components/shell/ModuleKop';

export function NietIngericht({ bestanden = false }: { bestanden?: boolean }) {
  if (bestanden) {
    return (
      <>
        <ModuleKop label="Bestanden" titel="Nieuw document" />
        <div className="sl-inhoud dc">
          <div className="db-melding db-melding-setup">
            <p className="db-melding-titel">Documenten maken in Bestanden: nog niet ingericht</p>
            <p className="db-melding-tekst">
              Voer in Supabase (SQL Editor) <code>supabase/UITVOEREN_0054.sql</code> uit en ververs dan deze pagina. Documenten via E-sign werken intussen gewoon.
            </p>
          </div>
        </div>
      </>
    );
  }
  return (
    <>
      <ModuleKop label="E-sign" titel="Documenten" />
      <div className="sl-inhoud dc">
        <div className="db-melding db-melding-setup">
          <p className="db-melding-titel">E-sign nog niet ingericht</p>
          <p className="db-melding-tekst">
            Voer in Supabase (SQL Editor) eerst <code>supabase/UITVOEREN_0048.sql</code> uit en daarna <code>supabase/UITVOEREN_0049.sql</code>. Ververs dan deze
            pagina.
          </p>
        </div>
      </div>
    </>
  );
}

export function GeenSleutel() {
  return (
    <div className="dc-let-op" role="status">
      <strong>Versturen kan nog niet.</strong> Zet <code>ONDERTEKEN_ENCRYPTION_KEY</code> in de serverinstellingen (Vercel). Maak de waarde met{' '}
      <code>openssl rand -base64 32</code> en bewaar hem ook in de wachtwoordmanager: zonder deze sleutel zijn ondertekende documenten niet meer te openen.
    </div>
  );
}
