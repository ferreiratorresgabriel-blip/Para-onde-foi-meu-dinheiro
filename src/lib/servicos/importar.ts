import "server-only";
// Importação de extratos: lê o arquivo, separa o que é novo do que já existe, classifica
// e grava tudo de uma vez. A prévia e a importação usam a mesma análise.
import type { Prisma } from "@/generated/prisma/client";
import type { AccountType, PaymentMethod } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import {
  categorize,
  detectPaymentMethod,
  findRefundOrigin,
  parseInstallment,
} from "@/lib/categorizacao/classificar";
import { normalizeText } from "@/lib/categorizacao/normalizar";
import { deriveInitialBalance, reconcile, type Reconciliation } from "@/lib/calculos/conciliacao";
import { addDays, type ISODate } from "@/lib/datas";
import { bankName } from "@/lib/importacao/bancos";
import { findDuplicates, withDedupeKeys, type DuplicateStatus } from "@/lib/importacao/duplicatas";
import { parseStatement } from "@/lib/importacao/extrato";
import type { ParsedStatement, StatementRow } from "@/lib/importacao/tipos";
import { categoryMaps, linkTransfers, loadRules, reclassify } from "./classificacao";

export type ImportTarget =
  | { kind: "existing"; accountId: number }
  | { kind: "new"; name: string; bank: string; type: AccountType };

export type ImportOptions = {
  target: ImportTarget | null;
  /** null = decide sozinho (fatura de cartão com compras positivas é invertida). */
  invert: boolean | null;
  includeSimilar: boolean;
};

export type AnalyzedRow = StatementRow & {
  dedupeKey: string;
  status: DuplicateStatus;
  paymentMethod: PaymentMethod;
  categorySlug: string | null;
  isTransfer: boolean;
  needsRefundOrigin: boolean;
  installmentNumber: number | null;
  installmentTotal: number | null;
};

export type ImportAnalysis = {
  statement: Omit<ParsedStatement, "rows">;
  rows: AnalyzedRow[];
  accountType: AccountType | null;
  inverted: boolean;
  /** Conta reconhecida pela impressão digital do OFX. */
  suggestedAccountId: number | null;
  /** Nome do banco pelo código do OFX, para a conta nova. */
  suggestedBank: string | null;
  firstDate: ISODate;
  lastDate: ISODate;
};

/** Faturas de cartão às vezes vêm com as compras positivas: a maioria positiva indica isso. */
function shouldInvert(rows: StatementRow[], accountType: AccountType | null, invert: boolean | null): boolean {
  if (invert !== null) return invert;
  if (accountType !== "CREDIT_CARD") return false;
  const positives = rows.filter((row) => row.amountCents > 0).length;
  return positives / rows.length > 0.6;
}

export async function analyzeImport(bytes: Uint8Array, options: ImportOptions, today: ISODate): Promise<ImportAnalysis> {
  const { rows: parsedRows, ...statement } = parseStatement(bytes, today);

  const account =
    options.target?.kind === "existing"
      ? await db.account.findFirst({ where: { id: options.target.accountId, archived: false } })
      : null;
  if (options.target?.kind === "existing" && !account) throw new Error("Conta não encontrada.");
  const accountType: AccountType | null =
    account?.type ?? (options.target?.kind === "new" ? options.target.type : statement.isCard ? "CREDIT_CARD" : null);

  const inverted = shouldInvert(parsedRows, accountType, options.invert);
  const rows = withDedupeKeys(inverted ? parsedRows.map((row) => ({ ...row, amountCents: -row.amountCents })) : parsedRows);
  const dates = rows.map((row) => row.date).sort();
  const firstDate = dates[0];
  const lastDate = dates[dates.length - 1];

  const existing = account
    ? await db.transaction.findMany({
        where: { accountId: account.id, date: { gte: addDays(firstDate, -1), lte: addDays(lastDate, 1) } },
        select: { dedupeKey: true, externalId: true, date: true, amountCents: true },
      })
    : [];
  const statuses = findDuplicates(rows, existing);

  const rules = await loadRules(db);
  const type = accountType ?? "CHECKING";
  const analyzed: AnalyzedRow[] = rows.map((row, index) => {
    const paymentMethod = detectPaymentMethod({ ...row, accountType: type });
    const result = categorize({ ...row, accountType: type, paymentMethod }, rules);
    const installment = parseInstallment(row.description, type);
    return {
      ...row,
      status: statuses[index],
      paymentMethod,
      categorySlug: result.categorySlug,
      isTransfer: result.isTransfer,
      needsRefundOrigin: result.needsRefundOrigin,
      installmentNumber: installment?.number ?? null,
      installmentTotal: installment?.total ?? null,
    };
  });

  const suggested = statement.accountKey
    ? await db.account.findFirst({ where: { importKey: statement.accountKey, archived: false }, select: { id: true } })
    : null;

  return {
    statement,
    rows: analyzed,
    accountType,
    inverted,
    suggestedAccountId: suggested?.id ?? null,
    suggestedBank: bankName(statement.bankCode),
    firstDate,
    lastDate,
  };
}

export function rowsToImport(analysis: ImportAnalysis, includeSimilar: boolean): AnalyzedRow[] {
  return analysis.rows.filter((row) => row.status === "new" || (includeSimilar && row.status === "similar"));
}

type Totals = { inflowCents: number; outflowCents: number };

function totalsOf(rows: AnalyzedRow[]): Totals {
  let inflowCents = 0;
  let outflowCents = 0;
  for (const row of rows) {
    if (row.amountCents > 0) inflowCents += row.amountCents;
    else outflowCents -= row.amountCents;
  }
  return { inflowCents, outflowCents };
}

/** O que a tela de prévia mostra antes de importar (só dados simples, sem o arquivo). */
export type ImportPreview = {
  formatLabel: string;
  firstDate: ISODate;
  lastDate: ISODate;
  total: number;
  newCount: number;
  duplicateCount: number;
  similarCount: number;
  /** Linhas de saldo, totais e linhas sem data ou valor. */
  ignoredLines: number;
  newTotals: Totals;
  similarTotals: Totals;
  uncategorized: number;
  transfers: number;
  inverted: boolean;
  accountType: AccountType | null;
  isCard: boolean | null;
  /** Conta usada para procurar repetidas (a escolhida ou a reconhecida pelo arquivo). */
  accountId: number | null;
  suggestedBank: string | null;
  sample: {
    key: string;
    date: ISODate;
    description: string;
    amountCents: number;
    categoryName: string | null;
    isTransfer: boolean;
    /** Ganho de verdade (azul). Estorno e transferência que entram não são ganho. */
    isIncome: boolean;
  }[];
};

/**
 * Prévia da importação. Sem conta escolhida, usa a conta que o arquivo identifica (quando
 * já foi importado antes) para já mostrar o que é repetido.
 */
export async function previewImport(bytes: Uint8Array, options: ImportOptions, today: ISODate): Promise<ImportPreview> {
  let analysis = await analyzeImport(bytes, options, today);
  let accountId = options.target?.kind === "existing" ? options.target.accountId : null;
  if (!options.target && analysis.suggestedAccountId) {
    accountId = analysis.suggestedAccountId;
    analysis = await analyzeImport(bytes, { ...options, target: { kind: "existing", accountId } }, today);
  }

  const categories = await db.category.findMany({ select: { slug: true, name: true, kind: true } });
  const bySlug = new Map(categories.map((c) => [c.slug, c]));
  const fresh = analysis.rows.filter((row) => row.status === "new");
  const similar = analysis.rows.filter((row) => row.status === "similar");
  const sample = [...fresh]
    .sort((a, b) => (a.date === b.date ? 0 : a.date < b.date ? 1 : -1))
    .slice(0, 6)
    .map((row) => ({
      key: row.dedupeKey,
      date: row.date,
      description: row.description,
      amountCents: row.amountCents,
      categoryName: row.categorySlug ? (bySlug.get(row.categorySlug)?.name ?? null) : null,
      isTransfer: row.isTransfer,
      isIncome:
        !row.isTransfer &&
        row.amountCents > 0 &&
        (row.categorySlug ? bySlug.get(row.categorySlug)?.kind === "INCOME" : true),
    }));

  return {
    formatLabel: analysis.statement.formatLabel,
    firstDate: analysis.firstDate,
    lastDate: analysis.lastDate,
    total: analysis.rows.length,
    newCount: fresh.length,
    duplicateCount: analysis.rows.filter((row) => row.status === "duplicate").length,
    similarCount: similar.length,
    ignoredLines: analysis.statement.skippedRows,
    newTotals: totalsOf(fresh),
    similarTotals: totalsOf(similar),
    uncategorized: fresh.filter((row) => !row.categorySlug && !row.isTransfer).length,
    transfers: fresh.filter((row) => row.isTransfer).length,
    inverted: analysis.inverted,
    accountType: analysis.accountType,
    isCard: analysis.statement.isCard,
    accountId,
    suggestedBank: analysis.suggestedBank,
    sample,
  };
}

export type ImportResult = {
  accountId: number;
  accountName: string;
  imported: number;
  duplicates: number;
  similarSkipped: number;
  uncategorized: number;
  transfers: number;
  /** Pagamentos de fatura numa conta, sem nenhum cartão cadastrado para receber os gastos. */
  cardPaymentsWithoutCard: number;
  reconciliation: Reconciliation | null;
};

export async function commitImport(
  bytes: Uint8Array,
  options: ImportOptions & { fileName: string },
  today: ISODate,
): Promise<ImportResult> {
  if (!options.target) throw new Error("Escolha a conta do extrato.");
  const analysis = await analyzeImport(bytes, options, today);
  const toImport = rowsToImport(analysis, options.includeSimilar);
  const target = options.target;

  return db.$transaction(async (tx) => {
    const account =
      target.kind === "existing"
        ? await tx.account.findUniqueOrThrow({ where: { id: target.accountId } })
        : await tx.account.create({
            data: {
              name: target.name,
              bank: target.bank,
              type: target.type,
              initialBalanceCents: 0,
              initialBalanceDate: analysis.firstDate,
            },
          });
    const wasEmpty = (await tx.transaction.count({ where: { accountId: account.id } })) === 0;
    const maps = await categoryMaps(tx);

    // Estorno sem loja conhecida: herda a categoria da compra de mesmo valor.
    const refunds = toImport.filter((row) => row.needsRefundOrigin);
    if (refunds.length > 0) {
      const purchases = await tx.transaction.findMany({
        where: { accountId: account.id, amountCents: { lt: 0 }, date: { gte: addDays(analysis.firstDate, -120) } },
        select: { date: true, amountCents: true, category: { select: { slug: true } } },
      });
      const candidates = [
        ...purchases.map((p) => ({ accountId: account.id, date: p.date, amountCents: p.amountCents, categorySlug: p.category?.slug ?? null })),
        ...toImport.map((row) => ({ accountId: account.id, date: row.date, amountCents: row.amountCents, categorySlug: row.categorySlug })),
      ];
      for (const row of refunds) {
        row.categorySlug = findRefundOrigin({ accountId: account.id, ...row }, candidates) ?? row.categorySlug;
      }
    }

    let batchId: number | null = null;
    if (toImport.length > 0) {
      const batch = await tx.importBatch.create({
        data: {
          accountId: account.id,
          source: analysis.statement.format,
          fileName: options.fileName,
          firstDate: analysis.firstDate,
          lastDate: analysis.lastDate,
          importedCount: toImport.length,
          skippedCount: analysis.rows.length - toImport.length,
        },
      });
      batchId = batch.id;
      await tx.transaction.createMany({
        data: toImport.map((row) => ({
          date: row.date,
          amountCents: row.amountCents,
          description: row.description,
          accountId: account.id,
          paymentMethod: row.paymentMethod,
          categoryId: row.categorySlug ? (maps.idBySlug.get(row.categorySlug) ?? null) : null,
          isTransfer: row.isTransfer,
          installmentNumber: row.installmentNumber,
          installmentTotal: row.installmentTotal,
          source: analysis.statement.format,
          externalId: row.externalId,
          dedupeKey: row.dedupeKey,
          importBatchId: batch.id,
        })),
      });
    }

    // Saldos: na primeira importação o saldo inicial sai do extrato; depois, só atualiza o saldo do banco.
    // Faturas de cartão trazem saldos em formatos diferentes em cada banco: ali você informa à mão.
    const balance = account.type === "CREDIT_CARD" ? null : analysis.statement.balance;
    const updates: Prisma.AccountUpdateInput = {};
    if (wasEmpty && balance) Object.assign(updates, deriveInitialBalance(balance, toImport));
    if (balance && (!account.reportedBalanceDate || balance.date >= account.reportedBalanceDate)) {
      updates.reportedBalanceCents = balance.cents;
      updates.reportedBalanceDate = balance.date;
    }
    const key = analysis.statement.accountKey;
    if (key && !account.importKey && !(await tx.account.findFirst({ where: { importKey: key } }))) {
      updates.importKey = key;
    }
    const updated = Object.keys(updates).length
      ? await tx.account.update({ where: { id: account.id }, data: updates })
      : account;

    if (batchId) await linkTransfers(tx, analysis.firstDate, analysis.lastDate);
    const inBatch = (where: Prisma.TransactionWhereInput) =>
      batchId ? tx.transaction.count({ where: { importBatchId: batchId, ...where } }) : Promise.resolve(0);

    const hasCard = (await tx.account.count({ where: { type: "CREDIT_CARD", archived: false } })) > 0;
    const cardPaymentsWithoutCard =
      !hasCard && account.type !== "CREDIT_CARD"
        ? toImport.filter(
            (row) => row.isTransfer && row.amountCents < 0 && /\b(fatura|cartao)\b/.test(normalizeText(row.description)),
          ).length
        : 0;

    const all = await tx.transaction.findMany({ where: { accountId: account.id }, select: { date: true, amountCents: true } });
    const reconciliation = account.type === "CASH" ? null : reconcile({ ...updated, transactions: all });

    return {
      accountId: account.id,
      accountName: account.name,
      imported: toImport.length,
      duplicates: analysis.rows.filter((row) => row.status === "duplicate").length,
      similarSkipped: options.includeSimilar ? 0 : analysis.rows.filter((row) => row.status === "similar").length,
      uncategorized: await inBatch({ categoryId: null, isTransfer: false }),
      transfers: await inBatch({ isTransfer: true }),
      cardPaymentsWithoutCard,
      reconciliation,
    };
  });
}

/** Desfaz uma importação: apaga as movimentações dela e recalcula as pontas soltas. */
export async function undoImport(batchId: number): Promise<{ removed: number; accountId: number } | null> {
  return db.$transaction(async (tx) => {
    const batch = await tx.importBatch.findUnique({ where: { id: batchId } });
    if (!batch) return null;
    const peers = await tx.transaction.findMany({
      where: { importBatchId: batchId, transferPeerId: { not: null } },
      select: { transferPeerId: true },
    });
    const removed = await tx.transaction.count({ where: { importBatchId: batchId } });
    await tx.importBatch.delete({ where: { id: batchId } });
    await reclassify(tx, peers.map((p) => p.transferPeerId!).filter(Boolean));
    return { removed, accountId: batch.accountId };
  });
}
