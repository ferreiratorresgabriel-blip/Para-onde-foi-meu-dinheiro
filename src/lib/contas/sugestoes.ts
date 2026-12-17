// "Parece conta fixa": pagamentos que se repetem todo mês, perto do mesmo dia e com
// valor parecido, e que ainda não estão nas contas a pagar. O app sugere cadastrar.

import type { PaymentMethod } from "@/generated/prisma/enums";
import { ruleKey } from "@/lib/categorizacao/normalizar";
import { dayOfMonth, monthKey, type ISODate } from "@/lib/datas";
import { capitalize } from "@/lib/texto";
import { nameWords, sameKey } from "./baixa";

export type SuggestionTx = {
  date: ISODate;
  amountCents: number;
  description: string;
  categoryId: number | null;
  paymentMethod: PaymentMethod;
  isTransfer: boolean;
  /** Já é pagamento de uma conta cadastrada. */
  paysBill: boolean;
};

export type ExistingBill = { name: string; amountCents: number; dueDate: ISODate; matchKey: string | null };

export type BillSuggestion = {
  /** Chave do extrato (para lembrar se você disse "Não é conta"). */
  key: string;
  name: string;
  /** Dia do mês em que costuma ser paga. */
  typicalDay: number;
  /** Valor do pagamento mais recente. */
  amountCents: number;
  months: number;
  categoryId: number | null;
  kind: "BOLETO" | "FIXED";
};

/** Formas de pagamento de contas (compras no cartão, dinheiro e saque ficam de fora). */
const BILL_METHODS = new Set<PaymentMethod>(["BOLETO", "PIX", "TRANSFER", "DEBIT", "OTHER"]);
/** Em quantos meses diferentes o pagamento precisa aparecer. */
export const MIN_MONTHS = 3;
/** Variação máxima do valor (maior ÷ menor) para boleto, Pix e transferência. */
const BILL_TOLERANCE = 1.4;
/** Variação máxima do valor para compras no débito. */
const DEBIT_TOLERANCE = 1.05;

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) / 2)];
}

/** Nome sugerido: as duas primeiras palavras da descrição ("ENERGIA ELETRICA DISTRIB" -> "Energia eletrica"). */
function suggestedName(key: string): string {
  return capitalize(key.split(" ").slice(0, 2).join(" "));
}

/**
 * Procura pagamentos repetidos nas movimentações (o ideal é passar os últimos 4 meses).
 * Devolve no máximo `limit` sugestões, das mais caras para as mais baratas.
 */
export function suggestRecurringBills(
  transactions: SuggestionTx[],
  existing: ExistingBill[],
  dismissed: Set<string>,
  limit = 3,
): BillSuggestion[] {
  const groups = new Map<string, SuggestionTx[]>();
  for (const tx of transactions) {
    if (tx.amountCents >= 0 || tx.isTransfer || tx.paysBill || !BILL_METHODS.has(tx.paymentMethod)) continue;
    const key = ruleKey(tx.description);
    if (!key) continue;
    groups.set(key, [...(groups.get(key) ?? []), tx]);
  }

  const suggestions: BillSuggestion[] = [];
  for (const [key, txs] of groups) {
    if (dismissed.has(key)) continue;
    const perMonth = new Map<string, number>();
    for (const tx of txs) perMonth.set(monthKey(tx.date), (perMonth.get(monthKey(tx.date)) ?? 0) + 1);
    if (perMonth.size < MIN_MONTHS || [...perMonth.values()].some((count) => count > 2)) continue;

    // Boleto, Pix e transferência: conta de consumo (luz, água) varia até 40%.
    // Compra no débito só parece conta quando o valor é praticamente fixo (débito automático,
    // mensalidade); posto, mercado e farmácia variam e ficam de fora.
    const amounts = txs.map((tx) => -tx.amountCents);
    const onDebitCard = txs.filter((tx) => tx.paymentMethod === "DEBIT").length * 2 > txs.length;
    if (Math.max(...amounts) > Math.min(...amounts) * (onDebitCard ? DEBIT_TOLERANCE : BILL_TOLERANCE)) continue;
    const days = txs.map((tx) => dayOfMonth(tx.date));
    if (Math.max(...days) - Math.min(...days) > 7) continue;

    const latest = txs.reduce((a, b) => (b.date > a.date ? b : a));
    const typicalDay = median(days);
    const amountCents = -latest.amountCents;
    const words = new Set(key.split(" "));
    const alreadyBill = existing.some(
      (bill) =>
        (bill.matchKey !== null && sameKey(key, bill.matchKey)) ||
        nameWords(bill.name).some((word) => words.has(word)) ||
        (Math.abs(bill.amountCents - amountCents) <= amountCents * 0.15 && Math.abs(dayOfMonth(bill.dueDate) - typicalDay) <= 5),
    );
    if (alreadyBill) continue;

    const categoryCounts = new Map<number | null, number>();
    for (const tx of txs) categoryCounts.set(tx.categoryId, (categoryCounts.get(tx.categoryId) ?? 0) + 1);
    const categoryId = [...categoryCounts.entries()].sort((a, b) => b[1] - a[1])[0][0];
    const boletos = txs.filter((tx) => tx.paymentMethod === "BOLETO").length;

    suggestions.push({
      key,
      name: suggestedName(key),
      typicalDay,
      amountCents,
      months: perMonth.size,
      categoryId,
      kind: boletos * 2 >= txs.length ? "BOLETO" : "FIXED",
    });
  }
  return suggestions.sort((a, b) => b.amountCents - a.amountCents).slice(0, limit);
}
