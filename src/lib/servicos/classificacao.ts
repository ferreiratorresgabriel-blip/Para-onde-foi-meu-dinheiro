import "server-only";
// Tudo que grava categorias no banco: regras aprendidas, reclassificação e pares de
// transferência. As decisões em si ficam nas funções puras de src/lib/categorizacao.
import type { Prisma } from "@/generated/prisma/client";
import { categorize, directionOf, type LearnedRule } from "@/lib/categorizacao/classificar";
import { matchesPattern, ruleKey } from "@/lib/categorizacao/normalizar";
import { findCounterpart, findTransferPairs, PAIR_WINDOW_DAYS, type PairCandidate } from "@/lib/calculos/transferencias";
import { addDays, type ISODate } from "@/lib/datas";

type Db = Prisma.TransactionClient;

export async function categoryMaps(db: Db) {
  const categories = await db.category.findMany({ orderBy: { sortOrder: "asc" } });
  return {
    categories,
    idBySlug: new Map(categories.map((c) => [c.slug, c.id])),
    slugById: new Map(categories.map((c) => [c.id, c.slug])),
  };
}

export async function loadRules(db: Db): Promise<LearnedRule[]> {
  const rules = await db.categoryRule.findMany({ include: { category: true } });
  return rules.map((rule) => ({
    pattern: rule.pattern,
    direction: rule.direction,
    categorySlug: rule.category?.slug ?? null,
    isTransfer: rule.isTransfer,
  }));
}

const PAIR_SELECT = {
  id: true,
  accountId: true,
  date: true,
  amountCents: true,
  description: true,
  paymentMethod: true,
  isTransfer: true,
  categoryLocked: true,
  transferPeerId: true,
} as const;

/** Marca as duas pontas como transferência e liga uma à outra. */
async function linkPair(db: Db, outId: number, inId: number) {
  await db.transaction.update({ where: { id: outId }, data: { isTransfer: true, categoryId: null, transferPeerId: inId } });
  await db.transaction.update({ where: { id: inId }, data: { isTransfer: true, categoryId: null, transferPeerId: outId } });
}

/** Procura e liga pares de transferência num período (todas as contas). Devolve quantos pares. */
export async function linkTransfers(db: Db, from: ISODate, to: ISODate): Promise<number> {
  const candidates: PairCandidate[] = await db.transaction.findMany({
    where: { date: { gte: addDays(from, -PAIR_WINDOW_DAYS), lte: addDays(to, PAIR_WINDOW_DAYS) }, transferPeerId: null },
    select: PAIR_SELECT,
  });
  const pairs = findTransferPairs(candidates);
  for (const pair of pairs) await linkPair(db, pair.outId, pair.inId);
  return pairs.length;
}

/** Desfaz a ligação nas duas pontas. Devolve o id da outra ponta. */
async function unlink(db: Db, id: number): Promise<number | null> {
  const tx = await db.transaction.findUnique({ where: { id }, select: { transferPeerId: true } });
  if (!tx?.transferPeerId) return null;
  await db.transaction.updateMany({ where: { id: { in: [id, tx.transferPeerId] } }, data: { transferPeerId: null } });
  return tx.transferPeerId;
}

/**
 * Recalcula categoria e transferência das movimentações automáticas (as que você não
 * travou). Pares ligados continuam transferência, a não ser que uma regra sua diga outra coisa.
 * Devolve quantas mudaram.
 */
export async function reclassify(db: Db, ids: number[]): Promise<number> {
  if (ids.length === 0) return 0;
  const [rules, maps, rows] = await Promise.all([
    loadRules(db),
    categoryMaps(db),
    db.transaction.findMany({ where: { id: { in: ids }, categoryLocked: false }, include: { account: true } }),
  ]);
  let changed = 0;
  for (const tx of rows) {
    const result = categorize(
      { description: tx.description, amountCents: tx.amountCents, accountType: tx.account.type, paymentMethod: tx.paymentMethod },
      rules,
    );
    if (tx.transferPeerId && result.reason !== "rule") continue;
    const categoryId = result.categorySlug ? (maps.idBySlug.get(result.categorySlug) ?? null) : null;
    if (categoryId === tx.categoryId && result.isTransfer === tx.isTransfer) continue;
    if (tx.transferPeerId && !result.isTransfer) {
      const peer = await unlink(db, tx.id);
      if (peer) await reclassify(db, [peer]);
    }
    await db.transaction.update({ where: { id: tx.id }, data: { categoryId, isTransfer: result.isTransfer } });
    changed++;
  }
  return changed;
}

/** Ids das movimentações automáticas cuja descrição contém o padrão da regra. */
async function idsMatchingPattern(db: Db, pattern: string, direction: "IN" | "OUT"): Promise<number[]> {
  const words = pattern.split(" ");
  const rows = await db.transaction.findMany({
    where: { categoryLocked: false, amountCents: direction === "OUT" ? { lt: 0 } : { gt: 0 } },
    select: { id: true, description: true },
  });
  return rows.filter((row) => matchesPattern(ruleKey(row.description).split(" "), words)).map((row) => row.id);
}

export type CorrectionResult = {
  /** Outras movimentações iguais que mudaram junto. */
  othersChanged: number;
  /** Uma regra foi criada ou atualizada (descrições genéricas demais não viram regra). */
  learned: boolean;
  /** Ao marcar como transferência, a outra ponta encontrada (em outra conta). */
  counterpartId: number | null;
};

/**
 * Você corrigiu uma movimentação com um toque: ela fica travada, o app aprende uma regra
 * para descrições parecidas e aplica nas outras que ainda são automáticas.
 */
export async function correctTransaction(
  db: Db,
  id: number,
  choice: { categoryId: number } | { transfer: true },
): Promise<CorrectionResult> {
  const tx = await db.transaction.findUniqueOrThrow({ where: { id } });
  const direction = directionOf(tx.amountCents);
  let counterpartId: number | null = null;

  if ("transfer" in choice) {
    await db.transaction.update({ where: { id }, data: { isTransfer: true, categoryId: null, categoryLocked: true } });
    if (!tx.transferPeerId) {
      const target = await db.transaction.findUniqueOrThrow({ where: { id }, select: PAIR_SELECT });
      const candidates = await db.transaction.findMany({
        where: { date: { gte: addDays(tx.date, -PAIR_WINDOW_DAYS), lte: addDays(tx.date, PAIR_WINDOW_DAYS) }, amountCents: -tx.amountCents },
        select: PAIR_SELECT,
      });
      const counterpart = findCounterpart(target, candidates);
      if (counterpart) {
        await linkPair(db, direction === "OUT" ? id : counterpart.id, direction === "OUT" ? counterpart.id : id);
        counterpartId = counterpart.id;
      }
    }
  } else {
    const peer = await unlink(db, id);
    await db.transaction.update({
      where: { id },
      data: { categoryId: choice.categoryId, isTransfer: false, categoryLocked: true },
    });
    if (peer) await reclassify(db, [peer]);
  }

  const pattern = ruleKey(tx.description);
  if (!pattern) return { othersChanged: 0, learned: false, counterpartId };

  const data = "transfer" in choice ? { categoryId: null, isTransfer: true } : { categoryId: choice.categoryId, isTransfer: false };
  await db.categoryRule.upsert({
    where: { pattern_direction: { pattern, direction } },
    update: data,
    create: { pattern, direction, ...data },
  });
  const othersChanged = await reclassify(db, (await idsMatchingPattern(db, pattern, direction)).filter((other) => other !== id));
  return { othersChanged, learned: true, counterpartId };
}

/** Apaga uma regra e devolve as movimentações dela para a classificação automática. */
export async function deleteRule(db: Db, ruleId: number): Promise<number> {
  const rule = await db.categoryRule.findUnique({ where: { id: ruleId } });
  if (!rule) return 0;
  await db.categoryRule.delete({ where: { id: ruleId } });
  return reclassify(db, await idsMatchingPattern(db, rule.pattern, rule.direction));
}
