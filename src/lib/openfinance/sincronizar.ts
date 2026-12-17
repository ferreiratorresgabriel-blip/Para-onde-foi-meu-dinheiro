// O que entra numa sincronização do Open Finance. Funções puras: a gravação fica em
// src/lib/servicos/openfinance.ts. Não há prévia nem confirmação, então a regra é
// conservadora: na dúvida, não conta em dobro.
import type { AccountType, PaymentMethod } from "@/generated/prisma/enums";
import {
  categorize,
  detectPaymentMethod,
  parseInstallment,
  type LearnedRule,
} from "@/lib/categorizacao/classificar";
import { addDays, type ISODate } from "@/lib/datas";
import { classifyHint } from "./mapear";
import type { ProviderTransaction } from "./tipos";

/** Na primeira vez, o app traz até um ano de movimentações. */
export const FIRST_SYNC_DAYS = 365;
/** Nas outras, repassa os últimos 30 dias: bancos às vezes lançam com data de dias atrás. */
export const OVERLAP_DAYS = 30;

/** Primeiro dia a buscar para uma conta. */
export function syncStart(input: { today: ISODate; lastSyncDay: ISODate | null; alreadySynced: boolean }): ISODate {
  if (!input.alreadySynced || !input.lastSyncDay) return addDays(input.today, -FIRST_SYNC_DAYS);
  return addDays(input.lastSyncDay, -OVERLAP_DAYS);
}

/** Movimentação que já está no app, na mesma conta e no mesmo período. */
export type LocalTransaction = {
  externalId: string | null;
  date: ISODate;
  amountCents: number;
};

export type SyncPlan = {
  toInsert: ProviderTransaction[];
  /** Ainda não confirmadas pelo banco: entram quando confirmar. */
  pending: number;
  /** Dias que já vieram de um extrato importado. */
  covered: number;
  /** Já trazidas numa sincronização anterior. */
  duplicates: number;
  /** Você já tinha (lançada à mão, de outro extrato ou de uma conexão antiga): mesma data e valor. */
  matched: number;
};

/**
 * Separa o que é novo. Regras, nesta ordem:
 * 1. pendentes ficam para depois;
 * 2. dias até o fim do último extrato importado ficam com o extrato (bancos datam diferente
 *    o mesmo gasto no arquivo e no Open Finance, principalmente no cartão);
 * 3. mesmo identificador do agregador = já veio;
 * 4. mesma data e valor de uma movimentação que não veio desta conexão = você já tinha.
 *    Cada movimentação do app "segura" só uma do banco: dois cafés iguais no banco e um
 *    lançado à mão = entra um.
 */
export function planSync(input: {
  transactions: ProviderTransaction[];
  local: LocalTransaction[];
  coveredUntil: ISODate | null;
}): SyncPlan {
  const plan: SyncPlan = { toInsert: [], pending: 0, covered: 0, duplicates: 0, matched: 0 };
  const incomingIds = new Set(input.transactions.map((tx) => tx.id));
  const localIds = new Set(input.local.map((tx) => tx.externalId).filter((id): id is string => id !== null));

  const group = (date: ISODate, amountCents: number) => `${date}|${amountCents}`;
  const available = new Map<string, number>();
  for (const tx of input.local) {
    if (tx.externalId !== null && incomingIds.has(tx.externalId)) continue;
    const key = group(tx.date, tx.amountCents);
    available.set(key, (available.get(key) ?? 0) + 1);
  }

  const candidates: ProviderTransaction[] = [];
  for (const tx of input.transactions) {
    if (tx.pending) plan.pending++;
    else if (input.coveredUntil && tx.date <= input.coveredUntil) plan.covered++;
    else if (localIds.has(tx.id)) plan.duplicates++;
    else candidates.push(tx);
  }

  // Ordem estável (data e identificador): a mesma resposta dá sempre o mesmo resultado.
  candidates.sort((a, b) => (a.date === b.date ? (a.id < b.id ? -1 : a.id > b.id ? 1 : 0) : a.date < b.date ? -1 : 1));
  const seen = new Set<string>();
  for (const tx of candidates) {
    if (seen.has(tx.id)) continue; // o agregador repetiu a mesma movimentação na resposta
    seen.add(tx.id);
    const key = group(tx.date, tx.amountCents);
    const left = available.get(key) ?? 0;
    if (left > 0) {
      available.set(key, left - 1);
      plan.matched++;
    } else {
      plan.toInsert.push(tx);
    }
  }
  return plan;
}

export type ClassifiedTransaction = ProviderTransaction & {
  paymentMethod: PaymentMethod;
  categorySlug: string | null;
  isTransfer: boolean;
  /** Estorno sem loja conhecida: procurar a compra original para herdar a categoria. */
  needsRefundOrigin: boolean;
};

/**
 * Categoria de uma movimentação do banco. Vale o mesmo que nos extratos (suas regras primeiro,
 * depois as do app); a sugestão do agregador só entra quando o app não reconheceu nada. No
 * cartão, a forma de pagamento é sempre a do app (crédito, ou o pagamento da fatura).
 */
export function classifyProviderTransaction(
  tx: ProviderTransaction,
  accountType: AccountType,
  rules: LearnedRule[],
): ClassifiedTransaction {
  const base = { description: tx.description, amountCents: tx.amountCents, accountType };
  const paymentMethod =
    accountType !== "CREDIT_CARD" && tx.paymentMethod ? tx.paymentMethod : detectPaymentMethod({ ...base, ofxType: null });
  const result = categorize({ ...base, paymentMethod }, rules);
  let { categorySlug, isTransfer, needsRefundOrigin } = result;

  const hint = classifyHint(tx.categoryHint, tx.amountCents);
  // Entrada no cartão sem cara de pagamento vira estorno; se o banco diz que é o pagamento, vale o banco.
  if (hint && (result.reason === "none" || (result.reason === "refund" && needsRefundOrigin && hint.isTransfer))) {
    categorySlug = hint.categorySlug;
    isTransfer = hint.isTransfer;
    needsRefundOrigin = false;
  }
  return {
    ...tx,
    paymentMethod,
    categorySlug,
    isTransfer,
    needsRefundOrigin,
    installment: tx.installment ?? parseInstallment(tx.description, accountType),
  };
}

/** Depois de pedir dados novos, o app espera o banco terminar no máximo 1 hora. */
const MAX_WAIT_MS = 3_600_000;

/** Próximo passo da sincronização automática de uma conexão, a cada volta do agendador. */
export type SyncStep = "pedir" | "conferir" | "acompanhar" | "nada";

/**
 * - "pedir": está na hora de pedir dados novos ao banco (a cada N horas);
 * - "conferir": a conexão precisa da pessoa (senha, autorização): só vê se ela já resolveu;
 * - "acompanhar": já pediu; ver se o banco terminou para trazer as movimentações;
 * - "nada": em dia.
 */
export function nextSyncStep(input: {
  now: Date;
  intervalHours: number;
  requestedAt: Date | null;
  awaitingUpdate: boolean;
  /** A conexão precisa da pessoa para atualizar (senha, autorização vencida...). */
  blocked: boolean;
}): SyncStep {
  const elapsed = input.requestedAt ? input.now.getTime() - input.requestedAt.getTime() : Infinity;
  if (elapsed >= input.intervalHours * 3_600_000) return input.blocked ? "conferir" : "pedir";
  return input.awaitingUpdate ? "acompanhar" : "nada";
}

/** O banco ainda está mandando os dados? Passada 1 hora, o app traz o que já tiver. */
export function stillUpdating(input: { status: string; requestedAt: Date | null; now: Date }): boolean {
  if (input.status !== "UPDATING" && input.status !== "MERGING") return false;
  if (!input.requestedAt) return false;
  return input.now.getTime() - input.requestedAt.getTime() < MAX_WAIT_MS;
}
