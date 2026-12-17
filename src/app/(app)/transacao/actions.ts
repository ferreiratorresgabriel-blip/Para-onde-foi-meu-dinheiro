"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/dal";
import { db } from "@/lib/db";
import { correctionSchema } from "@/lib/formularios";
import { correctTransaction } from "@/lib/servicos/classificacao";
import { deleteManualEntry } from "@/lib/servicos/lancamentos";
import { plural } from "@/lib/texto";
import { firstError, formFields, idSchema } from "@/lib/validacao";

export type CorrectionState =
  | { ok: true; id: number; message: string; at: number }
  | { ok: false; error: string }
  | undefined;

function shorten(text: string): string {
  return text.length > 40 ? `${text.slice(0, 38)}…` : text;
}

/**
 * Correção com um toque: muda a categoria (ou marca como transferência entre suas contas),
 * trava essa movimentação e ensina o app a fazer igual com as parecidas.
 */
export async function corrigir(_prev: CorrectionState, formData: FormData): Promise<CorrectionState> {
  await requireUser();
  const parsed = correctionSchema.safeParse(formFields(formData));
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { id, escolha } = parsed.data;

  let outcome;
  try {
    outcome = await db.$transaction(async (tx) => {
      const transaction = await tx.transaction.findUnique({ where: { id }, select: { description: true, amountCents: true } });
      if (!transaction) return { error: "Não encontrei essa movimentação." };
      if (escolha === "transferencia") {
        const result = await correctTransaction(tx, id, { transfer: true });
        return { result, description: transaction.description, label: "transferência entre suas contas" };
      }
      const category = await tx.category.findUnique({ where: { slug: escolha } });
      // Dinheiro que saiu só vai para categoria de gasto; o que entrou pode ser ganho ou estorno de um gasto.
      if (!category || (transaction.amountCents < 0 && category.kind !== "EXPENSE")) {
        return { error: "Essa categoria não serve para esta movimentação." };
      }
      const result = await correctTransaction(tx, id, { categoryId: category.id });
      return { result, description: transaction.description, label: category.name };
    });
  } catch {
    return { ok: false, error: "Não consegui salvar a mudança. Tente de novo." };
  }
  if ("error" in outcome) return { ok: false, error: outcome.error ?? "Tente de novo." };

  const { result, description, label } = outcome;
  const parts = [`"${shorten(description)}" agora é ${label}.`];
  if (result.counterpartId) parts.push("Achei a outra ponta em outra conta e liguei as duas.");
  if (result.othersChanged > 0) parts.push(`Mais ${plural(result.othersChanged, "igual foi junto", "iguais foram junto")}.`);
  if (result.learned) parts.push("Nas próximas, faço sozinho.");

  revalidatePath("/", "layout");
  return { ok: true, id, message: parts.join(" "), at: Date.now() };
}

/** Apaga um lançamento feito à mão (os importados saem desfazendo a importação). */
export async function apagarLancamento(formData: FormData): Promise<void> {
  await requireUser();
  const parsed = idSchema.safeParse(formData.get("id"));
  if (parsed.success) await deleteManualEntry(parsed.data);
  revalidatePath("/", "layout");
  redirect("/inicio");
}
