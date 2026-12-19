import 'server-only';
import { betalingSuggesties, koppelSuggesties, factuurPosten, uitgavePosten } from './kern/afletteren';
import { uitgaveTeltNiet, uitgaveViaBank } from './kern/bronnen';
import { vandaagNL } from './kern/periode';
import type { Centen } from './kern/geld';
import { laadAlles, type BoekhoudRepo } from './repo/types';

// "Welke bankregel betaalde dit bonnetje?" Voor het boekingsformulier van een bonnetje
// (components/uitgaven/BonBetaling.tsx): na het boeken toont het paneel de bankregels die al
// gekoppeld zijn, en anders de beste kandidaten om met één klik te koppelen (dezelfde score
// als bij Openstaand). Koppelen zelf gaat via POST /api/boekhouding/koppelingen.

export interface BankRegelKort {
  boekingId: string;
  datum: string;
  bank: string;
  omschrijving: string;
  /** Gekoppeld of voor te stellen bedrag (richting bonnetje, positief). */
  bedrag: Centen;
  redenen: string[];
}

export interface BonBetaling {
  /** Telt het bonnetje mee in de boekhouding (geboekt, EUR, datum en bedrag)? Anders waarom niet. */
  teltNiet: string | null;
  /** Betaald via de zakelijke rekening of creditcard (dan hoort er een bankregel bij). */
  viaBank: boolean;
  /** Nog niet aan een bankregel gekoppeld deel. */
  open: Centen;
  gekoppeld: BankRegelKort[];
  suggesties: BankRegelKort[];
}

export async function bonBetaling(repo: BoekhoudRepo, uitgaveId: string): Promise<BonBetaling | null> {
  const data = await laadAlles(repo);
  const u = data.uitgaven.find((x) => x.id === uitgaveId);
  if (!u) return null;
  const bankNaam = new Map(data.stam.rekeningen.map((r) => [r.id, r.naam]));
  const perId = new Map(data.boekingen.map((b) => [b.id, b]));
  const kort = (boekingId: string, bedrag: Centen, redenen: string[] = []): BankRegelKort | null => {
    const b = perId.get(boekingId);
    if (!b) return null;
    return { boekingId, datum: b.datum, bank: bankNaam.get(b.rekeningId ?? '') ?? 'Kas', omschrijving: b.omschrijving, bedrag, redenen };
  };

  const gekoppeld = data.koppelingen
    .filter((k) => k.bron === 'uitgave' && k.bronId === u.id)
    .map((k) => kort(k.boekingId, k.bedrag))
    .filter((x): x is BankRegelKort => x !== null);

  const teltNiet = uitgaveTeltNiet(u);
  const viaBank = uitgaveViaBank(u);
  const vandaag = vandaagNL();
  const uPosten = uitgavePosten(data.uitgaven, data.koppelingen, vandaag);
  const post = uPosten.find((p) => p.doc.id === u.id);
  const open = post?.open ?? 0;

  let suggesties: BankRegelKort[] = [];
  if (post && viaBank && open !== 0) {
    // Alleen bankregels waarvoor dit bonnetje ook de beste match is (geen dubbele voorstellen).
    const fPosten = factuurPosten(data.facturen, data.koppelingen, vandaag);
    suggesties = betalingSuggesties('uitgave', post, data.boekingen, data.koppelingen, 4)
      .filter((s) => (koppelSuggesties(s.boeking, fPosten, uPosten, data.koppelingen, 1)[0]?.bronId ?? u.id) === u.id)
      .slice(0, 3)
      .map((s) => kort(s.boeking.id, s.bedrag, s.redenen))
      .filter((x): x is BankRegelKort => x !== null);
  }
  return { teltNiet, viaBank, open, gekoppeld, suggesties };
}
