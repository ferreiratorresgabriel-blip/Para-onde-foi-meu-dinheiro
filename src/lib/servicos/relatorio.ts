import "server-only";
// Relatório do mês: carrega os dados do mês fechado e avisa no celular quando ele chega.
import { summarize } from "@/lib/calculos/resumo";
import { allCategories } from "@/lib/consultas";
import { db } from "@/lib/db";
import { currentHourInBrazil, lastDayOfMonth, todayISO, type ISODate } from "@/lib/datas";
import { isReportPushDue, lastClosedMonth, reportPushMessage } from "@/lib/relatorio/aviso";
import { buildMonthlyReport, type MonthlyReport } from "@/lib/relatorio/relatorio";
import { loadAnalysisTransactions, loadMonthAnalysis } from "./analise";
import { isPushConfigured, pushDeviceCount, sendPush } from "./push";

/** Relatório de um mês fechado. null quando o mês não tem nenhuma movimentação. */
export async function loadMonthlyReport(month: string, today: ISODate): Promise<MonthlyReport | null> {
  const first = `${month}-01`;
  const [{ analysis, transactions, dataStart }, categories, bills] = await Promise.all([
    loadMonthAnalysis(month, today),
    allCategories(),
    db.bill.findMany({
      where: { dueDate: { gte: first, lte: lastDayOfMonth(first) } },
      select: { id: true, name: true, amountCents: true, dueDate: true, paidDate: true },
    }),
  ]);
  if (analysis.transactions.length === 0) return null;
  return buildMonthlyReport({ analysis, history: transactions, dataStart, bills, categories, today });
}

/** Entrou, saiu e sobrou num mês (null se o mês não tem movimentação). */
export async function monthTotals(month: string) {
  const transactions = await loadAnalysisTransactions(month, lastDayOfMonth(`${month}-01`));
  if (transactions.length === 0) return null;
  return summarize(transactions);
}

/** Avisa no celular que o relatório do mês passado chegou (uma vez por mês). */
export async function sendMonthlyReportPush(now: Date): Promise<boolean> {
  if (!isPushConfigured() || (await pushDeviceCount()) === 0) return false;
  const today = todayISO(now);
  const setting = await db.setting.findUnique({ where: { id: 1 } });
  const due = isReportPushDue({
    today,
    hour: currentHourInBrazil(now),
    reminderHour: setting?.reminderHour ?? 8,
    lastReportMonth: setting?.lastReportMonth ?? null,
  });
  if (!due) return false;

  const month = lastClosedMonth(today);
  const totals = await monthTotals(month);
  if (!totals) return false;
  const sent = await sendPush({ ...reportPushMessage(month, totals), tag: `relatorio-${month}`, url: `/relatorio?mes=${month}` });
  if (sent.sent === 0) return false;
  await db.setting.upsert({ where: { id: 1 }, update: { lastReportMonth: month }, create: { id: 1, lastReportMonth: month } });
  return true;
}
