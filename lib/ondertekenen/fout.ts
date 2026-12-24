/** Fout met een HTTP-status en een Nederlandse melding die naar de browser mag. */
export class TekenFout extends Error {
  status: number;
  code: string;
  velden?: Record<string, string>;
  constructor(status: number, message: string, code = 'fout', velden?: Record<string, string>) {
    super(message);
    this.status = status;
    this.code = code;
    this.velden = velden;
  }
}

export const NIET_INGERICHT = 'E-sign is nog niet ingericht: voer supabase/UITVOEREN_0048.sql en daarna UITVOEREN_0049.sql uit in de SQL Editor van Supabase.';
export const GEEN_SLEUTEL = 'Versturen en ondertekenen werkt pas met een versleutelsleutel: zet ONDERTEKEN_ENCRYPTION_KEY in de serverinstellingen.';
export const NIET_INGERICHT_BESTANDEN = 'Documenten maken in Bestanden werkt zodra supabase/UITVOEREN_0054.sql is uitgevoerd in de SQL Editor van Supabase.';
export const NIET_INGERICHT_EDITOR = 'Screenshots en eigen sjablonen werken zodra supabase/UITVOEREN_0049.sql is uitgevoerd in de SQL Editor van Supabase.';
