// Semáforo dos gastos: compara o que você gastou com a SUA média, nunca com a de outras pessoas.
//
// - A média vem dos 3 últimos meses completos (ou dos que existirem).
// - No mês em andamento, a comparação é "até o mesmo dia": no dia 17, o gasto até o dia 17
//   é comparado com a média do que você gastou até o dia 17 nos meses de referência.
// - Sem nenhum mês completo ainda, tudo fica cinza: "Ainda estou aprendendo seu padrão".

import type { TrafficLight } from "@/lib/cores";
import { addDays, addMonths, daysInMonth, monthKey, type ISODate } from "@/lib/datas";

export type Thresholds = {
  /** Abaixo deste % da média = verde. */
  greenBelowPct: number;
  /** Acima deste % da média = vermelho. Entre os dois = amarelo. */
  redAbovePct: number;
};

export const DEFAULT_THRESHOLDS: Thresholds = { greenBelowPct: 90, redAbovePct: 110 };

/** Quantos meses completos entram na média. */
export const BASELINE_MONTHS = 3;

/**
 * Um mês conta como "completo" se os dados começam até o dia 3 dele: extratos costumam
 * começar no primeiro dia útil, e um ou dois dias sem movimento não estragam a média.
 */
const START_TOLERANCE_DAYS = 2;

/** Cor do semáforo para um gasto comparado com o esperado. */
export function trafficLight(spentCents: number, expectedCents: number | null, thresholds: Thresholds): TrafficLight {
  if (expectedCents === null) return "aprendendo";
  if (expectedCents <= 0) return spentCents > 0 ? "vermelho" : "verde";
  // Conta em inteiros (gasto × 100 contra média × %), sem erro de arredondamento nos limites.
  if (spentCents * 100 < expectedCents * thresholds.greenBelowPct) return "verde";
  if (spentCents * 100 > expectedCents * thresholds.redAbovePct) return "vermelho";
  return "amarelo";
}

/** Quanto o gasto representa da média (1 = igual à média). null sem média. */
export function ratioToExpected(spentCents: number, expectedCents: number | null): number | null {
  if (expectedCents === null || expectedCents <= 0) return null;
  return spentCents / expectedCents;
}

/** "2026-12" -> "2026-11" */
export function previousMonth(month: string, count = 1): string {
  return monthKey(addMonths(`${month}-01`, -count));
}

/** O mês está todo coberto pelos dados (que começam em `dataStart`)? */
export function isMonthCovered(month: string, dataStart: ISODate | null): boolean {
  if (!dataStart) return false;
  return dataStart <= addDays(`${month}-01`, START_TOLERANCE_DAYS);
}

/** Meses de referência para a média: até 3 meses completos imediatamente antes de `month`. */
export function baselineMonths(month: string, dataStart: ISODate | null, max = BASELINE_MONTHS): string[] {
  const months: string[] = [];
  for (let back = 1; back <= max; back++) {
    const candidate = previousMonth(month, back);
    if (!isMonthCovered(candidate, dataStart)) break; // os meses mais antigos também não estão
    months.push(candidate);
  }
  return months;
}

/**
 * Até que dia de um mês de referência somar, para comparar com o mês analisado.
 * No último dia do mês (ou num mês já fechado) vale o mês inteiro, mesmo que ele tenha
 * mais dias: 28 de fevereiro se compara com janeiro inteiro, não com 28 de janeiro.
 */
export function cutoffDay(referenceMonth: string, day: number, wholeMonth: boolean): number {
  const [year, month] = referenceMonth.split("-").map(Number);
  const length = daysInMonth(year, month);
  return wholeMonth ? length : Math.min(day, length);
}

/** Uma saída já reduzida ao que interessa ao semáforo: data, valor gasto (positivo) e grupo. */
export type SpendEntry<K> = { date: ISODate; cents: number; key: K };

/** Soma de um mês até o dia de corte, por grupo e no total. */
export function sumUntil<K>(entries: SpendEntry<K>[], month: string, lastDay: number) {
  const byKey = new Map<K, number>();
  let total = 0;
  const limit = `${month}-${String(lastDay).padStart(2, "0")}`;
  for (const entry of entries) {
    if (monthKey(entry.date) !== month || entry.date > limit) continue;
    total += entry.cents;
    byKey.set(entry.key, (byKey.get(entry.key) ?? 0) + entry.cents);
  }
  return { total, byKey };
}

/**
 * Média dos meses de referência até o mesmo dia, por grupo e no total.
 * Sem meses de referência devolve null: o app ainda está aprendendo.
 */
export function averageUntil<K>(
  entries: SpendEntry<K>[],
  months: string[],
  day: number,
  wholeMonth: boolean,
): { total: number; byKey: Map<K, number> } | null {
  if (months.length === 0) return null;
  const byKey = new Map<K, number>();
  let total = 0;
  for (const month of months) {
    const sums = sumUntil(entries, month, cutoffDay(month, day, wholeMonth));
    total += sums.total;
    for (const [key, cents] of sums.byKey) byKey.set(key, (byKey.get(key) ?? 0) + cents);
  }
  for (const [key, cents] of byKey) byKey.set(key, Math.round(cents / months.length));
  return { total: Math.round(total / months.length), byKey };
}
