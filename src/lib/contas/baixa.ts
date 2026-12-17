// Baixa automática: achar no extrato o pagamento de uma conta a pagar.
//
// O pagamento precisa ser uma saída perto do vencimento (de 10 dias antes até 30 depois)
// e parecido com a conta: as palavras que o app já aprendeu dessa conta, o nome dela,
// ou a mesma categoria com o mesmo valor. A fatura do cartão é paga por transferência
// da conta corrente; as outras contas, por uma saída comum (nunca uma compra no cartão,
// a não ser assinatura).

import type { BillKind } from "@/generated/prisma/enums";
import { normalizeText, ruleKey } from "@/lib/categorizacao/normalizar";
import { addDays, daysBetween, type ISODate } from "@/lib/datas";

export type BillForMatch = {
  kind: BillKind;
  name: string;
  amountCents: number;
  dueDate: ISODate;
  paidDate: ISODate | null;
  matchKey: string | null;
  categoryId: number | null;
};

export type PaymentCandidate = {
  id: number;
  date: ISODate;
  amountCents: number;
  description: string;
  categoryId: number | null;
  isTransfer: boolean;
  /** A movimentação é de um cartão de crédito. */
  onCreditCard: boolean;
};

/** Palavras do nome da conta que não ajudam a reconhecer o pagamento. */
const GENERIC_BILL_WORDS = new Set(["conta", "contas", "pagamento", "mensal", "mensalidade", "boleto", "fatura", "parcela", "taxa", "valor"]);

/** Palavras que identificam a conta pelo nome que você deu ("Água e esgoto" -> agua, esgoto). */
export function nameWords(name: string): string[] {
  return normalizeText(name)
    .split(" ")
    .filter((word) => word.length >= 4 && !GENERIC_BILL_WORDS.has(word));
}

/** Duas chaves de extrato descrevem o mesmo pagamento quando as palavras de uma estão todas na outra. */
export function sameKey(a: string, b: string): boolean {
  if (!a || !b) return false;
  const wordsA = new Set(a.split(" "));
  const wordsB = new Set(b.split(" "));
  return [...wordsB].every((word) => wordsA.has(word)) || [...wordsA].every((word) => wordsB.has(word));
}

/** Janela de datas em que o pagamento pode aparecer. */
function inWindow(bill: BillForMatch, date: ISODate): boolean {
  if (bill.paidDate) return date >= addDays(bill.paidDate, -7) && date <= addDays(bill.paidDate, 10);
  return date >= addDays(bill.dueDate, -10) && date <= addDays(bill.dueDate, 30);
}

/**
 * Nota de quão bem a movimentação parece o pagamento da conta (menor é melhor),
 * ou null quando não pode ser. `relaxed`: você já disse que pagou, então basta o valor bater.
 */
export function paymentScore(bill: BillForMatch, tx: PaymentCandidate, relaxed = false): number | null {
  if (tx.amountCents >= 0 || !inWindow(bill, tx.date)) return null;
  if (bill.kind === "CARD_BILL") {
    if (!tx.isTransfer || tx.onCreditCard) return null;
  } else if (tx.isTransfer || (tx.onCreditCard && bill.kind !== "SUBSCRIPTION")) {
    return null;
  }

  const amount = -tx.amountCents;
  const ratio = Math.abs(amount - bill.amountCents) / Math.max(bill.amountCents, 1);
  const key = ruleKey(tx.description);
  const keyMatch = bill.matchKey ? sameKey(key, bill.matchKey) : false;
  const words = new Set(key.split(" "));
  const nameMatch = nameWords(bill.name).some((word) => words.has(word));
  const categoryMatch = bill.categoryId !== null && bill.categoryId === tx.categoryId;

  let valid: boolean;
  if (bill.kind === "CARD_BILL") {
    const cardWords = /\b(fatura|cartao)\b/.test(normalizeText(tx.description));
    valid = (keyMatch && ratio <= 0.6) || (cardWords && ratio <= 0.25) || (relaxed && ratio <= 0.02);
  } else {
    valid = ((keyMatch || nameMatch) && ratio <= 0.35) || (categoryMatch && ratio <= 0.05) || (relaxed && ratio <= 0.02);
  }
  if (!valid) return null;

  const anchor = bill.paidDate ?? bill.dueDate;
  return ratio * 100 + Math.abs(daysBetween(anchor, tx.date)) * 0.5 - (keyMatch ? 30 : 0) - (nameMatch ? 20 : 0) - (categoryMatch ? 5 : 0);
}

/** O pagamento mais provável da conta entre as movimentações, ou null. */
export function findPayment(bill: BillForMatch, candidates: PaymentCandidate[], relaxed = false): PaymentCandidate | null {
  let best: PaymentCandidate | null = null;
  let bestScore = Infinity;
  for (const tx of candidates) {
    const score = paymentScore(bill, tx, relaxed);
    if (score !== null && (score < bestScore || (score === bestScore && best && tx.date < best.date))) {
      best = tx;
      bestScore = score;
    }
  }
  return best;
}

/**
 * Liga várias contas a pagamentos de uma vez, sem usar a mesma movimentação duas vezes.
 * As contas que vencem antes escolhem primeiro.
 */
export function matchPayments<B extends BillForMatch & { id: number }>(
  bills: B[],
  candidates: PaymentCandidate[],
): { bill: B; payment: PaymentCandidate }[] {
  const used = new Set<number>();
  const result: { bill: B; payment: PaymentCandidate }[] = [];
  for (const bill of [...bills].sort((a, b) => (a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : a.id - b.id))) {
    const payment = findPayment(bill, candidates.filter((tx) => !used.has(tx.id)));
    if (payment) {
      used.add(payment.id);
      result.push({ bill, payment });
    }
  }
  return result;
}
