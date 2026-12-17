// Proteção contra quem tenta adivinhar a senha.
// As 5 primeiras tentativas erradas são livres. Depois, cada erro bloqueia o login
// por um tempo que dobra: 1 min, 2 min, 4 min, 8 min, até no máximo 15 min.

export const FREE_ATTEMPTS = 5;
const BASE_LOCK_MS = 60_000;
const MAX_LOCK_MS = 15 * 60_000;

export function lockDurationMs(failedAttempts: number): number {
  if (failedAttempts < FREE_ATTEMPTS) return 0;
  const step = failedAttempts - FREE_ATTEMPTS;
  return Math.min(BASE_LOCK_MS * 2 ** step, MAX_LOCK_MS);
}

/** Texto amigável com o tempo restante de bloqueio. */
export function lockMessage(lockedUntil: Date, now: Date = new Date()): string {
  const minutes = Math.max(1, Math.ceil((lockedUntil.getTime() - now.getTime()) / 60_000));
  return minutes === 1
    ? "Muitas tentativas erradas. Tente de novo em 1 minuto."
    : `Muitas tentativas erradas. Tente de novo em ${minutes} minutos.`;
}
