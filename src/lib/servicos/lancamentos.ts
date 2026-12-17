import "server-only";
// Lançamentos à mão pelo "+": dinheiro vivo, na conta "Dinheiro" (criada no primeiro uso).
import { db } from "@/lib/db";
import type { ISODate } from "@/lib/datas";

export type ManualEntry = {
  kind: "gasto" | "ganho";
  amountCents: number;
  categorySlug: string;
  description?: string;
  date: ISODate;
};

/** A conta de dinheiro vivo. Se ainda não existe, cria. */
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
      paymentMethod: "CASH",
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
