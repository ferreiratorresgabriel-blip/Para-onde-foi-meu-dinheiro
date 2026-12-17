// Quando lembrar de cada conta a pagar. Funções puras, testadas sem banco nem relógio.
//
// Regra: um lembrete `remindDaysBefore` dias antes (1 por padrão), outro no dia do
// vencimento e, se não foi paga, um por dia depois que venceu, até ser paga ou adiada.
// Sempre a partir da hora escolhida (8h por padrão) e nunca de madrugada.
// "Lembrar mais tarde" segura os lembretes por 3 horas.

import { currentHourInBrazil, daysBetween, dayOfMonth, daysInMonth, makeDate, todayISO, type ISODate } from "@/lib/datas";
import { formatBRL } from "@/lib/dinheiro";

/** Depois desta hora não sai lembrete (volta no dia seguinte). */
export const QUIET_FROM_HOUR = 22;
/** "Lembrar mais tarde" = daqui a 3 horas. */
export const SNOOZE_HOURS = 3;

export type ReminderBill = {
  name: string;
  amountCents: number;
  dueDate: ISODate;
  paidDate: ISODate | null;
  notify: boolean;
  remindDaysBefore: number;
  snoozedUntil: Date | null;
  lastRemindedAt: Date | null;
};

export type ReminderKind = "antes" | "hoje" | "atrasada";

/** Que tipo de lembrete a conta pede hoje (ou nenhum). */
export function reminderKind(bill: Pick<ReminderBill, "dueDate" | "paidDate" | "notify" | "remindDaysBefore">, today: ISODate): ReminderKind | null {
  if (bill.paidDate || !bill.notify) return null;
  const days = daysBetween(today, bill.dueDate);
  if (days === 0) return "hoje";
  if (days < 0) return "atrasada";
  if (bill.remindDaysBefore > 0 && days === bill.remindDaysBefore) return "antes";
  return null;
}

/** Já é hora de mandar o lembrete desta conta? */
export function isReminderDue(bill: ReminderBill, now: Date, reminderHour: number): boolean {
  const today = todayISO(now);
  const hour = currentHourInBrazil(now);
  if (!reminderKind(bill, today)) return false;
  if (hour < reminderHour || hour >= QUIET_FROM_HOUR) return false;
  if (bill.snoozedUntil && bill.snoozedUntil > now) return false;
  // Acabou o "mais tarde" e ainda não lembrou depois dele.
  if (bill.snoozedUntil && (!bill.lastRemindedAt || bill.lastRemindedAt < bill.snoozedUntil)) return true;
  // No máximo um lembrete por dia.
  return !bill.lastRemindedAt || todayISO(bill.lastRemindedAt) !== today;
}

/** Até quando o "Lembrar mais tarde" segura os lembretes. */
export function snoozeUntil(now: Date): Date {
  return new Date(now.getTime() + SNOOZE_HOURS * 3_600_000);
}

/** Quando volta o lembrete depois do "Lembrar mais tarde", em palavras ("daqui a 3 horas", "amanhã às 8h"). */
export function snoozeNotice(now: Date, reminderHour: number): string {
  const until = snoozeUntil(now);
  const hour = currentHourInBrazil(until);
  if (todayISO(until) === todayISO(now) && hour < reminderHour) return `hoje às ${reminderHour}h`;
  if (todayISO(until) !== todayISO(now) || hour >= QUIET_FROM_HOUR) return `amanhã às ${reminderHour}h`;
  return `daqui a ${SNOOZE_HOURS} horas`;
}

/** Título e texto da notificação, em linguagem do dia a dia. */
export function reminderMessage(bill: Pick<ReminderBill, "name" | "amountCents" | "dueDate">, kind: ReminderKind, today: ISODate) {
  const amount = formatBRL(bill.amountCents);
  if (kind === "hoje") return { title: `${bill.name} vence hoje`, body: `${amount}. Toque para ver ou marcar como paga.` };
  if (kind === "antes") {
    const days = daysBetween(today, bill.dueDate);
    const when = days === 1 ? "amanhã" : `em ${days} dias`;
    return { title: `${bill.name} vence ${when}`, body: `${amount}. Já deixe o dinheiro separado.` };
  }
  const late = daysBetween(bill.dueDate, today);
  const since = late === 1 ? "Venceu ontem" : `Venceu há ${late} dias`;
  return { title: `${bill.name} está atrasada`, body: `${since}: ${amount}. Pague o quanto antes para evitar juros.` };
}

/**
 * Vencimento do mês seguinte de uma conta que se repete. Usa o dia de costume
 * (`dueDay`), para que uma conta do dia 31 volte a ser dia 31 depois de fevereiro.
 */
export function nextDueDate(dueDate: ISODate, dueDay?: number | null): ISODate {
  const [year, month] = dueDate.split("-").map(Number);
  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  const day = dueDay ?? dayOfMonth(dueDate);
  return makeDate(nextYear, nextMonth, Math.min(day, daysInMonth(nextYear, nextMonth)));
}
