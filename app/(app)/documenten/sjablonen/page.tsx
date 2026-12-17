import type { Metadata } from 'next';
import Link from 'next/link';
import { vereisTeamlidPagina } from '@/lib/auth/team';
import { sjablonenLijst } from '@/lib/ondertekenen/sjabloon-repo';
import { STANDAARD } from '@/lib/ondertekenen/sjablonen';
import { datumNL } from '@/lib/ondertekenen/tekst';
import { ModuleKop } from '@/components/shell/ModuleKop';
import { NieuwSjabloonKnop } from '@/components/ondertekenen/NieuwSjabloonKnop';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Sjablonen · Studio Levant' };

// De sjablonen van E-sign. Het eerste (website analyse) is het begin van elk nieuw document.
export default async function SjablonenPage() {
  const lid = await vereisTeamlidPagina('/documenten/sjablonen');
  const sjablonen = await sjablonenLijst(lid);
  return (
    <>
      <ModuleKop
        label={
          <Link href="/documenten" className="sl-kop-link">
            ← Documenten
          </Link>
        }
        titel="Sjablonen"
      >
        <NieuwSjabloonKnop />
      </ModuleKop>
      <div className="sl-inhoud dc">
        <ul className="dc-lijst">
          {sjablonen.map((s) => (
            <li key={s.id} className="dc-rij dc-sjabloonrij">
              <Link href={`/documenten/sjablonen/${s.id}`} className="dc-rij-link">
                <span className="dc-rij-hoofd">
                  <span className="dc-rij-titel">{s.naam}</span>
                  <span className="dc-rij-sub">{s.omschrijving}</span>
                </span>
                <span className="dc-rij-datum">
                  {s.id === STANDAARD && 'Standaard voor nieuwe documenten'}
                  {s.id !== STANDAARD && s.aangepastOp && `Aangepast op ${datumNL(s.aangepastOp.slice(0, 10))}`}
                </span>
              </Link>
              <Link href={`/documenten/nieuw?sjabloon=${s.id}`} className="db-knop">
                Gebruiken
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
