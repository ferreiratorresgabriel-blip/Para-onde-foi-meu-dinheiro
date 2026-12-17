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

export type PluggyConfig = { clientId: string; clientSecret: string; apiUrl: string };

/** Credenciais da Pluggy (Open Finance). null = conexão com bancos desligada. */
export function pluggyConfig(): PluggyConfig | null {
  const clientId = process.env.PLUGGY_CLIENT_ID?.trim();
  const clientSecret = process.env.PLUGGY_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return null;
  // Outro endereço só para testes com uma API falsa; o normal é a API da Pluggy.
  const apiUrl = process.env.PLUGGY_API_URL?.trim().replace(/\/+$/, "") || "https://api.pluggy.ai";
  return { clientId, clientSecret, apiUrl };
}

/** Segredo que a Pluggy usa para assinar os avisos (webhook). null = rota do webhook desligada. */
export function pluggyWebhookSecret(): string | null {
  const secret = process.env.PLUGGY_WEBHOOK_SECRET?.trim();
  return secret ? secret : null;
}

/** De quantas em quantas horas o app pede dados novos aos bancos conectados (1 a 24; padrão 3). */
export function bankSyncIntervalHours(): number {
  const value = Number(process.env.SINCRONIZAR_A_CADA_HORAS);
  return Number.isInteger(value) && value >= 1 && value <= 24 ? value : 3;
}

/**
 * Mostrar os bancos de teste da Pluggy na janela de conexão. PLUGGY_BANCOS_DE_TESTE="sim" ou
 * "nao"; sem a variável, aparecem só em desenvolvimento (npm run dev).
 */
export function pluggySandbox(): boolean {
  const value = process.env.PLUGGY_BANCOS_DE_TESTE?.trim().toLowerCase();
  if (value === "sim") return true;
  if (value === "nao" || value === "não") return false;
  return process.env.NODE_ENV !== "production";
}
