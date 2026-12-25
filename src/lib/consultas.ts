import "server-only";
import { db } from "@/lib/db";
import { allocateCash, effectiveAmount } from "@/lib/calculos/dinheiro-vivo";
import { directionOf, findRule } from "@/lib/categorizacao/classificar";
import { loadRules } from "@/lib/servicos/classificacao";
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

/** Últimas movimentações de uma conta. */
export function recentTransactions(accountId: number, take = 10) {
  return db.transaction.findMany({
    where: { accountId },
    include: { category: true, account: true },
    orderBy: [{ date: "desc" }, { id: "desc" }],
    take,
  });
}

/** Movimentações de uma categoria num período. */
export function transactionsInCategory(categoryId: number, from: ISODate, to: ISODate) {
  return db.transaction.findMany({
    where: { categoryId, isTransfer: false, date: { gte: from, lte: to } },
    include: { category: true, account: true },
    orderBy: [{ date: "desc" }, { id: "desc" }],
  });
}

/**
 * Quanto de cada saque já foi explicado por gastos em dinheiro lançados pelo "+".
 * Olha todo o histórico, porque um saque do fim do mês pode pagar gastos do mês seguinte.
 */
export async function cashCoverage(): Promise<Map<number, number>> {
  const [withdrawals, cashExpenses] = await Promise.all([
    db.transaction.findMany({
      where: { paymentMethod: "WITHDRAWAL", amountCents: { lt: 0 }, isTransfer: false, account: { type: { not: "CASH" } } },
      select: { id: true, date: true, amountCents: true },
    }),
    db.transaction.findMany({
      where: {
        amountCents: { lt: 0 },
        isTransfer: false,
        account: { type: "CASH" },
        paymentMethod: "CASH",
        OR: [{ categoryId: null }, { category: { kind: "EXPENSE" } }],
      },
      select: { id: true, date: true, amountCents: true },
    }),
  ]);
  const positive = (tx: { id: number; date: string; amountCents: number }) => ({ ...tx, amountCents: -tx.amountCents });
  return allocateCash(withdrawals.map(positive), cashExpenses.map(positive));
}

/**
 * Converte para o formato usado pelas regras de soma. Com `coverage`, o saque já
 * explicado por gastos em dinheiro deixa de contar em dobro.
 */
export function toSummary(tx: TransactionWithRelations, coverage?: Map<number, number>) {
  return {
    amountCents: coverage ? effectiveAmount(tx, coverage) : tx.amountCents,
    isTransfer: tx.isTransfer,
    categoryKind: tx.category?.kind ?? null,
  };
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

/** Movimentações sem categoria (que não são transferência), das mais novas para as mais velhas. */
export function uncategorizedTransactions(limit = 60) {
  return db.transaction.findMany({
    where: { categoryId: null, isTransfer: false },
    include: { account: true },
    orderBy: [{ date: "desc" }, { id: "desc" }],
    take: limit,
  });
}

export function countUncategorized(from?: ISODate, to?: ISODate) {
  return db.transaction.count({
    where: { categoryId: null, isTransfer: false, ...(from && to ? { date: { gte: from, lte: to } } : {}) },
  });
}

/** Uma movimentação com tudo que a tela de detalhe mostra. */
export function transactionById(id: number) {
  return db.transaction.findUnique({
    where: { id },
    include: { account: true, category: true, transferPeer: { include: { account: true } }, importBatch: true },
  });
}

/** Categorias mais usadas em cada direção nos últimos meses (para sugerir na correção). */
export async function frequentCategories(since: ISODate): Promise<{ OUT: number[]; IN: number[] }> {
  const rows = await db.transaction.groupBy({
    by: ["categoryId"],
    where: { date: { gte: since }, categoryId: { not: null }, isTransfer: false },
    _count: { _all: true },
    orderBy: { _count: { categoryId: "desc" } },
  });
  const categories = await db.category.findMany({ select: { id: true, kind: true } });
  const kindById = new Map(categories.map((c) => [c.id, c.kind]));
  const ids = rows.map((row) => row.categoryId!).filter(Boolean);
  return {
    OUT: ids.filter((id) => kindById.get(id) === "EXPENSE"),
    IN: ids.filter((id) => kindById.get(id) === "INCOME"),
  };
}

export function allCategories() {
  return db.category.findMany({ orderBy: { sortOrder: "asc" } });
}

/** Já existe alguma movimentação? (para mostrar o "comece por aqui" na tela inicial) */
export async function hasAnyTransaction(): Promise<boolean> {
  return (await db.transaction.findFirst({ select: { id: true } })) !== null;
}

export function categoryBySlug(slug: string) {
  return db.category.findUnique({ where: { slug } });
}

/** Regras que o app aprendeu com as suas correções, das mais recentes para as mais antigas. */
export function learnedRules() {
  return db.categoryRule.findMany({ include: { category: true }, orderBy: [{ updatedAt: "desc" }, { id: "desc" }] });
}

/** A regra aprendida que vale para esta descrição, se houver (para explicar a categoria na tela). */
export async function learnedRuleFor(description: string, amountCents: number) {
  return findRule(description, directionOf(amountCents), await loadRules(db));
}
