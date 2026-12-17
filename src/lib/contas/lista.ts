// Lista da aba Contas: atrasadas primeiro, depois um grupo por dia de vencimento e,
// no fim, as pagas na última semana (para conferir ou desfazer).

import type { BillKind } from "@/generated/prisma/enums";
import type { BillStatus } from "@/lib/cores";
import { addDays, formatShortDate, weekdayName, type ISODate } from "@/lib/datas";
import { capitalize } from "@/lib/texto";
import { billStatus, dueText } from "./status";

export type ListBillInput = {
  id: number;
  name: string;
  amountCents: number;
  dueDate: ISODate;
  paidDate: ISODate | null;
  recurring: boolean;
  kind: BillKind;
  notify: boolean;
};

export type ListBill = {
  id: number;
  name: string;
  amountCents: number;
  status: BillStatus;
  /** "Vence amanhã", "Venceu há 2 dias", "Paga em dia"... */
  dueText: string;
  /** "Todo mês", "Fatura do cartão", "Sem lembrete"... */
  details: string | null;
};

export type BillGroup = {
  key: string;
  title: string;
  /** Âncora para o calendário levar até o grupo. */
  anchor: string;
  /** Total em aberto do grupo (0 nas pagas). */
  openCents: number;
  items: ListBill[];
};

function detailsOf(bill: ListBillInput): string | null {
  const parts = [
    bill.kind === "CARD_BILL" ? "Fatura do cartão" : null,
    bill.recurring ? "todo mês" : null,
    !bill.notify && !bill.paidDate ? "sem lembrete" : null,
  ].filter((part): part is string => part !== null);
  return parts.length > 0 ? capitalize(parts.join(", ")) : null;
}

function toItem(bill: ListBillInput, today: ISODate): ListBill {
  return {
    id: bill.id,
    name: bill.name,
    amountCents: bill.amountCents,
    status: billStatus(bill, today),
    dueText: capitalize(dueText(bill, today)),
    details: detailsOf(bill),
  };
}

/** Título do grupo de um dia: "Hoje", "Amanhã" ou "Sexta, 18 de dez.". */
export function dayTitle(date: ISODate, today: ISODate): string {
  if (date === today) return "Hoje";
  if (date === addDays(today, 1)) return "Amanhã";
  return `${capitalize(weekdayName(date))}, ${formatShortDate(date)}`;
}

export function groupBillsForList(bills: ListBillInput[], today: ISODate): BillGroup[] {
  const sum = (items: ListBillInput[]) => items.reduce((total, bill) => total + bill.amountCents, 0);
  const byDue = (a: ListBillInput, b: ListBillInput) => a.dueDate.localeCompare(b.dueDate) || a.id - b.id;
  const open = bills.filter((bill) => !bill.paidDate).sort(byDue);
  const groups: BillGroup[] = [];

  const overdue = open.filter((bill) => bill.dueDate < today);
  if (overdue.length > 0) {
    groups.push({ key: "atrasadas", title: "Atrasadas", anchor: "atrasadas", openCents: sum(overdue), items: overdue.map((bill) => toItem(bill, today)) });
  }

  const byDate = new Map<ISODate, ListBillInput[]>();
  for (const bill of open) {
    if (bill.dueDate < today) continue;
    byDate.set(bill.dueDate, [...(byDate.get(bill.dueDate) ?? []), bill]);
  }
  for (const [date, items] of byDate) {
    groups.push({ key: date, title: dayTitle(date, today), anchor: `dia-${date}`, openCents: sum(items), items: items.map((bill) => toItem(bill, today)) });
  }

  const paid = bills
    .filter((bill) => bill.paidDate)
    .sort((a, b) => (b.paidDate ?? "").localeCompare(a.paidDate ?? "") || b.id - a.id);
  if (paid.length > 0) {
    groups.push({ key: "pagas", title: "Pagas nos últimos 7 dias", anchor: "pagas", openCents: 0, items: paid.map((bill) => toItem(bill, today)) });
  }
  return groups;
}

/** Totais do topo da tela: próximos 7 dias e até o fim do mês, sempre com as atrasadas. */
export function billTotals(bills: Pick<ListBillInput, "amountCents" | "dueDate" | "paidDate">[], today: ISODate, monthEnd: ISODate) {
  const open = bills.filter((bill) => !bill.paidDate);
  const weekEnd = addDays(today, 6);
  const total = (until: ISODate) => open.filter((bill) => bill.dueDate <= until).reduce((sum, bill) => sum + bill.amountCents, 0);
  const week = open.filter((bill) => bill.dueDate <= weekEnd);
  return {
    weekCents: total(weekEnd),
    weekCount: week.length,
    monthCents: total(monthEnd),
    monthCount: open.filter((bill) => bill.dueDate <= monthEnd).length,
    overdueCents: open.filter((bill) => bill.dueDate < today).reduce((sum, bill) => sum + bill.amountCents, 0),
  };
}
