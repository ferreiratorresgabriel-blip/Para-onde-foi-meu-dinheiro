import "server-only";
// Notificações push: guardar os aparelhos que aceitaram e mandar os avisos.
// O conteúdo vai criptografado do servidor até o aparelho (padrão Web Push).
import { sendNotification, WebPushError } from "web-push";
import { pushConfig } from "@/lib/config";
import { db } from "@/lib/db";

export type PushPayload = {
  title: string;
  body: string;
  /** Avisos com a mesma etiqueta se substituem (não empilham). */
  tag: string;
  /** Página aberta ao tocar no aviso. */
  url: string;
  /** Mostra os botões "Já paguei" e "Lembrar mais tarde". */
  billId?: number;
};

export type PushSubscriptionInput = { endpoint: string; p256dh: string; auth: string };

export function isPushConfigured(): boolean {
  return pushConfig() !== null;
}

/** Chave pública que o navegador precisa para se inscrever (não é segredo). */
export function pushPublicKey(): string | null {
  return pushConfig()?.publicKey ?? null;
}

export async function savePushSubscription(input: PushSubscriptionInput) {
  await db.pushSubscription.upsert({
    where: { endpoint: input.endpoint },
    update: { p256dh: input.p256dh, auth: input.auth },
    create: input,
  });
}

export async function removePushSubscription(endpoint: string) {
  await db.pushSubscription.deleteMany({ where: { endpoint } });
}

export function pushDeviceCount() {
  return db.pushSubscription.count();
}

/** Manda o aviso para todos os aparelhos inscritos. Aparelhos que saíram (404/410) são apagados. */
export async function sendPush(payload: PushPayload): Promise<{ sent: number; failed: number; removed: number }> {
  const config = pushConfig();
  const result = { sent: 0, failed: 0, removed: 0 };
  if (!config) return result;
  const devices = await db.pushSubscription.findMany();
  const body = JSON.stringify(payload);
  for (const device of devices) {
    try {
      await sendNotification(
        { endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } },
        body,
        {
          vapidDetails: config,
          TTL: 12 * 60 * 60,
          urgency: "high",
          topic: payload.tag.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32) || undefined,
          timeout: 15_000,
        },
      );
      result.sent += 1;
      await db.pushSubscription.update({ where: { id: device.id }, data: { lastUsedAt: new Date() } });
    } catch (error) {
      if (error instanceof WebPushError && (error.statusCode === 404 || error.statusCode === 410)) {
        await db.pushSubscription.delete({ where: { id: device.id } });
        result.removed += 1;
      } else {
        result.failed += 1;
        // Só o código do erro: nada do conteúdo do aviso nem do endereço do aparelho.
        console.warn(`Notificação não enviada (código ${error instanceof WebPushError ? error.statusCode : "de rede"}).`);
      }
    }
  }
  return result;
}
