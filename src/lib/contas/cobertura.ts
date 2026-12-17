// "O saldo previsto cobre as contas da semana?"
//
// Saldo previsto = o que há hoje nas contas (corrente, poupança e dinheiro vivo)
//                  − o gasto do dia a dia previsto para os próximos 7 dias.
// Contas da semana = as em aberto que vencem nos próximos 7 dias, mais as atrasadas.

import { addDays, type ISODate } from "@/lib/datas";

export const COVERAGE_DAYS = 7;

export type WeekCoverage = {
  billsCents: number;
  projectedCents: number;
  /** Quanto falta para pagar tudo. 0 = cobre. */
  shortfallCents: number;
};

export function weekCoverage(input: {
  today: ISODate;
  liquidBalanceCents: number;
  /** Gasto médio por dia que sai da conta (sem as compras no cartão, que só saem na fatura). */
  dailyCashPaceCents: number;
  bills: { dueDate: ISODate; amountCents: number; paidDate: ISODate | null }[];
}): WeekCoverage | null {
  const until = addDays(input.today, COVERAGE_DAYS - 1);
  const billsCents = input.bills
    .filter((bill) => !bill.paidDate && bill.dueDate <= until)
    .reduce((sum, bill) => sum + bill.amountCents, 0);
  if (billsCents === 0) return null;
  const projectedCents = input.liquidBalanceCents - input.dailyCashPaceCents * COVERAGE_DAYS;
  return { billsCents, projectedCents, shortfallCents: Math.max(0, billsCents - projectedCents) };
}
