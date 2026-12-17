// Saque x gastos em dinheiro: o dinheiro sacado conta como gasto em "Saques" no dia do
// saque, porque em geral ninguém anota para onde ele foi. Quando você lança pelo "+" um
// gasto em dinheiro, ele "explica" parte de um saque: entra na categoria certa e sai de
// "Saques". Assim o mesmo dinheiro nunca conta duas vezes.
import { addDays, type ISODate } from "@/lib/datas";

export type CashMovement = {
  id: number;
  date: ISODate;
  /** Valor positivo, em centavos. */
  amountCents: number;
};

/** Um saque só explica gastos em dinheiro feitos até 60 dias depois dele. */
export const CASH_WINDOW_DAYS = 60;

const byDate = (a: CashMovement, b: CashMovement) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id - b.id);

/**
 * Quanto de cada saque foi explicado por gastos em dinheiro (o saque mais antigo primeiro).
 * Devolve id do saque -> centavos explicados.
 */
export function allocateCash(withdrawals: CashMovement[], cashExpenses: CashMovement[]): Map<number, number> {
  const pending = [...withdrawals].sort(byDate).map((w) => ({ ...w, left: w.amountCents }));
  const covered = new Map<number, number>();

  for (const expense of [...cashExpenses].sort(byDate)) {
    let toCover = expense.amountCents;
    for (const withdrawal of pending) {
      if (toCover === 0) break;
      if (withdrawal.date > expense.date) break; // saques futuros não pagam gastos de antes
      if (withdrawal.left === 0 || addDays(withdrawal.date, CASH_WINDOW_DAYS) < expense.date) continue;
      const used = Math.min(withdrawal.left, toCover);
      withdrawal.left -= used;
      toCover -= used;
      covered.set(withdrawal.id, (covered.get(withdrawal.id) ?? 0) + used);
    }
  }
  return covered;
}

/** Quanto o saque ainda pesa em "Saques" depois de descontar o que foi explicado. */
export function effectiveAmount(tx: { id: number; amountCents: number }, covered: Map<number, number>): number {
  return tx.amountCents + (covered.get(tx.id) ?? 0);
}
