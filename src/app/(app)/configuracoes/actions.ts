"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth/dal";
import { db } from "@/lib/db";
import { thresholdsSchema } from "@/lib/formularios";
import { firstError, formFields } from "@/lib/validacao";

/** `fields` devolve o que foi digitado quando há erro, para o formulário não apagar. */
export type SettingsFormState = { ok?: boolean; error?: string; fields?: Record<string, string> } | undefined;

/** Limites do semáforo: valem para o anel, o total, cada categoria, o limite do dia e o relatório. */
export async function salvarSemaforo(_prev: SettingsFormState, formData: FormData): Promise<SettingsFormState> {
  await requireUser();
  const fields = formFields(formData);
  const parsed = thresholdsSchema.safeParse(fields);
  if (!parsed.success) return { error: firstError(parsed.error), fields };
  const values = { greenBelowPct: parsed.data.verdeAbaixo, redAbovePct: parsed.data.vermelhoAcima };
  await db.setting.upsert({ where: { id: 1 }, update: values, create: { id: 1, ...values } });
  revalidatePath("/", "layout");
  return { ok: true };
}
