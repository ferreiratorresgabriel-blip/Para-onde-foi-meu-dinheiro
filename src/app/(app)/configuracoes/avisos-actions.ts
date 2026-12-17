"use server";
// Notificações deste aparelho: ligar, desligar e mandar um aviso de teste.
// Chamadas direto do navegador (não por formulário), por isso tudo é conferido aqui.

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth/dal";
import { db } from "@/lib/db";
import { pushSubscriptionSchema } from "@/lib/formularios";
import { isPushConfigured, removePushSubscription, savePushSubscription, sendPush } from "@/lib/servicos/push";

export type PushActionResult = { ok: true; message?: string } | { ok: false; error: string };

/** Mais que isso é sinal de algo errado: os aparelhos mais antigos saem. */
const MAX_DEVICES = 10;

const NOT_CONFIGURED = "As notificações ainda não foram ligadas no servidor. Veja a seção Lembretes do README.";

export async function ativarAvisos(subscription: unknown): Promise<PushActionResult> {
  await requireUser();
  if (!isPushConfigured()) return { ok: false, error: NOT_CONFIGURED };
  const parsed = pushSubscriptionSchema.safeParse(subscription);
  if (!parsed.success) return { ok: false, error: "Não consegui ativar neste aparelho. Tente de novo." };
  const { endpoint, keys } = parsed.data;
  await savePushSubscription({ endpoint, p256dh: keys.p256dh, auth: keys.auth });
  const extra = await db.pushSubscription.findMany({ orderBy: { createdAt: "desc" }, skip: MAX_DEVICES, select: { id: true } });
  if (extra.length > 0) await db.pushSubscription.deleteMany({ where: { id: { in: extra.map((row) => row.id) } } });
  revalidatePath("/configuracoes");
  return { ok: true };
}

const endpointSchema = z.string().min(1).max(1000);

export async function desativarAvisos(endpoint: unknown): Promise<PushActionResult> {
  await requireUser();
  const parsed = endpointSchema.safeParse(endpoint);
  if (!parsed.success) return { ok: false, error: "Aparelho não encontrado." };
  await removePushSubscription(parsed.data);
  revalidatePath("/configuracoes");
  return { ok: true };
}

export async function enviarAvisoTeste(): Promise<PushActionResult> {
  await requireUser();
  if (!isPushConfigured()) return { ok: false, error: NOT_CONFIGURED };
  const result = await sendPush({
    title: "Teste de lembrete",
    body: "É assim que os avisos das contas vão chegar.",
    tag: "teste",
    url: "/contas",
  });
  if (result.sent === 0) {
    return { ok: false, error: "O aviso não saiu. Desative e ative de novo os lembretes neste aparelho." };
  }
  return { ok: true, message: "Mandei um aviso de teste. Ele chega em alguns segundos." };
}
