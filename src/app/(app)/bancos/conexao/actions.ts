"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth/dal";
import {
  connectToken,
  disconnect,
  linkAccounts,
  openFinanceEnabled,
  problemText,
  refreshNow,
  registerConnection,
  type AccountChoice,
  type SyncOutcome,
} from "@/lib/servicos/openfinance";
import { plural } from "@/lib/texto";
import { idSchema } from "@/lib/validacao";

/** Identificadores da Pluggy (conexão e contas): letras, números e hífens. */
const externalIdSchema = z.string().trim().regex(/^[A-Za-z0-9-]{1,100}$/);
const choiceSchema = z.union([z.literal("nova"), z.literal("ignorar"), idSchema]);

const OFF = "A conexão com bancos está desligada: faltam as chaves da Pluggy no .env (veja o README).";

export type TokenResult = { ok: true; token: string } | { ok: false; error: string };

/** Token para abrir a janela da Pluggy. Vale poucos minutos e não fica guardado. */
export async function pedirTokenDeConexao(connectionId: unknown): Promise<TokenResult> {
  await requireUser();
  if (!openFinanceEnabled()) return { ok: false, error: OFF };
  const id = connectionId === null ? null : idSchema.safeParse(connectionId);
  if (id && !id.success) return { ok: false, error: "Conexão não encontrada." };
  try {
    return { ok: true, token: await connectToken(id ? id.data : null) };
  } catch (error) {
    return { ok: false, error: problemText(error) };
  }
}

export type ConnectState = { error?: string } | undefined;

/** A janela da Pluggy terminou: guarda a conexão e segue para escolher as contas. */
export async function registrarConexao(_prev: ConnectState, formData: FormData): Promise<ConnectState> {
  await requireUser();
  if (!openFinanceEnabled()) return { error: OFF };
  const itemId = externalIdSchema.safeParse(formData.get("itemId"));
  if (!itemId.success) return { error: "A conexão não voltou certa da janela do banco. Tente de novo." };
  let result: { id: number; accountsLinked: boolean };
  try {
    result = await registerConnection(itemId.data);
  } catch (error) {
    return { error: problemText(error) };
  }
  revalidatePath("/", "layout");
  redirect(result.accountsLinked ? `/bancos/conexao/${result.id}?aviso=reconectado` : `/bancos/conexao/${result.id}/contas`);
}

export type LinkState = { error?: string } | undefined;

/** Guarda o que fazer com cada conta do banco e já traz as movimentações. */
export async function vincularContas(_prev: LinkState, formData: FormData): Promise<LinkState> {
  await requireUser();
  const id = idSchema.safeParse(formData.get("id"));
  if (!id.success) return { error: "Conexão não encontrada." };
  const choices = new Map<string, AccountChoice>();
  for (const [key, value] of formData.entries()) {
    if (!key.startsWith("conta:")) continue;
    const externalId = externalIdSchema.safeParse(key.slice("conta:".length));
    const choice = choiceSchema.safeParse(value);
    if (!externalId.success || !choice.success) return { error: "Escolha o que fazer com cada conta." };
    choices.set(externalId.data, choice.data);
  }
  if (choices.size === 0) return { error: "Escolha o que fazer com cada conta." };

  let outcome: SyncOutcome;
  try {
    outcome = await linkAccounts(id.data, choices);
  } catch (error) {
    return { error: problemText(error) };
  }
  revalidatePath("/", "layout");
  const query = new URLSearchParams({ novas: String(outcome.newCount) });
  if (outcome.stillUpdating) query.set("atualizando", "1");
  redirect(`/bancos/conexao/${id.data}?${query}`);
}

export type RefreshState = { ok: boolean; message: string; at: number } | undefined;

/** Botão "Atualizar agora". */
export async function atualizarAgora(_prev: RefreshState, formData: FormData): Promise<RefreshState> {
  await requireUser();
  const id = idSchema.safeParse(formData.get("id"));
  if (!id.success) return { ok: false, message: "Conexão não encontrada.", at: Date.now() };
  const result = await refreshNow(id.data);
  revalidatePath("/", "layout");
  if (!result.ok) return { ok: false, message: result.message, at: Date.now() };
  const what =
    result.newCount === 0
      ? "Nada novo no banco."
      : `Pronto: ${plural(result.newCount, "movimentação nova", "movimentações novas")}.`;
  const rest = result.stillUpdating ? " O banco ainda está mandando dados: o app traz o resto sozinho em alguns minutos." : "";
  return { ok: true, message: what + rest, at: Date.now() };
}

/** Desconecta o banco: cancela a autorização na Pluggy e solta as contas (o histórico fica). */
export async function desconectarBanco(formData: FormData): Promise<void> {
  await requireUser();
  const id = idSchema.safeParse(formData.get("id"));
  if (!id.success) redirect("/bancos");
  try {
    await disconnect(id.data);
  } catch {
    redirect(`/bancos/conexao/${id.data}?erro=desconectar`);
  }
  revalidatePath("/", "layout");
  redirect("/bancos?aviso=desconectado");
}
