// "Hoje você pode gastar R$ X" e "No ritmo atual, você fecha o mês com R$ Y".
//
// Dinheiro livre = o que entrou + o salário que ainda deve entrar
//                  − o que já saiu − as contas a pagar que ainda vencem neste mês.
// Limite de hoje  = dinheiro livre ÷ dias que faltam (contando hoje).
// Ritmo           = gasto do dia a dia até hoje ÷ dias que já passaram
//                   (pagamentos de contas cadastradas ficam fora, porque já estão nas contas a pagar).
// Previsão        = dinheiro livre − ritmo × dias que faltam.
//
// Como o limite e a previsão usam os mesmos dias, eles concordam: se o ritmo cabe no
// limite, a previsão fecha positiva.

import type { TrafficLight } from "@/lib/cores";
import { dayOfMonth, daysInMonth, monthKey, type ISODate } from "@/lib/datas";
import { sideAmount, sideOf } from "./resumo";
import type { AnalysisTx } from "./mes";
import { trafficLight, type Thresholds } from "./semaforo";

export type DailyPlan = {
  /** Dias que faltam no mês, contando hoje. */
  daysLeft: number;
  /** Dinheiro livre para o resto do mês. Negativo = já faltou. */
  freeCents: number;
  /** Quanto dá para gastar por dia daqui até o fim do mês (nunca negativo). */
  limitCents: number;
  /** Gasto médio por dia no dia a dia, neste mês. */
  paceCents: number;
  /** Como o mês fecha se o ritmo continuar. Negativo = vai faltar. */
  projectionCents: number;
  /** Ritmo comparado com o limite (cinza enquanto o app aprende seu padrão). */
  light: TrafficLight;
};

export function dailyPlan(input: {
  today: ISODate;
  incomeCents: number;
  expenseCents: number;
  /** Parte do gasto do mês que é do dia a dia (sem pagamentos de contas cadastradas). */
  everydayExpenseCents: number;
  /** Contas a pagar em aberto que vencem de hoje até o fim do mês. */
  upcomingBillsCents: number;
  /** Ganho que costuma entrar e ainda não entrou neste mês (ex.: salário). */
  expectedIncomeCents: number;
  thresholds: Thresholds;
  /** Sem meses de referência o semáforo fica cinza. */
  learning: boolean;
}): DailyPlan {
  const [year, month] = monthKey(input.today).split("-").map(Number);
  const day = dayOfMonth(input.today);
  const daysLeft = daysInMonth(year, month) - day + 1;
  const freeCents = input.incomeCents + input.expectedIncomeCents - input.expenseCents - input.upcomingBillsCents;
  const limitCents = freeCents > 0 ? Math.floor(freeCents / daysLeft) : 0;
  const paceCents = Math.max(0, Math.round(input.everydayExpenseCents / day));
  const projectionCents = freeCents - paceCents * daysLeft;

  let light: TrafficLight;
  if (input.learning) light = "aprendendo";
  else if (freeCents <= 0) light = "vermelho";
  else light = trafficLight(paceCents, limitCents, input.thresholds);

  return { daysLeft, freeCents, limitCents, paceCents, projectionCents, light };
}

/** Gasto do dia a dia: tudo que é gasto, menos o pagamento de contas cadastradas. */
export function everydayExpense(transactions: AnalysisTx[]): number {
  return transactions
    .filter((tx) => sideOf(tx) === "expense" && !tx.paysBill)
    .reduce((sum, tx) => sum + sideAmount(tx), 0);
}

/**
 * Salário que ainda deve entrar neste mês.
 * Só conta se ele entrou em todos os meses de referência (pelo menos 2) e se ainda não
 * passou muito do dia em que costuma cair. Assim, no começo do mês, antes do pagamento,
 * o limite diário não aparece zerado.
 */
export function pendingSalary(input: {
  today: ISODate;
  transactions: AnalysisTx[];
  baselineMonths: string[];
  isSalary: (tx: AnalysisTx) => boolean;
  /** Dias de folga depois do dia de costume antes de desistir de esperar. */
  graceDays?: number;
}): { cents: number; usualLastDay: number } | null {
  const { today, transactions, baselineMonths: months, isSalary } = input;
  if (months.length < 2) return null;
  const current = monthKey(today);
  const totals = new Map<string, number>();
  let usualLastDay = 0;
  for (const tx of transactions) {
    if (!isSalary(tx) || sideOf(tx) !== "income") continue;
    const month = monthKey(tx.date);
    if (month !== current && !months.includes(month)) continue;
    totals.set(month, (totals.get(month) ?? 0) + sideAmount(tx));
    if (month !== current) usualLastDay = Math.max(usualLastDay, dayOfMonth(tx.date));
  }
  if (months.some((month) => (totals.get(month) ?? 0) <= 0)) return null;
  if (dayOfMonth(today) > usualLastDay + (input.graceDays ?? 5)) return null;
  const average = months.reduce((sum, month) => sum + totals.get(month)!, 0) / months.length;
  const pending = Math.round(average - (totals.get(current) ?? 0));
  return pending > 0 ? { cents: pending, usualLastDay } : null;
}
