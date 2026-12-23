import Link from 'next/link';
import type { Teamlid } from '@/lib/auth/team';
import { bronVan } from '@/lib/agenda/api';
import { plusDagen, vandaag as vandaagNL } from '@/lib/agenda/datum';
import { dagNr, kortDag } from '@/lib/planning/kern';
import { planningNu, type PlanRegel } from '@/lib/planning/repo';
import { Kaart } from './Kaart';

const MAX_NU = 5;
const MAX_STRAKS = 4;
const VOORUIT_DAGEN = 21;

// "Planning": welke stroken nu lopen (met hoe ver ze zijn) en wat de komende drie weken begint.
// Gedeeld met het team. Zonder stroken of vóór migratie 0053 staat de kaart er niet.
export async function StrokenWidget({ lid }: { lid: Teamlid }) {
  const vandaag = vandaagNL();
  let lijst: PlanRegel[] | null = null;
  try {
    lijst = await planningNu(bronVan(lid), vandaag, plusDagen(vandaag, VOORUIT_DAGEN));
  } catch {
    // Extra kaart: een storing hier mag het dashboard niet ophouden.
    return null;
  }
  if (!lijst?.length) return null;
  const nu = lijst.filter((r) => r.strook.van <= vandaag).sort((a, b) => (a.strook.tot < b.strook.tot ? -1 : 1));
  const straks = lijst.filter((r) => r.strook.van > vandaag);

  return (
    <Kaart label="Planning" href="/planning" linkTekst="Openen" className="db-planning-stroken">
      <div>
        {nu.length > 0 && (
          <>
            <p className="pl-kort-kop">Loopt nu</p>
            <ul className="pl-kort">
              {nu.slice(0, MAX_NU).map((r) => (
                <Regel key={r.strook.id} r={r} vandaag={vandaag} />
              ))}
            </ul>
          </>
        )}
        {straks.length > 0 && (
          <>
            <p className="pl-kort-kop">Begint binnenkort</p>
            <ul className="pl-kort">
              {straks.slice(0, MAX_STRAKS).map((r) => (
                <Regel key={r.strook.id} r={r} vandaag={vandaag} straks />
              ))}
            </ul>
          </>
        )}
        {(nu.length > MAX_NU || straks.length > MAX_STRAKS) && (
          <Link className="kp-linkknop" href="/planning">
            en nog {Math.max(0, nu.length - MAX_NU) + Math.max(0, straks.length - MAX_STRAKS)}
          </Link>
        )}
      </div>
    </Kaart>
  );
}

function Regel({ r, vandaag, straks = false }: { r: PlanRegel; vandaag: string; straks?: boolean }) {
  const { strook: s } = r;
  const wat = s.titel || r.sub;
  const deel = Math.round(((dagNr(vandaag) - dagNr(s.van) + 1) / (dagNr(s.tot) - dagNr(s.van) + 1)) * 100);
  return (
    <li>
      <Link href={`/planning?strook=${s.id}`} title={[r.sub, s.voorlopig ? 'Voorlopig' : '', s.notitie].filter(Boolean).join('\n') || undefined}>
        <i className="pl-stip" data-kleur={r.kleur} />
        <b>
          {r.naam}
          {wat && <span> · {wat}</span>}
        </b>
        <small>{straks || s.soort === 'mijlpaal' ? (s.van === vandaag ? 'vandaag' : `${s.soort === 'mijlpaal' ? '' : 'vanaf '}${kortDag(s.van)}`) : `t/m ${kortDag(s.tot)}`}</small>
        {!straks && s.soort === 'strook' && (
          <span className="pl-kort-balk" data-kleur={r.kleur} aria-hidden="true">
            <i style={{ width: `${deel}%` }} />
          </span>
        )}
      </Link>
    </li>
  );
}
