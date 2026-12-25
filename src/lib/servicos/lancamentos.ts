import "server-only";
// Lançamentos à mão pelo "+": ficam todos na conta "Dinheiro" (criada no primeiro uso), cada um
// com a sua forma de pagamento. Só os pagos em dinheiro vivo "explicam" um saque.
import { db } from "@/lib/db";
import { ruleKey } from "@/lib/categorizacao/normalizar";
import type { ISODate } from "@/lib/datas";
import type { EntryKind, EntryMemory, EntryMethod } from "@/lib/lancamento-escrito";

export type ManualEntry = {
  kind: EntryKind;
  amountCents: number;
  categorySlug: string;
  method: EntryMethod;
  description?: string;
  date: ISODate;
};

/** A conta dos lançamentos à mão. Se ainda não existe, cria. */
async function cashAccountId(date: ISODate): Promise<number> {
  const existing = await db.account.findFirst({ where: { type: "CASH", archived: false }, orderBy: { id: "asc" } });
  if (existing) return existing.id;
  const created = await db.account.create({
    data: { name: "Dinheiro", bank: "Dinheiro", type: "CASH", initialBalanceCents: 0, initialBalanceDate: date },
  });
  return created.id;
}

export async function createManualEntry(entry: ManualEntry) {
  const category = await db.category.findUnique({ where: { slug: entry.categorySlug } });
  const expectedKind = entry.kind === "gasto" ? "EXPENSE" : "INCOME";
  if (!category || category.kind !== expectedKind) throw new Error("Categoria inválida.");

  const accountId = await cashAccountId(entry.date);
  return db.transaction.create({
    data: {
      date: entry.date,
      amountCents: entry.kind === "gasto" ? -entry.amountCents : entry.amountCents,
      description: entry.description ?? category.name,
      accountId,
      paymentMethod: entry.method,
      categoryId: category.id,
      categoryLocked: true,
      source: "MANUAL",
    },
    include: { category: true },
  });
}

/** Só apaga o que foi lançado à mão (movimentação importada sai desfazendo a importação). */
export async function deleteManualEntry(id: number): Promise<boolean> {
  const { count } = await db.transaction.deleteMany({ where: { id, source: "MANUAL" } });
  return count > 0;
}

/**
 * A última categoria escolhida para cada descrição lançada à mão, para sugerir a mesma da
 * próxima vez. Estorno (entrada em categoria de gasto) fica de fora: não é um ganho.
 */
export async function loadEntryMemory(): Promise<EntryMemory[]> {
  const rows = await db.transaction.findMany({
    where: { source: "MANUAL", isTransfer: false, category: { isNot: null } },
    select: { description: true, amountCents: true, category: { select: { slug: true, kind: true } } },
    orderBy: { id: "desc" },
    take: 500,
  });
  const memory = new Map<string, EntryMemory>();
  for (const { description, amountCents, category } of rows) {
    const kind = amountCents < 0 ? "gasto" : "ganho";
    const key = ruleKey(description);
    if (!key || !category || (category.kind === "EXPENSE") !== (kind === "gasto")) continue;
    if (!memory.has(`${kind} ${key}`)) memory.set(`${kind} ${key}`, { key, kind, slug: category.slug });
  }
  return [...memory.values()];
}
