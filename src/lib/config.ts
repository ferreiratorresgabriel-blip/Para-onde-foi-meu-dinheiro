import "server-only";
// Configurações que vêm do .env. Os valores nunca aparecem na tela nem nos logs:
// as telas só sabem se cada integração está ligada ou não.

export type PushConfig = { publicKey: string; privateKey: string; subject: string };

/** Chaves VAPID das notificações push (gere com `npm run chaves`). null = notificações desligadas. */
export function pushConfig(): PushConfig | null {
  const publicKey = process.env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  if (!publicKey || !privateKey) return null;
  const subject = process.env.VAPID_SUBJECT?.trim() || "mailto:lembretes@example.com";
  return { publicKey, privateKey, subject };
}

/** Senha da rota /api/cron (para um agendador externo chamar as tarefas). null = rota desligada. */
export function cronSecret(): string | null {
  const secret = process.env.CRON_SECRET?.trim();
  return secret && secret.length >= 16 ? secret : null;
}

/** De quantos em quantos minutos o app confere lembretes e tarefas (1 a 60; padrão 5). */
export function jobIntervalMinutes(): number {
  const value = Number(process.env.INTERVALO_TAREFAS_MINUTOS);
  return Number.isInteger(value) && value >= 1 && value <= 60 ? value : 5;
}

/** As tarefas automáticas podem ser desligadas (por exemplo, quando só o /api/cron deve rodá-las). */
export function automaticJobsEnabled(): boolean {
  return process.env.TAREFAS_AUTOMATICAS?.trim().toLowerCase() !== "desligadas";
}
