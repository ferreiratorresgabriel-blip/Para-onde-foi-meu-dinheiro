import "server-only";
// Tarefas automáticas do app. Rodam sozinhas a cada poucos minutos enquanto o servidor
// está ligado (src/instrumentation.ts) e também podem ser chamadas pela rota /api/cron.
// Cada tarefa decide sozinha se é hora de trabalhar; chamar a mais não faz mal.
import { sendDueReminders } from "./lembretes";
import { runOpenFinanceSync } from "./openfinance";
import { sendMonthlyReportPush } from "./relatorio";

export type JobsSummary = {
  startedAt: string;
  reminders: number;
  coverageAlert: boolean;
  /** Avisou que o relatório do mês passado chegou. */
  monthlyReport: boolean;
  /** Movimentações novas trazidas pelo Open Finance nesta rodada. */
  bankTransactions: number;
  errors: string[];
};

let running: Promise<JobsSummary> | null = null;

/** Roda as tarefas (se já estiverem rodando, espera a rodada atual em vez de começar outra). */
export function runScheduledJobs(now: Date = new Date()): Promise<JobsSummary> {
  running ??= runAll(now).finally(() => {
    running = null;
  });
  return running;
}

async function runAll(now: Date): Promise<JobsSummary> {
  const summary: JobsSummary = {
    startedAt: now.toISOString(),
    reminders: 0,
    coverageAlert: false,
    monthlyReport: false,
    bankTransactions: 0,
    errors: [],
  };
  // Primeiro os bancos: os lembretes e as contas pagas já usam os dados novos.
  try {
    const sync = await runOpenFinanceSync(now);
    summary.bankTransactions = sync.imported;
    if (sync.failures > 0) summary.errors.push("open-finance");
  } catch {
    summary.errors.push("open-finance");
  }
  try {
    const reminders = await sendDueReminders(now);
    summary.reminders = reminders.reminders;
    summary.coverageAlert = reminders.coverageAlert;
  } catch {
    summary.errors.push("lembretes");
  }
  try {
    summary.monthlyReport = await sendMonthlyReportPush(now);
  } catch {
    summary.errors.push("relatorio");
  }
  if (summary.errors.length > 0) console.warn(`Tarefas automáticas com falha: ${summary.errors.join(", ")}.`);
  return summary;
}
