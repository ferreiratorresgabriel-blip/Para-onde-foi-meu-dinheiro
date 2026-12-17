"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth/dal";
import { monthName, monthKey, todayISO } from "@/lib/datas";
import { billSchema } from "@/lib/formularios";
import {
  acceptSuggestion,
  createBill,
  deleteBill,
  dismissSuggestion,
  markBillPaid,
  snoozeBill,
  undoBillPaid,
  updateBill,
  type BillInput,
} from "@/lib/servicos/contas";
import { snoozeNotice } from "@/lib/contas/lembretes";
import { db } from "@/lib/db";
import { firstError, formFields, idSchema } from "@/lib/validacao";

/** `fields` devolve o que foi digitado quando há erro, para o formulário não apagar. */
export type BillFormState = { ok?: boolean; error?: string; fields?: Record<string, string> } | undefined;

function toInput(data: z.infer<typeof billSchema>): BillInput {
  return {
    name: data.nome,
    amountCents: data.valor,
    dueDate: data.vencimento,
    recurring: data.repete,
    remindDaysBefore: data.avisar === "nao" ? 1 : data.avisar,
    notify: data.avisar !== "nao",
    isCardBill: data.fatura,
  };
}

/** Cadastro rápido: nome, valor, vencimento, se repete e quando avisar. */
export async function criarContaAPagar(_prev: BillFormState, formData: FormData): Promise<BillFormState> {
  await requireUser();
  const fields = formFields(formData);
  const parsed = billSchema.safeParse(fields);
  if (!parsed.success) return { error: firstError(parsed.error), fields };
  const bill = await createBill(toInput(parsed.data), todayISO());
  revalidatePath("/", "layout");
  redirect(`/contas?criada=${bill.id}`);
}

export async function editarContaAPagar(_prev: BillFormState, formData: FormData): Promise<BillFormState> {
  await requireUser();
  const id = idSchema.safeParse(formData.get("id"));
  if (!id.success) return { error: "Conta não encontrada." };
  const fields = formFields(formData);
  const parsed = billSchema.safeParse(fields);
  if (!parsed.success) return { error: firstError(parsed.error), fields };
  const bill = await updateBill(id.data, toInput(parsed.data));
  if (!bill) return { error: "Conta não encontrada." };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function apagarContaAPagar(formData: FormData): Promise<void> {
  await requireUser();
  const id = idSchema.safeParse(formData.get("id"));
  if (id.success) await deleteBill(id.data);
  revalidatePath("/", "layout");
  redirect("/contas");
}

/** Resultado de um toque rápido (pagar, adiar...): vira um aviso com "Desfazer" quando dá. */
export type QuickState =
  | { ok: true; at: number; id: number; message: string; canUndo: boolean }
  | { ok: false; at: number; error: string }
  | undefined;

/** "Marcar como paga": hoje, ou na data escolhida. Se repete, já cria a do mês seguinte. */
export async function marcarComoPaga(_prev: QuickState, formData: FormData): Promise<QuickState> {
  await requireUser();
  const at = Date.now();
  const id = idSchema.safeParse(formData.get("id"));
  if (!id.success) return { ok: false, at, error: "Conta não encontrada." };
  const result = await markBillPaid(id.data, todayISO());
  if (!result) return { ok: false, at, error: "Conta não encontrada." };
  revalidatePath("/", "layout");
  const { bill, next } = result;
  const parts = [`${bill.name}: paga.`];
  if (next) parts.push(`A de ${monthName(monthKey(next.dueDate))} já está na lista.`);
  return { ok: true, at, id: bill.id, message: parts.join(" "), canUndo: true };
}

export type UndoPaidState = { undoneId: number } | { error: string } | undefined;

/** Desfaz o "Marcar como paga" (a conta volta a ficar em aberto). */
export async function desfazerPagamento(_prev: UndoPaidState, formData: FormData): Promise<UndoPaidState> {
  await requireUser();
  const id = idSchema.safeParse(formData.get("id"));
  if (!id.success) return { error: "Conta não encontrada." };
  const undone = await undoBillPaid(id.data);
  revalidatePath("/", "layout");
  return undone ? { undoneId: id.data } : { error: "Essa conta já estava em aberto." };
}

/** "Lembrar mais tarde": nenhum lembrete desta conta nas próximas horas. */
export async function lembrarMaisTarde(_prev: QuickState, formData: FormData): Promise<QuickState> {
  await requireUser();
  const at = Date.now();
  const id = idSchema.safeParse(formData.get("id"));
  if (!id.success) return { ok: false, at, error: "Conta não encontrada." };
  const now = new Date();
  const snoozed = await snoozeBill(id.data, now);
  if (!snoozed) return { ok: false, at, error: "Essa conta já está paga." };
  const setting = await db.setting.findUnique({ where: { id: 1 }, select: { reminderHour: true } });
  revalidatePath("/", "layout");
  return { ok: true, at, id: id.data, message: `Combinado: te lembro de novo ${snoozeNotice(now, setting?.reminderHour ?? 8)}.`, canUndo: false };
}

const suggestionKeySchema = z.string().trim().min(2).max(80);

export type SuggestionState = { ok: true; at: number; message: string } | { ok: false; at: number; error: string } | undefined;

/** "Cadastrar": a sugestão vira conta que se repete todo mês. */
export async function aceitarSugestao(_prev: SuggestionState, formData: FormData): Promise<SuggestionState> {
  await requireUser();
  const at = Date.now();
  const key = suggestionKeySchema.safeParse(formData.get("chave"));
  if (!key.success) return { ok: false, at, error: "Sugestão não encontrada." };
  const bill = await acceptSuggestion(key.data, todayISO());
  if (!bill) return { ok: false, at, error: "Essa sugestão não vale mais. Atualize a tela." };
  revalidatePath("/", "layout");
  return { ok: true, at, message: `${bill.name} entrou nas contas. Vou te lembrar antes de vencer.` };
}

/** "Não é conta": a sugestão some e não volta. */
export async function descartarSugestao(_prev: SuggestionState, formData: FormData): Promise<SuggestionState> {
  await requireUser();
  const at = Date.now();
  const key = suggestionKeySchema.safeParse(formData.get("chave"));
  if (!key.success) return { ok: false, at, error: "Sugestão não encontrada." };
  await dismissSuggestion(key.data);
  revalidatePath("/", "layout");
  return { ok: true, at, message: "Certo, não sugiro mais essa." };
}
