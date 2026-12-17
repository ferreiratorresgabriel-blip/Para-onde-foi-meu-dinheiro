"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth/dal";
import { formatBRL } from "@/lib/dinheiro";
import { entrySchema } from "@/lib/formularios";
import { createManualEntry, deleteManualEntry } from "@/lib/servicos/lancamentos";
import { firstError, formFields, idSchema } from "@/lib/validacao";

export type EntryState =
  | { ok: true; id: number; message: string }
  | { ok: false; error: string }
  | undefined;

/** Lançamento pelo "+": valor, categoria (o toque na categoria já salva), data e descrição. */
export async function lancar(_prev: EntryState, formData: FormData): Promise<EntryState> {
  await requireUser();
  const parsed = entrySchema.safeParse(formFields(formData));
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { tipo, valor, categoria, descricao, data } = parsed.data;

  let created;
  try {
    created = await createManualEntry({ kind: tipo, amountCents: valor, categorySlug: categoria, description: descricao, date: data });
  } catch {
    return { ok: false, error: "Não consegui salvar. Confira a categoria e tente de novo." };
  }

  revalidatePath("/", "layout");
  const what = tipo === "gasto" ? "Gasto" : "Ganho";
  return { ok: true, id: created.id, message: `${what} de ${formatBRL(valor)} em ${created.category?.name} lançado.` };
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
