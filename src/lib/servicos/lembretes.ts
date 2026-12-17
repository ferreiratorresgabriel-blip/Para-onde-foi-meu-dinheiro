import "server-only";
// Envio dos lembretes de contas e do aviso "o saldo não cobre as contas da semana".
// Roda pelas tarefas automáticas (a cada poucos minutos); cada conta recebe no máximo
// um lembrete por dia, fora o "Lembrar mais tarde".
import { isReminderDue, QUIET_FROM_HOUR, reminderKind, reminderMessage } from "@/lib/contas/lembretes";
import { db } from "@/lib/db";
import { addDays, currentHourInBrazil, todayISO } from "@/lib/datas";
import { formatBRL } from "@/lib/dinheiro";
import { loadWeekCoverage } from "./contas";
import { isPushConfigured, pushDeviceCount, sendPush } from "./push";

/** Intervalo mínimo entre dois avisos de "saldo não cobre a semana". */
const COVERAGE_ALERT_EVERY_DAYS = 3;
/** Até quantos dias antes do vencimento uma conta pode pedir lembrete. */
const MAX_DAYS_BEFORE = 15;

export async function sendDueReminders(now: Date): Promise<{ reminders: number; coverageAlert: boolean }> {
  const result = { reminders: 0, coverageAlert: false };
  if (!isPushConfigured() || (await pushDeviceCount()) === 0) return result;
  const today = todayISO(now);
  const setting = await db.setting.findUnique({ where: { id: 1 } });
  const reminderHour = setting?.reminderHour ?? 8;

  const bills = await db.bill.findMany({
    where: { paidDate: null, notify: true, dueDate: { lte: addDays(today, MAX_DAYS_BEFORE) } },
    orderBy: [{ dueDate: "asc" }, { id: "asc" }],
  });
  for (const bill of bills) {
    if (!isReminderDue(bill, now, reminderHour)) continue;
    const kind = reminderKind(bill, today);
    if (!kind) continue;
    const message = reminderMessage(bill, kind, today);
    const sent = await sendPush({ ...message, tag: `conta-${bill.id}`, url: `/contas/${bill.id}?de=lembrete`, billId: bill.id });
    if (sent.sent > 0) {
      await db.bill.update({ where: { id: bill.id }, data: { lastRemindedAt: now } });
      result.reminders += 1;
    }
  }

  const hour = currentHourInBrazil(now);
  const lastAlert = setting?.lastCoverageAlertOn;
  if (hour >= reminderHour && hour < QUIET_FROM_HOUR && (!lastAlert || lastAlert <= addDays(today, -COVERAGE_ALERT_EVERY_DAYS))) {
    const coverage = await loadWeekCoverage(today);
    if (coverage && coverage.shortfallCents > 0) {
      const sent = await sendPush({
        title: "O saldo não cobre as contas da semana",
        body: `As contas dos próximos 7 dias somam ${formatBRL(coverage.billsCents)}, e o saldo previsto é ${formatBRL(coverage.projectedCents)}. Faltam ${formatBRL(coverage.shortfallCents)}.`,
        tag: "cobertura",
        url: "/contas",
      });
      if (sent.sent > 0) {
        await db.setting.upsert({ where: { id: 1 }, update: { lastCoverageAlertOn: today }, create: { id: 1, lastCoverageAlertOn: today } });
        result.coverageAlert = true;
      }
    }
  }
  return result;
}
