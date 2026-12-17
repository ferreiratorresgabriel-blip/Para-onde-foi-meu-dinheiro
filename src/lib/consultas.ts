import "server-only";
import { db } from "@/lib/db";
import type { ISODate } from "@/lib/datas";

/** Transações entre duas datas (inclusive), com categoria e conta. */
export function transactionsBetween(from: ISODate, to: ISODate) {
  return db.transaction.findMany({
    where: { date: { gte: from, lte: to } },
    include: { category: true, account: true },
    orderBy: [{ date: "desc" }, { id: "desc" }],
  });
}

export type TransactionWithRelations = Awaited<ReturnType<typeof transactionsBetween>>[number];

/** Converte para o formato usado pelas regras de soma. */
export function toSummary(tx: TransactionWithRelations) {
  return { amountCents: tx.amountCents, isTransfer: tx.isTransfer, categoryKind: tx.category?.kind ?? null };
}

/** Contas a pagar em aberto até uma data (inclui as atrasadas) e as pagas no período. */
export function billsUntil(until: ISODate, paidSince: ISODate) {
  return db.bill.findMany({
    where: {
      OR: [{ paidDate: null, dueDate: { lte: until } }, { paidDate: { gte: paidSince } }],
    },
    orderBy: [{ dueDate: "asc" }, { id: "asc" }],
  });
}
