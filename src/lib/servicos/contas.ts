import "server-only";
// Contas a pagar: cadastro, baixa (à mão ou automática pelo extrato), a conta do mês
// seguinte, sugestões de contas fixas e a conferência "o saldo cobre a semana?".
import type { Bill, BillKind, Prisma } from "@/generated/prisma/client";
import { ruleKey } from "@/lib/categorizacao/normalizar";
import { matchPayments, findPayment, type PaymentCandidate } from "@/lib/contas/baixa";
import { weekCoverage, COVERAGE_DAYS, type WeekCoverage } from "@/lib/contas/cobertura";
import { nextDueDate, snoozeUntil } from "@/lib/contas/lembretes";
import { suggestRecurringBills, type BillSuggestion } from "@/lib/contas/sugestoes";
import { everydayExpense } from "@/lib/calculos/ritmo";
import { db } from "@/lib/db";
import { addDays, addMonths, dayOfMonth, daysInMonth, firstDayOfMonth, makeDate, monthKey, type ISODate } from "@/lib/datas";
import { accountsOverview } from "./bancos";
import { loadAnalysisTransactions } from "./analise";

type Db = Prisma.TransactionClient | typeof db;

export type BillInput = {
  name: string;
  amountCents: number;
  dueDate: ISODate;
  recurring: boolean;
  remindDaysBefore: number;
  notify: boolean;
  isCardBill: boolean;
};

/** Contas que não são fatura mantêm o tipo que já tinham (boleto, assinatura...). */
function kindFor(input: BillInput, current?: BillKind): BillKind {
  if (input.isCardBill) return "CARD_BILL";
  return current && current !== "CARD_BILL" ? current : "FIXED";
}

export async function createBill(input: BillInput, today: ISODate): Promise<Bill> {
  const bill = await db.bill.create({
    data: {
      name: input.name,
      amountCents: input.amountCents,
      dueDate: input.dueDate,
      kind: kindFor(input),
      recurring: input.recurring,
      remindDaysBefore: input.remindDaysBefore,
      notify: input.notify,
      dueDay: input.recurring ? dayOfMonth(input.dueDate) : null,
    },
  });
  // Se o pagamento já está no extrato, a conta nasce paga.
  await settleBillsAutomatically(today);
  return (await db.bill.findUnique({ where: { id: bill.id } })) ?? bill;
}

export async function updateBill(id: number, input: BillInput): Promise<Bill | null> {
  const current = await db.bill.findUnique({ where: { id } });
  if (!current) return null;
  const dateChanged = current.dueDate !== input.dueDate;
  return db.bill.update({
    where: { id },
    data: {
      name: input.name,
      amountCents: input.amountCents,
      dueDate: input.dueDate,
      kind: kindFor(input, current.kind),
      recurring: input.recurring,
      remindDaysBefore: input.remindDaysBefore,
      notify: input.notify,
      dueDay: input.recurring ? (dateChanged || !current.dueDay ? dayOfMonth(input.dueDate) : current.dueDay) : null,
      // Mudou o vencimento (adiou): os lembretes recomeçam do zero.
      ...(dateChanged ? { lastRemindedAt: null, snoozedUntil: null } : {}),
    },
  });
}

export async function deleteBill(id: number): Promise<boolean> {
  const { count } = await db.bill.deleteMany({ where: { id } });
  return count > 0;
}

/** Cria a conta do mês seguinte de uma conta que se repete (se ainda não existir). */
async function ensureNextBill(client: Db, bill: Bill): Promise<Bill | null> {
  if (!bill.recurring) return null;
  const dueDate = nextDueDate(bill.dueDate, bill.dueDay);
  const existing = await client.bill.findFirst({ where: { name: bill.name, dueDate } });
  if (existing) return null;
  return client.bill.create({
    data: {
      name: bill.name,
      amountCents: bill.amountCents,
      dueDate,
      kind: bill.kind,
      recurring: true,
      remindDaysBefore: bill.remindDaysBefore,
      notify: bill.notify,
      dueDay: bill.dueDay ?? dayOfMonth(bill.dueDate),
      matchKey: bill.matchKey,
      categoryId: bill.categoryId,
    },
  });
}

/** IDs das movimentações que já pagaram alguma conta. */
async function linkedTransactionIds(client: Db): Promise<Set<number>> {
  const rows = await client.bill.findMany({ where: { paidTransactionId: { not: null } }, select: { paidTransactionId: true } });
  return new Set(rows.map((row) => row.paidTransactionId!));
}

/** Saídas entre duas datas que ainda não pagaram conta nenhuma, no formato da baixa. */
async function paymentCandidates(client: Db, from: ISODate, to: ISODate): Promise<PaymentCandidate[]> {
  const [rows, linked] = await Promise.all([
    client.transaction.findMany({
      where: { date: { gte: from, lte: to }, amountCents: { lt: 0 } },
      include: { account: { select: { type: true } } },
    }),
    linkedTransactionIds(client),
  ]);
  return rows
    .filter((tx) => !linked.has(tx.id))
    .map((tx) => ({
      id: tx.id,
      date: tx.date,
      amountCents: tx.amountCents,
      description: tx.description,
      categoryId: tx.categoryId,
      isTransfer: tx.isTransfer,
      onCreditCard: tx.account.type === "CREDIT_CARD",
    }));
}

/**
 * "Marcar como paga": guarda a data e procura o pagamento no extrato (se já estiver lá).
 * Se a conta se repete, já cria a do mês seguinte.
 */
export async function markBillPaid(id: number, paidDate: ISODate): Promise<{ bill: Bill; next: Bill | null } | null> {
  return db.$transaction(async (tx) => {
    const bill = await tx.bill.findUnique({ where: { id } });
    if (!bill) return null;
    if (bill.paidDate) return { bill, next: null };
    const candidates = await paymentCandidates(tx, addDays(paidDate, -7), addDays(paidDate, 10));
    const payment = findPayment({ ...bill, paidDate }, candidates, true);
    const updated = await tx.bill.update({
      where: { id },
      data: {
        paidDate,
        paidTransactionId: payment?.id ?? null,
        matchKey: bill.matchKey ?? (payment ? ruleKey(payment.description) || null : null),
        snoozedUntil: null,
      },
    });
    const next = await ensureNextBill(tx, updated);
    return { bill: updated, next };
  });
}

/** Desfaz o "Marcar como paga" (a conta do mês seguinte, se criada, continua lá). */
export async function undoBillPaid(id: number): Promise<boolean> {
  const { count } = await db.bill.updateMany({ where: { id, paidDate: { not: null } }, data: { paidDate: null, paidTransactionId: null } });
  return count > 0;
}

/** "Lembrar mais tarde". */
export async function snoozeBill(id: number, now: Date): Promise<boolean> {
  const { count } = await db.bill.updateMany({ where: { id, paidDate: null }, data: { snoozedUntil: snoozeUntil(now) } });
  return count > 0;
}

/**
 * Baixa automática: liga as contas em aberto (e as pagas à mão, ainda sem pagamento
 * ligado) às saídas do extrato que parecem o pagamento delas. Devolve quantas contas
 * passaram a constar como pagas.
 */
export async function settleBillsAutomatically(today: ISODate): Promise<number> {
  return db.$transaction(async (tx) => {
    const bills = await tx.bill.findMany({
      where: {
        paidTransactionId: null,
        OR: [{ paidDate: null, dueDate: { gte: addDays(today, -45) } }, { paidDate: { gte: addDays(today, -60) } }],
      },
    });
    if (bills.length === 0) return 0;
    const earliest = bills.reduce((min, bill) => (bill.dueDate < min ? bill.dueDate : min), today);
    const candidates = await paymentCandidates(tx, addDays(earliest, -10), today);
    let settled = 0;
    for (const { bill, payment } of matchPayments(bills, candidates)) {
      const updated = await tx.bill.update({
        where: { id: bill.id },
        data: {
          paidDate: bill.paidDate ?? payment.date,
          paidTransactionId: payment.id,
          matchKey: bill.matchKey ?? (ruleKey(payment.description) || null),
          snoozedUntil: null,
        },
      });
      if (!bill.paidDate) {
        settled += 1;
        await ensureNextBill(tx, updated);
      }
    }
    return settled;
  });
}

/** Contas para a tela: em aberto (inclusive atrasadas) até `days` dias e as pagas na última semana. */
export function billsForList(today: ISODate, days = 30) {
  return db.bill.findMany({
    where: {
      dueDate: { lte: addDays(today, days - 1) },
      OR: [{ paidDate: null }, { paidDate: { gte: addDays(today, -7) } }],
    },
    orderBy: [{ dueDate: "asc" }, { id: "asc" }],
  });
}

/** Sugestões de contas fixas, a partir dos últimos 4 meses de extrato. */
export async function billSuggestions(today: ISODate): Promise<BillSuggestion[]> {
  const from = firstDayOfMonth(addMonths(today, -3));
  const [rows, linked, bills, dismissed] = await Promise.all([
    db.transaction.findMany({
      where: { date: { gte: from, lte: today }, amountCents: { lt: 0 }, isTransfer: false },
      select: { id: true, date: true, amountCents: true, description: true, categoryId: true, paymentMethod: true, isTransfer: true },
    }),
    linkedTransactionIds(db),
    db.bill.findMany({ where: { dueDate: { gte: addDays(today, -120) } }, select: { name: true, amountCents: true, dueDate: true, matchKey: true } }),
    db.dismissedBillSuggestion.findMany({ select: { key: true } }),
  ]);
  return suggestRecurringBills(
    rows.map((tx) => ({ ...tx, paysBill: linked.has(tx.id) })),
    bills,
    new Set(dismissed.map((row) => row.key)),
  );
}

/** Próxima data com o dia de costume: neste mês se ainda não passou, senão no mês que vem. */
function upcomingDate(today: ISODate, day: number): ISODate {
  const [year, month] = today.split("-").map(Number);
  const thisMonth = makeDate(year, month, Math.min(day, daysInMonth(year, month)));
  return thisMonth >= today ? thisMonth : nextDueDate(thisMonth, day);
}

/** "Cadastrar" uma sugestão: vira conta que se repete, já sabendo reconhecer o pagamento. */
export async function acceptSuggestion(key: string, today: ISODate): Promise<Bill | null> {
  const suggestion = (await billSuggestions(today)).find((item) => item.key === key);
  if (!suggestion) return null;
  // Se o pagamento deste mês já saiu, a primeira conta é a do mês que vem.
  // (A chave é calculada a partir da descrição, por isso o filtro é feito aqui.)
  const monthRows = await db.transaction.findMany({
    where: { date: { gte: firstDayOfMonth(today), lte: today }, amountCents: { lt: 0 }, isTransfer: false },
    select: { description: true },
  });
  const alreadyPaid = monthRows.some((row) => ruleKey(row.description) === key);
  let dueDate = upcomingDate(today, suggestion.typicalDay);
  if (alreadyPaid && monthKey(dueDate) === monthKey(today)) dueDate = nextDueDate(dueDate, suggestion.typicalDay);
  const setting = await db.setting.findUnique({ where: { id: 1 } });
  return db.bill.create({
    data: {
      name: suggestion.name,
      amountCents: suggestion.amountCents,
      dueDate,
      kind: suggestion.kind,
      recurring: true,
      remindDaysBefore: setting?.defaultRemindDaysBefore ?? 1,
      dueDay: suggestion.typicalDay,
      matchKey: suggestion.key,
      categoryId: suggestion.categoryId,
    },
  });
}

export async function dismissSuggestion(key: string) {
  await db.dismissedBillSuggestion.upsert({ where: { key }, update: {}, create: { key } });
}

/**
 * O saldo de hoje (contas correntes, poupança e dinheiro) menos o gasto previsto da
 * semana cobre as contas dos próximos 7 dias? null quando não dá para saber (sem conta
 * corrente cadastrada) ou quando não há contas na semana.
 */
export async function loadWeekCoverage(today: ISODate): Promise<WeekCoverage | null> {
  const [accounts, handwrittenCredit, bills, transactions] = await Promise.all([
    accountsOverview(),
    // Compra no crédito lançada à mão ainda não saiu do bolso: só sai quando a fatura é paga.
    db.transaction.aggregate({
      where: { source: "MANUAL", paymentMethod: "CREDIT", account: { type: "CASH", archived: false } },
      _sum: { amountCents: true },
    }),
    db.bill.findMany({ where: { paidDate: null, dueDate: { lte: addDays(today, COVERAGE_DAYS - 1) } } }),
    loadAnalysisTransactions(monthKey(today), today),
  ]);
  if (!accounts.some((item) => item.account.type === "CHECKING")) return null;
  const liquid = accounts
    .filter((item) => item.account.type === "CHECKING" || item.account.type === "SAVINGS" || item.account.type === "CASH")
    .reduce((sum, item) => sum + item.balanceCents, -(handwrittenCredit._sum.amountCents ?? 0));
  // Compras no cartão só saem da conta quando a fatura é paga (e a fatura já está nas contas).
  const cashSpending = everydayExpense(transactions.filter((tx) => tx.paymentMethod !== "CREDIT"));
  const dailyCashPaceCents = Math.round(cashSpending / dayOfMonth(today));
  return weekCoverage({ today, liquidBalanceCents: liquid, dailyCashPaceCents, bills });
}
