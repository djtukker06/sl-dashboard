import 'server-only';
import { betalingSuggesties, factuurPosten, koppelBronVoor, koppelSuggesties, restVanBoeking, standaardBedrag, uitgavePosten } from './kern/afletteren';
import { uitgaveTeltNiet, uitgaveViaBank, type UitgaveBron } from './kern/bronnen';
import { isDatum, vandaagNL, type Datum } from './kern/periode';
import { naarCenten, type Centen } from './kern/geld';
import { laadAlles, type BoekhoudRepo } from './repo/types';

// "Staat dit bonnetje al in de bank?" Voor het boekingsformulier van een bonnetje
// (components/uitgaven/BonBetaling.tsx):
//   - nog niet geboekt (concept): met de waarden uit het formulier (bedrag, datum, leverancier,
//     betaalwijze) zoeken we bankregels die deze uitgave al zijn, zodat je het bonnetje daaraan
//     koppelt in plaats van de kosten dubbel te boeken; plus bonnetjes die al geboekt zijn met
//     hetzelfde bedrag (dubbel geüpload?);
//   - geboekt: de gekoppelde bankregel, of de beste kandidaten.
// Daarnaast alle open uitgave-bankregels om zelf te kiezen ("handmatig koppelen").
// Koppelen zelf gaat via POST /api/boekhouding/koppelingen (een concept wordt eerst geboekt).

export interface BankRegelKort {
  boekingId: string;
  datum: string;
  bank: string;
  omschrijving: string;
  tegenpartij: string;
  /** Gekoppeld of voor te stellen bedrag (richting bonnetje, positief). */
  bedrag: Centen;
  /** Nog niet gekoppeld deel van de bankregel. */
  rest: Centen;
  /** De regel is al geboekt met eigen kosten en btw (niet meer "te verwerken"). */
  geboekt: boolean;
  redenen: string[];
}

export interface DubbelBon {
  id: string;
  leverancier: string;
  datum: string | null;
  totaal: Centen | null;
}

export interface BonBetaling {
  /** Telt het bonnetje mee in de boekhouding (geboekt, EUR, datum en bedrag)? Anders waarom niet. */
  teltNiet: string | null;
  concept: boolean;
  /** Betaald via de zakelijke rekening of creditcard (dan hoort er een bankregel bij). */
  viaBank: boolean;
  /** Nog niet aan een bankregel gekoppeld deel. */
  open: Centen;
  gekoppeld: BankRegelKort[];
  /** Waarschijnlijk dezelfde uitgave (beste eerst). */
  suggesties: BankRegelKort[];
  /** Alle open uitgave-bankregels om zelf te kiezen (dichtstbijzijnde bedrag en datum eerst). */
  kandidaten: BankRegelKort[];
  /** Andere, al geboekte bonnetjes met hetzelfde bedrag rond dezelfde datum of hetzelfde factuurnummer. */
  dubbel: DubbelBon[];
}

/** Waarden uit het (nog niet opgeslagen) formulier. */
export interface BonOverride {
  totaal?: string | null;
  datum?: string | null;
  leverancier?: string | null;
  betaaldVia?: string | null;
  factuurnummer?: string | null;
}

const MAX_KANDIDATEN = 300;
const BETAALWIJZEN = ['zakelijk', 'prive', 'creditcard', 'contant'] as const;

function pasToe(u: UitgaveBron, o: BonOverride): UitgaveBron {
  const n = { ...u };
  if (o.totaal !== undefined) n.totaal = o.totaal === null || o.totaal === '' ? null : naarCenten(o.totaal);
  if (o.datum !== undefined) n.datum = o.datum && isDatum(o.datum) ? o.datum : null;
  if (typeof o.leverancier === 'string') n.leverancier = o.leverancier.slice(0, 200);
  if (typeof o.factuurnummer === 'string') n.factuurnummer = o.factuurnummer.slice(0, 100);
  if (o.betaaldVia !== undefined) n.betaalwijze = (BETAALWIJZEN as readonly string[]).includes(o.betaaldVia ?? '') ? (o.betaaldVia as UitgaveBron['betaalwijze']) : null;
  return n;
}

const dagen = (a: string, b: string) => Math.abs(Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / 86_400_000;

export async function bonBetaling(repo: BoekhoudRepo, uitgaveId: string, override: BonOverride = {}): Promise<BonBetaling | null> {
  const data = await laadAlles(repo);
  const echt = data.uitgaven.find((x) => x.id === uitgaveId);
  if (!echt) return null;
  const concept = echt.status !== 'verwerkt';
  // Rekenen alsof het bonnetje (met de formulierwaarden) geboekt is.
  const u: UitgaveBron = { ...pasToe(echt, override), status: 'verwerkt' };
  const uitgaven = data.uitgaven.map((x) => (x.id === u.id ? u : x));

  const bankNaam = new Map(data.stam.rekeningen.map((r) => [r.id, r.naam]));
  const perId = new Map(data.boekingen.map((b) => [b.id, b]));
  const geactiveerd = new Set(data.activa.map((a) => a.boekingId).filter(Boolean));
  const kort = (boekingId: string, bedrag: Centen, redenen: string[] = []): BankRegelKort | null => {
    const b = perId.get(boekingId);
    if (!b) return null;
    return {
      boekingId,
      datum: b.datum,
      bank: bankNaam.get(b.rekeningId ?? '') ?? 'Kas',
      omschrijving: b.omschrijving,
      tegenpartij: b.tegenpartij && b.tegenpartij !== b.omschrijving ? b.tegenpartij : '',
      bedrag,
      rest: restVanBoeking(b, data.koppelingen),
      geboekt: b.status === 'geboekt',
      redenen
    };
  };
  const isKort = (x: BankRegelKort | null): x is BankRegelKort => x !== null;

  const gekoppeld = data.koppelingen
    .filter((k) => k.bron === 'uitgave' && k.bronId === u.id)
    .map((k) => kort(k.boekingId, k.bedrag))
    .filter(isKort);

  const teltNiet = uitgaveTeltNiet(u);
  const viaBank = uitgaveViaBank(u);
  const vandaag = vandaagNL();
  const uPosten = uitgavePosten(uitgaven, data.koppelingen, vandaag);
  const post = uPosten.find((p) => p.doc.id === u.id);
  const open = post?.open ?? 0;

  let suggesties: BankRegelKort[] = [];
  let kandidaten: BankRegelKort[] = [];
  if (post && open !== 0) {
    // Alleen bankregels waarvoor dit bonnetje ook de beste match is (geen dubbele voorstellen).
    const fPosten = factuurPosten(data.facturen, data.koppelingen, vandaag);
    suggesties = betalingSuggesties('uitgave', post, data.boekingen, data.koppelingen, 4)
      .filter((s) => !geactiveerd.has(s.boeking.id))
      .filter((s) => (koppelSuggesties(s.boeking, fPosten, uPosten, data.koppelingen, 1)[0]?.bronId ?? u.id) === u.id)
      .slice(0, 3)
      .map((s) => kort(s.boeking.id, s.bedrag, s.redenen))
      .filter(isKort);

    const al = new Set([...gekoppeld, ...suggesties].map((x) => x.boekingId));
    kandidaten = data.boekingen
      .filter((b) => koppelBronVoor(b) === 'uitgave' && !al.has(b.id) && !geactiveerd.has(b.id))
      .filter((b) => !data.koppelingen.some((k) => k.boekingId === b.id && k.bron !== 'uitgave'))
      .map((b) => ({ b, rest: restVanBoeking(b, data.koppelingen) }))
      .filter(({ rest }) => rest !== 0 && Math.sign(rest) === Math.sign(open))
      .sort((x, y) => {
        const bx = Math.abs(Math.abs(x.rest) - Math.abs(open));
        const by = Math.abs(Math.abs(y.rest) - Math.abs(open));
        if (bx !== by) return bx - by;
        return u.datum ? dagen(x.b.datum, u.datum) - dagen(y.b.datum, u.datum) : x.b.datum < y.b.datum ? 1 : -1;
      })
      .slice(0, MAX_KANDIDATEN)
      .map(({ b, rest }) => kort(b.id, standaardBedrag(rest, open)))
      .filter(isKort);
  }

  // Al eerder geboekt als ander bonnetje? Zelfde bedrag binnen 7 dagen, of zelfde factuurnummer
  // bij dezelfde leverancier.
  const lev = u.leverancier.trim().toLowerCase();
  const dubbel: DubbelBon[] = concept
    ? data.uitgaven
        .filter((x) => x.id !== u.id && x.status === 'verwerkt')
        .filter(
          (x) =>
            (u.totaal !== null && x.totaal === u.totaal && (!u.datum || !x.datum || dagen(x.datum, u.datum) <= 7)) ||
            (Boolean(u.factuurnummer.trim()) && x.factuurnummer.trim() === u.factuurnummer.trim() && x.leverancier.trim().toLowerCase() === lev)
        )
        .slice(0, 3)
        .map((x) => ({ id: x.id, leverancier: x.leverancier, datum: x.datum as Datum | null, totaal: x.totaal }))
    : [];

  return { teltNiet, concept, viaBank, open, gekoppeld, suggesties, kandidaten, dubbel };
}
