import "server-only";
// Bancos, cartões e carteira: saldo de cada um e a conferência com o saldo do banco.
import type { Account, AccountType } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { reconcile, type Reconciliation } from "@/lib/calculos/conciliacao";
import type { ISODate } from "@/lib/datas";

export const ACCOUNT_TYPE_LABEL: Record<AccountType, string> = {
  CHECKING: "Conta corrente",
  SAVINGS: "Poupança",
  CREDIT_CARD: "Cartão de crédito",
  CASH: "Dinheiro",
  INVESTMENT: "Investimentos",
};

export type AccountOverview = {
  account: Account;
  /** null para dinheiro vivo: não há banco para conferir. */
  reconciliation: Reconciliation | null;
  balanceCents: number;
  transactionCount: number;
};

function overview(account: Account, transactions: { date: ISODate; amountCents: number }[]): AccountOverview {
  const result = reconcile({ ...account, transactions });
  return {
    account,
    reconciliation: account.type === "CASH" ? null : result,
    balanceCents: result.currentCents,
    transactionCount: transactions.length,
  };
}

export async function accountsOverview(): Promise<AccountOverview[]> {
  const accounts = await db.account.findMany({ where: { archived: false }, orderBy: [{ type: "asc" }, { id: "asc" }] });
  const transactions = await db.transaction.findMany({
    where: { accountId: { in: accounts.map((a) => a.id) } },
    select: { accountId: true, date: true, amountCents: true },
  });
  return accounts.map((account) => overview(account, transactions.filter((tx) => tx.accountId === account.id)));
}

export async function accountDetail(id: number) {
  const account = await db.account.findUnique({ where: { id } });
  if (!account) return null;
  const [transactions, batches] = await Promise.all([
    db.transaction.findMany({ where: { accountId: id }, select: { date: true, amountCents: true } }),
    db.importBatch.findMany({ where: { accountId: id }, orderBy: { createdAt: "desc" }, take: 20 }),
  ]);
  return { ...overview(account, transactions), batches };
}

export async function activeAccounts() {
  return db.account.findMany({ where: { archived: false }, orderBy: [{ type: "asc" }, { id: "asc" }] });
}

export type AccountInput = {
  name: string;
  bank: string;
  type: AccountType;
  initialBalanceCents: number;
  initialBalanceDate: ISODate;
};

export function createAccount(input: AccountInput) {
  return db.account.create({ data: input });
}

export function updateAccount(id: number, input: AccountInput) {
  return db.account.update({ where: { id }, data: input });
}

/** Saldo que o app do banco mostra hoje (no cartão, o valor devido entra negativo). */
export function setReportedBalance(id: number, cents: number, date: ISODate) {
  return db.account.update({ where: { id }, data: { reportedBalanceCents: cents, reportedBalanceDate: date } });
}

/** Arquivar esconde a conta das listas; as movimentações continuam valendo nos totais. */
export function archiveAccount(id: number) {
  return db.account.update({ where: { id }, data: { archived: true, importKey: null } });
}
