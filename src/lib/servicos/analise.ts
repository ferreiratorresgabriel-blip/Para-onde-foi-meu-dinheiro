import "server-only";
import { db } from "@/lib/db";
import { analyzeMonth, type AnalysisTx } from "@/lib/calculos/mes";
import { summarize } from "@/lib/calculos/resumo";
import { dailyPlan, everydayExpense, pendingSalary } from "@/lib/calculos/ritmo";
import { BASELINE_MONTHS, DEFAULT_THRESHOLDS, previousMonth, type Thresholds } from "@/lib/calculos/semaforo";
import { cashCoverage, toSummary } from "@/lib/consultas";
import { firstDayOfMonth, lastDayOfMonth, monthKey, type ISODate } from "@/lib/datas";

/** Limites do semáforo escolhidos nas configurações. */
export async function loadThresholds(): Promise<Thresholds> {
  const setting = await db.setting.findUnique({ where: { id: 1 } });
  return setting ? { greenBelowPct: setting.greenBelowPct, redAbovePct: setting.redAbovePct } : DEFAULT_THRESHOLDS;
}

/** Data da movimentação mais antiga: define quais meses já estão completos. */
export async function loadDataStart(): Promise<ISODate | null> {
  const result = await db.transaction.aggregate({ _min: { date: true } });
  return result._min.date;
}

/**
 * Movimentações de `fromMonth` até `until`, prontas para os cálculos:
 * saque já descontado do que foi lançado em dinheiro e pagamentos de contas marcados.
 */
export async function loadAnalysisTransactions(fromMonth: string, until: ISODate): Promise<AnalysisTx[]> {
  const [rows, coverage, billPayments] = await Promise.all([
    db.transaction.findMany({
      where: { date: { gte: `${fromMonth}-01`, lte: until } },
      include: { category: true, account: true },
      orderBy: [{ date: "asc" }, { id: "asc" }],
    }),
    cashCoverage(),
    db.bill.findMany({ where: { paidTransactionId: { not: null } }, select: { paidTransactionId: true } }),
  ]);
  const paidIds = new Set(billPayments.map((bill) => bill.paidTransactionId));
  return rows.map((tx) => ({
    ...toSummary(tx, coverage),
    date: tx.date,
    categoryId: tx.categoryId,
    paymentMethod: tx.paymentMethod,
    description: tx.description,
    paysBill: paidIds.has(tx.id),
  }));
}

/**
 * Análise completa de um mês. Carrega também os meses anteriores: os 3 da média,
 * ou mais com `monthsBack` (o gráfico de ganhos usa 6 meses).
 */
export async function loadMonthAnalysis(month: string, today: ISODate, monthsBack = BASELINE_MONTHS) {
  const until = monthKey(today) === month ? today : lastDayOfMonth(`${month}-01`);
  const [transactions, dataStart, thresholds] = await Promise.all([
    loadAnalysisTransactions(previousMonth(month, Math.max(monthsBack, BASELINE_MONTHS)), until),
    loadDataStart(),
    loadThresholds(),
  ]);
  const analysis = analyzeMonth({ month, today, transactions, dataStart, thresholds });
  return { analysis, transactions, thresholds, dataStart };
}

/** Tudo que o Início precisa: o mês, o limite de hoje e a previsão. */
export async function loadHome(today: ISODate) {
  const month = monthKey(today);
  const [{ analysis, transactions, thresholds }, salary, upcoming] = await Promise.all([
    loadMonthAnalysis(month, today),
    db.category.findUnique({ where: { slug: "salario" }, select: { id: true } }),
    // Contas deste mês que ainda faltam pagar (inclusive as atrasadas). A fatura do cartão
    // fica de fora: as compras dela já contaram como gasto no dia em que foram feitas.
    db.bill.aggregate({
      where: { paidDate: null, kind: { not: "CARD_BILL" }, dueDate: { gte: firstDayOfMonth(today), lte: lastDayOfMonth(today) } },
      _sum: { amountCents: true },
    }),
  ]);
  const pending = salary
    ? pendingSalary({
        today,
        transactions,
        baselineMonths: analysis.baselineMonths,
        isSalary: (tx) => tx.categoryId === salary.id,
      })
    : null;
  const plan = dailyPlan({
    today,
    incomeCents: analysis.incomeCents,
    expenseCents: analysis.expenseCents,
    everydayExpenseCents: everydayExpense(analysis.transactions),
    upcomingBillsCents: upcoming._sum.amountCents ?? 0,
    expectedIncomeCents: pending?.cents ?? 0,
    thresholds,
    learning: analysis.baselineMonths.length === 0,
  });
  // O mês passado, para o cartão "Seu relatório chegou" nos primeiros dias do mês.
  const lastMonth = previousMonth(month);
  const lastMonthTransactions = transactions.filter((tx) => monthKey(tx.date) === lastMonth);
  return {
    analysis,
    plan,
    pendingSalary: pending,
    upcomingBillsCents: upcoming._sum.amountCents ?? 0,
    lastMonth: lastMonthTransactions.length > 0 ? { month: lastMonth, ...summarize(lastMonthTransactions) } : null,
  };
}
