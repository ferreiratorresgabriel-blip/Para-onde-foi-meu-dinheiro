// Liga as duas pontas de uma transferência entre minhas contas (saiu de uma, entrou na
// outra), para que nenhuma delas conte como gasto ou ganho.
import type { PaymentMethod } from "@/generated/prisma/enums";
import { ruleKey } from "@/lib/categorizacao/normalizar";
import { daysBetween, type ISODate } from "@/lib/datas";

export type PairCandidate = {
  id: number;
  accountId: number;
  date: ISODate;
  amountCents: number;
  description: string;
  paymentMethod: PaymentMethod;
  isTransfer: boolean;
  categoryLocked: boolean;
  transferPeerId: number | null;
};

/** As duas pontas podem cair em dias diferentes (fim de semana, compensação). */
export const PAIR_WINDOW_DAYS = 4;

const isMoneyMove = (tx: PairCandidate) => tx.paymentMethod === "PIX" || tx.paymentMethod === "TRANSFER";

/** Nomes em comum: "PIX ENVIADO ANA B LIMA" e "PIX RECEBIDO ANA LIMA". */
function sharedNames(a: string, b: string): number {
  const words = new Set(ruleKey(a).split(" ").filter((word) => word.length >= 3));
  return ruleKey(b)
    .split(" ")
    .filter((word, index, all) => words.has(word) && all.indexOf(word) === index).length;
}

function canPair(tx: PairCandidate): boolean {
  return tx.transferPeerId === null && tx.amountCents !== 0 && (tx.isTransfer || (!tx.categoryLocked && isMoneyMove(tx)));
}

function closest(target: PairCandidate, options: PairCandidate[], accept: (other: PairCandidate) => boolean) {
  let best: PairCandidate | null = null;
  let bestDistance = Infinity;
  for (const other of options) {
    if (other.accountId === target.accountId || other.amountCents !== -target.amountCents) continue;
    const distance = Math.abs(daysBetween(target.date, other.date));
    if (distance > PAIR_WINDOW_DAYS || !accept(other)) continue;
    if (distance < bestDistance || (distance === bestDistance && best && other.id < best.id)) {
      best = other;
      bestDistance = distance;
    }
  }
  return best;
}

/**
 * Pares automáticos, sem risco de juntar coisas diferentes:
 * - as duas pontas já foram reconhecidas como transferência (fatura, aplicação...); ou
 * - são Pix/TED com o mesmo valor e o mesmo nome nos dois lados (você mandando para você).
 */
export function findTransferPairs(candidates: PairCandidate[]): { outId: number; inId: number }[] {
  const eligible = candidates.filter(canPair);
  const outs = eligible.filter((tx) => tx.amountCents < 0).sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
  const free = new Set(eligible.filter((tx) => tx.amountCents > 0));
  const pairs: { outId: number; inId: number }[] = [];

  for (const out of outs) {
    const match = closest(out, [...free], (other) => {
      if (out.isTransfer && other.isTransfer) return true;
      return isMoneyMove(out) && isMoneyMove(other) && sharedNames(out.description, other.description) >= 2;
    });
    if (match) {
      free.delete(match);
      pairs.push({ outId: out.id, inId: match.id });
    }
  }
  return pairs;
}

/**
 * Quando você marca uma movimentação como transferência entre suas contas, procura
 * a outra ponta: valor oposto, outra conta, até 4 dias de diferença.
 */
export function findCounterpart(target: PairCandidate, candidates: PairCandidate[]): PairCandidate | null {
  return closest(
    target,
    candidates.filter((tx) => tx.id !== target.id && tx.transferPeerId === null && (tx.isTransfer || !tx.categoryLocked)),
    () => true,
  );
}
