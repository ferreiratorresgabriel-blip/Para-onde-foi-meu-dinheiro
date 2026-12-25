"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth/dal";
import { monthKey, monthName, todayISO } from "@/lib/datas";
import { formatBRL } from "@/lib/dinheiro";
import { entrySchema } from "@/lib/formularios";
import { loadMonthAnalysis } from "@/lib/servicos/analise";
import { createManualEntry, deleteManualEntry } from "@/lib/servicos/lancamentos";
import { firstError, formFields, idSchema } from "@/lib/validacao";

export type EntryState =
  | { ok: true; id: number; message: string }
  | { ok: false; error: string }
  | undefined;

/** Lançamento pelo "+": valor, categoria, forma de pagamento, data e descrição. Responde com o saldo do mês. */
export async function lancar(_prev: EntryState, formData: FormData): Promise<EntryState> {
  await requireUser();
  const parsed = entrySchema.safeParse(formFields(formData));
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { tipo, valor, categoria, forma, descricao, data } = parsed.data;

  let created;
  try {
    created = await createManualEntry({ kind: tipo, amountCents: valor, categorySlug: categoria, method: forma, description: descricao, date: data });
  } catch {
    return { ok: false, error: "Não consegui salvar. Confira a categoria e tente de novo." };
  }

  revalidatePath("/", "layout");
  const month = monthKey(data);
  const { analysis } = await loadMonthAnalysis(month, todayISO());
  const what = tipo === "gasto" ? "Saiu" : "Entrou";
  const balance = `Saldo de ${monthName(month)}: ${formatBRL(analysis.balanceCents)}.`;
  return { ok: true, id: created.id, message: `${what} ${formatBRL(valor)} em ${created.category?.name}. ${balance}` };
}

export type UndoState = { undoneId: number } | { error: string } | undefined;

export async function desfazerLancamento(_prev: UndoState, formData: FormData): Promise<UndoState> {
  await requireUser();
  const parsed = idSchema.safeParse(formData.get("id"));
  if (!parsed.success) return { error: "Não encontrei esse lançamento." };
  const deleted = await deleteManualEntry(parsed.data);
  if (!deleted) return { error: "Esse lançamento já tinha sido apagado." };
  revalidatePath("/", "layout");
  return { undoneId: parsed.data };
}
