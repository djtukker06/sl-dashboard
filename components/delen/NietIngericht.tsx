import { ModuleKop } from '@/components/shell/ModuleKop';

export function DelenNietIngericht() {
  return (
    <>
      <ModuleKop label="Delen" titel="Wachtwoorden delen" />
      <div className="sl-inhoud dl">
        <div className="db-melding db-melding-setup">
          <p className="db-melding-titel">Wachtwoorden delen nog niet ingericht</p>
          <p className="db-melding-tekst">
            Voer in Supabase (SQL Editor) <code>supabase/UITVOEREN_0051.sql</code> uit. Ververs dan deze pagina.
          </p>
        </div>
      </div>
    </>
  );
}
