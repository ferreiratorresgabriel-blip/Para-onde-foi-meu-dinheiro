import type { BillStatus } from "@/lib/cores";
import { daysBetween, type ISODate } from "@/lib/datas";

export type BillForStatus = { dueDate: ISODate; paidDate: ISODate | null };

/** Status de uma conta a pagar em relação a hoje. */
export function billStatus(bill: BillForStatus, today: ISODate): BillStatus {
  if (bill.paidDate) return "paga";
  if (bill.dueDate < today) return "atrasada";
  if (bill.dueDate === today) return "vence-hoje";
  return "a-vencer";
}

/** Frase curta do vencimento: "vence hoje", "vence amanhã", "venceu há 2 dias"... */
export function dueText(bill: BillForStatus, today: ISODate): string {
  if (bill.paidDate) return bill.paidDate <= bill.dueDate ? "paga em dia" : "paga com atraso";
  const days = daysBetween(today, bill.dueDate);
  if (days === 0) return "vence hoje";
  if (days === 1) return "vence amanhã";
  if (days > 1) return `vence em ${days} dias`;
  if (days === -1) return "venceu ontem";
  return `venceu há ${-days} dias`;
}
