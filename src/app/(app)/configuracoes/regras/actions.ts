"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth/dal";
import { db } from "@/lib/db";
import { deleteRule } from "@/lib/servicos/classificacao";
import { idSchema } from "@/lib/validacao";

/** Esquece uma regra aprendida: as movimentações dela voltam para a classificação automática. */
export async function apagarRegra(formData: FormData): Promise<void> {
  await requireUser();
  const id = idSchema.safeParse(formData.get("id"));
  if (id.success) await db.$transaction((tx) => deleteRule(tx, id.data));
  revalidatePath("/", "layout");
}
