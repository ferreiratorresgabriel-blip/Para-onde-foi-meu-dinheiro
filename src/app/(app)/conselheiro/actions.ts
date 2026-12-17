"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth/dal";
import { todayISO } from "@/lib/datas";
import { MAX_QUESTION_LENGTH } from "@/lib/ia/limites";
import { askAdvisor, clearConversation, loadAdvisor } from "@/lib/servicos/conselheiro";
import { firstError, idSchema } from "@/lib/validacao";

/** `question` volta quando dá erro, para o campo não apagar o que foi digitado. `at` muda a cada envio. */
export type AskState = { error?: string; question?: string; at: number } | undefined;

const askSchema = z.object({
  adviceId: idSchema,
  question: z
    .string()
    .trim()
    .min(2, "Escreva a sua pergunta.")
    .max(MAX_QUESTION_LENGTH, `Use até ${MAX_QUESTION_LENGTH} letras.`),
});

export async function perguntarAoConselheiro(_prev: AskState, formData: FormData): Promise<AskState> {
  await requireUser();
  const raw = formData.get("question");
  const question = typeof raw === "string" ? raw : "";
  const parsed = askSchema.safeParse({ adviceId: formData.get("adviceId"), question });
  if (!parsed.success) return { error: firstError(parsed.error), question, at: Date.now() };
  const result = await askAdvisor(todayISO(), parsed.data.adviceId, parsed.data.question);
  if (!result.ok) return { error: result.message, question: parsed.data.question, at: Date.now() };
  revalidatePath("/conselheiro");
  return { at: Date.now() };
}

export type RefreshState = { error?: string } | undefined;

/** "Analisar de novo" e "Tentar de novo": pede uma análise nova se os números mudaram. */
export async function pedirNovaAnalise(): Promise<RefreshState> {
  await requireUser();
  const state = await loadAdvisor(todayISO(), { refresh: true });
  revalidatePath("/conselheiro");
  if (state.status === "falhou") return { error: state.message };
  if (state.status === "pronto" && state.notice) return { error: state.notice };
  return undefined;
}

export async function apagarConversa(formData: FormData): Promise<void> {
  await requireUser();
  const id = idSchema.safeParse(formData.get("adviceId"));
  if (!id.success) return;
  await clearConversation(id.data);
  revalidatePath("/conselheiro");
}
