'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ToastProvider, useToast } from '@/components/agenda/Toast';
import { CrmDialoog } from '@/components/crm/CrmDialoog';
import { ModuleKop } from '@/components/shell/ModuleKop';
import { GEBEURTENIS_LABEL, type Afzender, type DocumentDetail } from '@/lib/ondertekenen/model';
import { momentDatum, momentTekst } from '@/lib/ondertekenen/tekst';
import { tekenApi } from './client';
import { DocStatus } from './DocStatus';
import { LinkVeld } from './LinkVeld';
import { GeenSleutel } from './NietIngericht';
import { Papier } from './Papier';
import { VerstuurDialoog } from './VerstuurDialoog';

type Props = { doc: DocumentDetail; afzenders: Afzender[]; sleutel: boolean; startVersturen: boolean };
type Open = null | 'versturen' | 'intrekken' | 'verwijderen' | { link: string };

export function DocumentInhoud(props: Props) {
  return (
    <ToastProvider>
      <Inhoud {...props} />
    </ToastProvider>
  );
}

function uitleg(d: DocumentDetail): string {
  switch (d.status) {
    case 'concept':
      return 'Nog niet verstuurd. Je kunt alles nog aanpassen.';
    case 'verzonden':
      return `Wacht op ${d.ontvangerNaam}. De link is nog niet geopend en is geldig tot en met ${momentDatum(d.verlooptOp!)}.`;
    case 'bekeken':
      return `${d.ontvangerNaam} heeft het document geopend op ${momentTekst(d.bekekenOp!)}. De link is geldig tot en met ${momentDatum(d.verlooptOp!)}.`;
    case 'verlopen':
      return `De link is verlopen op ${momentDatum(d.verlooptOp!)}. Stuur hem opnieuw om hem weer geldig te maken.`;
    case 'ondertekend':
      return `Ondertekend door ${d.ondertekening?.bewijs.naam ?? d.ontvangerNaam} op ${momentTekst(d.ondertekendOp!)}.`;
    case 'ingetrokken':
      return `Ingetrokken op ${momentDatum(d.ingetrokkenOp!)}. De link werkt niet meer.`;
  }
}

function Inhoud({ doc, afzenders, sleutel, startVersturen }: Props) {
  const router = useRouter();
  const toast = useToast();
  const compleet = doc.mist.length === 0;
  const wacht = doc.status === 'verzonden' || doc.status === 'bekeken' || doc.status === 'verlopen';
  const [open, setOpen] = useState<Open>(startVersturen && doc.status === 'concept' && sleutel && compleet ? 'versturen' : null);
  const [bezig, setBezig] = useState(false);

  async function doe(actie: () => Promise<void>) {
    if (bezig) return;
    setBezig(true);
    try {
      await actie();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Er ging iets mis.', { fout: true });
    } finally {
      setBezig(false);
    }
  }

  const b = doc.ondertekening?.bewijs ?? null;
  return (
    <>
      <ModuleKop
        label={
          <Link href="/documenten" className="sl-kop-link">
            ← Documenten
          </Link>
        }
        titel={doc.titel}
      >
        {doc.status !== 'ondertekend' && (
          <a href={`/api/documenten/${doc.id}/pdf`} target="_blank" rel="noopener" className="db-knop">
            PDF bekijken
          </a>
        )}
        {doc.status === 'concept' && (
          <>
            <Link href={`/documenten/${doc.id}/bewerken`} className="db-knop">
              Bewerken
            </Link>
            <button type="button" className="db-knop db-knop-primair" disabled={!sleutel || !compleet} onClick={() => setOpen('versturen')}>
              Versturen
            </button>
          </>
        )}
        {wacht && (
          <>
            {doc.status !== 'verlopen' && (
              <button
                type="button"
                className="db-knop"
                disabled={bezig}
                onClick={() => void doe(async () => setOpen({ link: (await tekenApi<{ url: string }>(`/api/documenten/${doc.id}/link`, 'POST')).url }))}
              >
                Link tonen
              </button>
            )}
            <button type="button" className="db-knop db-knop-primair" onClick={() => setOpen('versturen')}>
              Opnieuw sturen
            </button>
          </>
        )}
        {(doc.status === 'ondertekend' || doc.status === 'ingetrokken') && (
          <Link href={`/documenten/nieuw?kopie=${doc.id}`} className={`db-knop${doc.status === 'ingetrokken' ? ' db-knop-primair' : ''}`}>
            Nieuwe versie
          </Link>
        )}
        {doc.status === 'ondertekend' && (
          <a href={`/api/documenten/${doc.id}/pdf?download=1`} className="db-knop db-knop-primair">
            PDF downloaden
          </a>
        )}
      </ModuleKop>

      <div className="sl-inhoud dc dc-detail">
        <div className="dc-voorbeeld">
          <Papier
            inhoud={doc.inhoud}
            beeldPad="/api/documenten/beelden"
            concept={doc.status === 'concept'}
            ondertekening={
              doc.ondertekening && b
                ? { naam: b.naam, bedrijfsnaam: b.bedrijfsnaam, datum: momentDatum(b.ondertekendOp), handtekening: doc.ondertekening.handtekening }
                : null
            }
          />
        </div>
        <aside className="dc-zij">
          {!sleutel && <GeenSleutel />}
          <section className="dc-blok">
            <DocStatus status={doc.status} />
            <p className="dc-uitleg">{uitleg(doc)}</p>
            {doc.mist.length > 0 && (
              <div className="dc-mist">
                <p>Nodig om te versturen:</p>
                <ul>
                  {doc.mist.map((m) => (
                    <li key={m}>{m}</li>
                  ))}
                </ul>
              </div>
            )}
            {doc.openPlekken > 0 && <p className="dc-uitleg">Er {doc.openPlekken === 1 ? 'staat' : 'staan'} nog {doc.openPlekken} {doc.openPlekken === 1 ? 'plek' : 'plekken'} met voorbeeldtekst in.</p>}
            <dl className="dc-feiten">
              <div>
                <dt>Ontvanger</dt>
                <dd>
                  {doc.ontvangerNaam || 'Nog niet ingevuld'}
                  {doc.ontvangerEmail && <small>{doc.ontvangerEmail}</small>}
                </dd>
              </div>
              {doc.klant && (
                <div>
                  <dt>Klant</dt>
                  <dd>
                    <Link href={`/klanten/${doc.klant.id}`}>{doc.klant.naam}</Link>
                  </dd>
                </div>
              )}
              {doc.status !== 'concept' && (
                <div>
                  <dt>Code per e-mail</dt>
                  <dd>{doc.codeVereist ? 'Verplicht' : 'Niet gevraagd'}</dd>
                </div>
              )}
            </dl>
          </section>

          {doc.status === 'ondertekend' &&
            (b && doc.ondertekening ? (
              <section className="dc-blok">
                <h2>Bewijs van ondertekening</h2>
                <dl className="dc-feiten">
                  <div>
                    <dt>Naam</dt>
                    <dd>{b.naam}</dd>
                  </div>
                  <div>
                    <dt>Tijdstip</dt>
                    <dd>{momentTekst(b.ondertekendOp, true)}</dd>
                  </div>
                  <div>
                    <dt>E-mail bevestigd</dt>
                    <dd>{b.codeBevestigdOp ? momentTekst(b.codeBevestigdOp, true) : 'Geen code gevraagd'}</dd>
                  </div>
                  <div>
                    <dt>IP-adres</dt>
                    <dd>{b.ip || 'Onbekend'}</dd>
                  </div>
                  <div>
                    <dt>Apparaat</dt>
                    <dd>{b.apparaat}</dd>
                  </div>
                  <div>
                    <dt>SHA-256 van de PDF</dt>
                    <dd className="dc-hash">{doc.ondertekening.pdfSha256}</dd>
                  </div>
                </dl>
                <p className="dc-hint">De handtekening, deze gegevens en de PDF staan versleuteld opgeslagen.</p>
              </section>
            ) : (
              <section className="dc-blok">
                <h2>Bewijs van ondertekening</h2>
                <p className="ag-fout">De handtekening is niet te ontsleutelen. Controleer of ONDERTEKEN_ENCRYPTION_KEY dezelfde is als bij het ondertekenen.</p>
              </section>
            ))}

          <section className="dc-blok">
            <h2>Verloop</h2>
            <ol className="dc-verloop">
              {doc.gebeurtenissen.map((g) => (
                <li key={g.id} data-soort={g.soort}>
                  <span>{GEBEURTENIS_LABEL[g.soort] ?? g.soort}</span>
                  <small>
                    {momentTekst(g.op)}
                    {g.doorNaam ? `, ${g.doorNaam}` : ''}
                  </small>
                </li>
              ))}
            </ol>
          </section>

          {wacht && (
            <button type="button" className="db-knop dc-gevaar" onClick={() => setOpen('intrekken')}>
              Document intrekken
            </button>
          )}
          {(doc.status === 'concept' || doc.status === 'ingetrokken') && (
            <button type="button" className="db-knop dc-gevaar" onClick={() => setOpen('verwijderen')}>
              Document verwijderen
            </button>
          )}
        </aside>
      </div>

      {open === 'versturen' && (
        <VerstuurDialoog
          id={doc.id}
          naam={doc.ontvangerNaam}
          email={doc.ontvangerEmail}
          afzenders={afzenders}
          opnieuw={wacht}
          codeVast={doc.codeVereist}
          openPlekken={doc.openPlekken}
          onSluit={() => setOpen(null)}
          onKlaar={(melding) => {
            setOpen(null);
            if (melding) toast(melding);
            router.replace(`/documenten/${doc.id}`);
            router.refresh();
          }}
        />
      )}
      {open && typeof open === 'object' && (
        <CrmDialoog titel="Ondertekenlink" onSluit={() => setOpen(null)}>
          <p className="dc-dialoog-tekst">Deze link is persoonlijk voor {doc.ontvangerNaam}. Deel hem met niemand anders.</p>
          <LinkVeld url={open.link} />
        </CrmDialoog>
      )}
      {(open === 'intrekken' || open === 'verwijderen') && (
        <CrmDialoog titel={open === 'intrekken' ? 'Document intrekken?' : 'Document verwijderen?'} onSluit={() => setOpen(null)}>
          <p className="dc-dialoog-tekst">
            {open === 'intrekken'
              ? `De link werkt direct niet meer en ${doc.ontvangerNaam} kan niet meer ondertekenen. Dit is niet terug te draaien; je kunt wel een nieuwe versie maken.`
              : 'Het document en het verloop worden voorgoed verwijderd.'}
          </p>
          <div className="kp-form-acties">
            <button type="button" className="db-knop" onClick={() => setOpen(null)}>
              Annuleren
            </button>
            <button
              type="button"
              className="db-knop dc-gevaar"
              disabled={bezig}
              onClick={() =>
                void doe(async () => {
                  if (open === 'intrekken') {
                    await tekenApi(`/api/documenten/${doc.id}/intrekken`, 'POST');
                    setOpen(null);
                  } else {
                    await tekenApi(`/api/documenten/${doc.id}`, 'DELETE');
                    router.push('/documenten');
                  }
                  router.refresh();
                })
              }
            >
              {open === 'intrekken' ? 'Intrekken' : 'Verwijderen'}
            </button>
          </div>
        </CrmDialoog>
      )}
    </>
  );
}
