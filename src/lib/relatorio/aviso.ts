// Quando o relatório do mês passado vira novidade: aviso no celular no dia 1º
// (na hora dos lembretes) e um cartão no Início até o dia 5.

import { previousMonth } from "@/lib/calculos/semaforo";
import { QUIET_FROM_HOUR } from "@/lib/contas/lembretes";
import { dayOfMonth, monthKey, monthName, type ISODate } from "@/lib/datas";
import { formatBRL } from "@/lib/dinheiro";

/** Até este dia do mês o relatório do mês passado aparece em destaque. */
export const REPORT_FRESH_DAYS = 5;

/** O último mês completo: o relatório que abre por padrão. */
export function lastClosedMonth(today: ISODate): string {
  return previousMonth(monthKey(today));
}

/** O relatório do mês passado ainda é novidade (do dia 1º ao dia 5)? */
export function isReportFresh(today: ISODate): boolean {
  return dayOfMonth(today) <= REPORT_FRESH_DAYS;
}

/**
 * Hora de avisar que o relatório chegou? No dia 1º a partir da hora dos lembretes;
 * se o servidor estava desligado, ainda vale até o dia 5. Um aviso por mês, nunca de madrugada.
 */
export function isReportPushDue(input: { today: ISODate; hour: number; reminderHour: number; lastReportMonth: string | null }): boolean {
  const month = lastClosedMonth(input.today);
  if (!isReportFresh(input.today)) return false;
  if (input.hour < input.reminderHour || input.hour >= QUIET_FROM_HOUR) return false;
  return (input.lastReportMonth ?? "") < month;
}

/** Texto do aviso: o resultado do mês em uma frase. */
export function reportPushMessage(month: string, summary: { incomeCents: number; expenseCents: number; balanceCents: number }) {
  const result = `${summary.balanceCents >= 0 ? "sobrou" : "faltou"} ${formatBRL(Math.abs(summary.balanceCents))}`;
  return {
    title: `Seu relatório de ${monthName(month)} chegou`,
    body: `Entrou ${formatBRL(summary.incomeCents)} e saiu ${formatBRL(summary.expenseCents)}: ${result}. Toque para ver para onde foi.`,
  };
}
