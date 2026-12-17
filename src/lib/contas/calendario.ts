// Calendário dos próximos 30 dias: semanas de domingo a sábado, com o total de cada semana.

import type { BillStatus } from "@/lib/cores";
import { addDays, dayOfMonth, type ISODate } from "@/lib/datas";
import { billStatus } from "./status";

export type CalendarBillInput = { id: number; dueDate: ISODate; paidDate: ISODate | null; amountCents: number };

export type CalendarDay = {
  date: ISODate;
  day: number;
  /** Fora dos 30 dias: aparece apagado, só para completar a semana. */
  inRange: boolean;
  isToday: boolean;
  /** Pior status do dia (atrasada não aparece aqui: o calendário começa hoje). */
  status: BillStatus | null;
  /** Total em aberto do dia. */
  openCents: number;
  count: number;
};

export type CalendarWeek = { days: CalendarDay[]; openCents: number };

const STATUS_WEIGHT: Record<BillStatus, number> = { "vence-hoje": 3, atrasada: 4, "a-vencer": 2, paga: 1 };

/** Dia da semana (0 = domingo) de uma data AAAA-MM-DD. */
function weekday(date: ISODate): number {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

export function billCalendar(today: ISODate, bills: CalendarBillInput[], days = 30): { weeks: CalendarWeek[]; openCents: number } {
  const last = addDays(today, days - 1);
  const start = addDays(today, -weekday(today));
  const end = addDays(last, 6 - weekday(last));

  const byDate = new Map<ISODate, CalendarBillInput[]>();
  for (const bill of bills) {
    if (bill.dueDate < today || bill.dueDate > last) continue;
    byDate.set(bill.dueDate, [...(byDate.get(bill.dueDate) ?? []), bill]);
  }

  const weeks: CalendarWeek[] = [];
  let openCents = 0;
  for (let date = start; date <= end; date = addDays(date, 7)) {
    const week: CalendarWeek = { days: [], openCents: 0 };
    for (let offset = 0; offset < 7; offset += 1) {
      const current = addDays(date, offset);
      const inRange = current >= today && current <= last;
      const dayBills = inRange ? (byDate.get(current) ?? []) : [];
      let status: BillStatus | null = null;
      let dayOpen = 0;
      for (const bill of dayBills) {
        const billState = billStatus(bill, today);
        if (!status || STATUS_WEIGHT[billState] > STATUS_WEIGHT[status]) status = billState;
        if (!bill.paidDate) dayOpen += bill.amountCents;
      }
      week.days.push({ date: current, day: dayOfMonth(current), inRange, isToday: current === today, status, openCents: dayOpen, count: dayBills.length });
      week.openCents += dayOpen;
    }
    openCents += week.openCents;
    weeks.push(week);
  }
  return { weeks, openCents };
}
