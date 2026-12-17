"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/dal";
import { db } from "@/lib/db";
import { todayISO } from "@/lib/datas";
import { accountSchema, balanceSchema } from "@/lib/formularios";
import { archiveAccount, createAccount, setReportedBalance, updateAccount, type AccountInput } from "@/lib/servicos/bancos";
import { undoImport } from "@/lib/servicos/importar";
import { firstError, formFields, idSchema } from "@/lib/validacao";

/** `fields` devolve o que foi digitado quando há erro, para o formulário não apagar. */
export type AccountFormState = { ok?: boolean; error?: string; fields?: Record<string, string> } | undefined;

/** No cartão, o saldo é o que você deve: digita positivo, guarda negativo. */
function toInput(data: ReturnType<typeof accountSchema.parse>): AccountInput {
  return {
    name: data.nome,
    bank: data.banco,
    type: data.tipo,
    initialBalanceCents: data.tipo === "CREDIT_CARD" ? -Math.abs(data.saldoInicial) : data.saldoInicial,
    initialBalanceDate: data.dataSaldoInicial,
  };
}

export async function criarConta(_prev: AccountFormState, formData: FormData): Promise<AccountFormState> {
  await requireUser();
  const fields = formFields(formData);
  const parsed = accountSchema.safeParse(fields);
  if (!parsed.success) return { error: firstError(parsed.error), fields };
  const account = await createAccount(toInput(parsed.data));
  revalidatePath("/", "layout");
  redirect(`/bancos/${account.id}`);
}

export async function editarConta(_prev: AccountFormState, formData: FormData): Promise<AccountFormState> {
  await requireUser();
  const id = idSchema.safeParse(formData.get("id"));
  const fields = formFields(formData);
  const parsed = accountSchema.safeParse(fields);
  if (!id.success) return { error: "Conta não encontrada." };
  if (!parsed.success) return { error: firstError(parsed.error), fields };
  const exists = await db.account.findUnique({ where: { id: id.data }, select: { id: true } });
  if (!exists) return { error: "Conta não encontrada." };
  await updateAccount(id.data, toInput(parsed.data));
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Saldo que aparece hoje no app do banco, para conferir com o app. */
export async function informarSaldo(_prev: AccountFormState, formData: FormData): Promise<AccountFormState> {
  await requireUser();
  const fields = formFields(formData);
  const parsed = balanceSchema.safeParse(fields);
  if (!parsed.success) return { error: firstError(parsed.error), fields };
  const account = await db.account.findUnique({ where: { id: parsed.data.id }, select: { type: true } });
  if (!account) return { error: "Conta não encontrada." };
  const cents = account.type === "CREDIT_CARD" ? -Math.abs(parsed.data.saldo) : parsed.data.saldo;
  await setReportedBalance(parsed.data.id, cents, todayISO());
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function arquivarConta(formData: FormData): Promise<void> {
  await requireUser();
  const id = idSchema.safeParse(formData.get("id"));
  if (id.success && (await db.account.findUnique({ where: { id: id.data }, select: { id: true } }))) {
    await archiveAccount(id.data);
  }
  revalidatePath("/", "layout");
  redirect("/bancos");
}

/** Desfaz uma importação inteira: as movimentações daquele arquivo saem do app. */
export async function desfazerImportacao(formData: FormData): Promise<void> {
  await requireUser();
  const id = idSchema.safeParse(formData.get("id"));
  if (id.success) await undoImport(id.data);
  revalidatePath("/", "layout");
}
