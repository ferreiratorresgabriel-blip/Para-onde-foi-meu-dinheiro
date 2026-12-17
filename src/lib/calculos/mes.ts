// Análise de um mês: totais, semáforo do total e de cada categoria, comparação com o
// mês anterior e divisão por forma de pagamento. Funções puras: recebem as transações
// e devolvem números, para serem testadas sem banco de dados.

import type { PaymentMethod } from "@/generated/prisma/enums";
import type { TrafficLight } from "@/lib/cores";
import { dayOfMonth, daysInMonth, lastDayOfMonth, monthKey, type ISODate } from "@/lib/datas";
import { sideAmount, sideOf, summarize, totalsBy, type GroupTotal, type SummaryTransaction } from "./resumo";
import {
  averageUntil,
  baselineMonths,
  cutoffDay,
  isMonthCovered,
  previousMonth,
  sumUntil,
  trafficLight,
  type SpendEntry,
  type Thresholds,
} from "./semaforo";

export type AnalysisTx = SummaryTransaction & {
  date: ISODate;
  categoryId: number | null;
  paymentMethod: PaymentMethod;
  description: string;
  /** Pagamento de uma conta a pagar cadastrada: fica fora do gasto "do dia a dia". */
  paysBill?: boolean;
};

export type CategoryLine = {
  categoryId: number | null;
  totalCents: number;
  count: number;
  /** Fração do total gasto no mês (0 a 1). */
  share: number;
  /** Média até o mesmo dia nos meses de referência. null = ainda aprendendo. */
  expectedCents: number | null;
  light: TrafficLight;
  /** Gasto no mês anterior até o mesmo dia. null quando não há dados do mês anterior. */
  previousCents: number | null;
};

export type MonthAnalysis = {
  month: string;
  isCurrent: boolean;
  /** Até que dia do mês os números vão (hoje, ou o último dia num mês fechado). */
  day: number;
  daysInMonth: number;
  incomeCents: number;
  expenseCents: number;
  balanceCents: number;
  /** Meses usados para a média (do mais recente para o mais antigo). */
  baselineMonths: string[];
  /** Gasto médio até o mesmo dia. null = ainda aprendendo. */
  expectedExpenseCents: number | null;
  light: TrafficLight;
  /** Gasto do mês anterior até o mesmo dia. null sem dados. */
  previousExpenseCents: number | null;
  categories: CategoryLine[];
  paymentMethods: GroupTotal<PaymentMethod>[];
  incomeByCategory: GroupTotal<number | null>[];
  /** Transações do mês (até `day`), para detalhes como assinaturas e gastinhos. */
  transactions: AnalysisTx[];
};

/** Saídas reduzidas a data, valor gasto e categoria (estornos entram negativos). */
export function expenseEntries(transactions: AnalysisTx[]): SpendEntry<number | null>[] {
  return transactions
    .filter((tx) => sideOf(tx) === "expense")
    .map((tx) => ({ date: tx.date, cents: sideAmount(tx), key: tx.categoryId }));
}

/**
 * Analisa o mês `month`. `transactions` deve trazer também os 3 meses anteriores
 * (para a média) e `dataStart` é a data da movimentação mais antiga do app.
 */
export function analyzeMonth(input: {
  month: string;
  today: ISODate;
  transactions: AnalysisTx[];
  dataStart: ISODate | null;
  thresholds: Thresholds;
}): MonthAnalysis {
  const { month, today, transactions, dataStart, thresholds } = input;
  const isCurrent = monthKey(today) === month;
  const [year, monthNumber] = month.split("-").map(Number);
  const length = daysInMonth(year, monthNumber);
  const day = isCurrent ? dayOfMonth(today) : length;
  // No último dia do mês (ou num mês fechado) a comparação é com os meses inteiros.
  const wholeMonth = !isCurrent || today === lastDayOfMonth(today);
  const until = isCurrent ? today : lastDayOfMonth(`${month}-01`);

  const monthTransactions = transactions.filter((tx) => monthKey(tx.date) === month && tx.date <= until);
  const { incomeCents, expenseCents, balanceCents } = summarize(monthTransactions);

  const entries = expenseEntries(transactions);
  const months = baselineMonths(month, dataStart);
  const average = averageUntil(entries, months, day, wholeMonth);
  const expectedExpenseCents = average ? average.total : null;

  const previous = previousMonth(month);
  const previousSums = isMonthCovered(previous, dataStart)
    ? sumUntil(entries, previous, cutoffDay(previous, day, wholeMonth))
    : null;

  const categories: CategoryLine[] = totalsBy(monthTransactions, "expense", (tx) => tx.categoryId).map((group) => {
    const expected = average ? (average.byKey.get(group.key) ?? 0) : null;
    return {
      categoryId: group.key,
      totalCents: group.totalCents,
      count: group.count,
      share: expenseCents > 0 ? group.totalCents / expenseCents : 0,
      expectedCents: expected,
      light: trafficLight(group.totalCents, expected, thresholds),
      previousCents: previousSums ? (previousSums.byKey.get(group.key) ?? 0) : null,
    };
  });

  return {
    month,
    isCurrent,
    day,
    daysInMonth: length,
    incomeCents,
    expenseCents,
    balanceCents,
    baselineMonths: months,
    expectedExpenseCents,
    light: trafficLight(expenseCents, expectedExpenseCents, thresholds),
    previousExpenseCents: previousSums ? previousSums.total : null,
    categories,
    paymentMethods: totalsBy(monthTransactions, "expense", (tx) => tx.paymentMethod),
    incomeByCategory: totalsBy(monthTransactions, "income", (tx) => tx.categoryId),
    transactions: monthTransactions,
  };
}

/**
 * O "maior vilão" do mês: a categoria que mais passou da sua média até hoje.
 * Se nenhuma passou (ou ainda não há média), é simplesmente a categoria com o maior gasto.
 * "Sem categoria" fica de fora: não dá para cortar o que não se sabe o que é.
 */
export function pickVillain(
  lines: CategoryLine[],
): { line: CategoryLine; reason: "acima-da-media"; excessCents: number } | { line: CategoryLine; reason: "maior-gasto" } | null {
  const named = lines.filter((line) => line.categoryId !== null);
  if (named.length === 0) return null;
  let worst: CategoryLine | null = null;
  let worstExcess = 0;
  for (const line of named) {
    if (line.expectedCents === null || (line.light !== "vermelho" && line.light !== "amarelo")) continue;
    const excess = line.totalCents - line.expectedCents;
    if (excess > worstExcess) {
      worst = line;
      worstExcess = excess;
    }
  }
  if (worst) return { line: worst, reason: "acima-da-media", excessCents: worstExcess };
  const biggest = named.reduce((a, b) => (b.totalCents > a.totalCents ? b : a));
  return { line: biggest, reason: "maior-gasto" };
}

export type Villain = NonNullable<ReturnType<typeof pickVillain>>;

/** Total que entrou em cada mês (para o gráfico dos últimos meses). */
export function incomeByMonth(transactions: AnalysisTx[], months: string[]): { month: string; totalCents: number }[] {
  const totals = new Map(months.map((month) => [month, 0]));
  for (const tx of transactions) {
    const month = monthKey(tx.date);
    if (!totals.has(month) || sideOf(tx) !== "income") continue;
    totals.set(month, totals.get(month)! + sideAmount(tx));
  }
  return months.map((month) => ({ month, totalCents: totals.get(month)! }));
}

/** Total gasto em cada mês. */
export function expenseByMonth(transactions: AnalysisTx[], months: string[]): { month: string; totalCents: number }[] {
  const totals = new Map(months.map((month) => [month, 0]));
  for (const tx of transactions) {
    const month = monthKey(tx.date);
    if (!totals.has(month) || sideOf(tx) !== "expense") continue;
    totals.set(month, totals.get(month)! + sideAmount(tx));
  }
  return months.map((month) => ({ month, totalCents: totals.get(month)! }));
}
