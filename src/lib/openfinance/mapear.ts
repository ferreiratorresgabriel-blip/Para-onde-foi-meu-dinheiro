// Tradução do que vem do agregador para o jeito do app: datas, forma de pagamento,
// categoria sugerida e a situação de cada conexão em português.
import type { PaymentMethod } from "@/generated/prisma/enums";
import { addDays, formatShortDate, formatTime, todayISO, type ISODate } from "@/lib/datas";
import { normalizeText } from "@/lib/categorizacao/normalizar";
import type { ItemStatus } from "./tipos";

/** Data sem horário ("2026-12-15" ou meia-noite UTC): vale o dia escrito. */
const DATE_ONLY = /^(\d{4}-\d{2}-\d{2})(?:T00:00(?::00(?:\.0+)?)?(?:Z|[+-]00:?00)?)?$/;

/**
 * Data no horário de Brasília. Bancos mandam só o dia (às vezes como meia-noite UTC);
 * Pix e cartão às vezes mandam a hora certa, e aí vale o dia em Brasília.
 */
export function localDateOf(value: string): ISODate | null {
  const plain = DATE_ONLY.exec(value.trim());
  if (plain) return plain[1];
  const instant = new Date(value);
  if (Number.isNaN(instant.getTime())) return null;
  return todayISO(instant);
}

/** Tipos de operação do Open Finance (e da Pluggy) que dizem a forma de pagamento. */
const OPERATION_METHOD: Record<string, PaymentMethod> = {
  PIX: "PIX",
  TED: "TRANSFER",
  DOC: "TRANSFER",
  TEF: "TRANSFER",
  TRANSFERENCIA_MESMA_INSTITUICAO: "TRANSFER",
  BOLETO: "BOLETO",
  CONVENIO_ARRECADACAO: "BOLETO",
  SAQUE: "WITHDRAWAL",
  CARTAO: "DEBIT",
};

/** Forma de pagamento informada pelo banco. null = o app descobre pela descrição. */
export function paymentMethodOf(hints: (string | null | undefined)[]): PaymentMethod | null {
  for (const hint of hints) {
    const method = hint ? OPERATION_METHOD[hint.trim().toUpperCase()] : undefined;
    if (method) return method;
  }
  return null;
}

/** O que a sugestão do agregador diz: uma categoria do app ou transferência entre minhas contas. */
export type HintResult = { categorySlug: string | null; isTransfer: boolean };

/** Marca de "transferência entre minhas contas" nas listas abaixo. */
const TRANSFER = "transferencia";
/** Marca de "o agregador não ajuda aqui". */
const NO_GUESS = "";

/**
 * Categorias do agregador (em inglês ou português) que batem com as do app. A ordem importa:
 * "tarifa de transferência" é tarifa, "posto de gasolina" é transporte e não conta de gás.
 */
const EXPENSE_HINTS: [RegExp, string][] = [
  [/\b(taxes on investments|tax on financial operations|iof)\b/, "dividas-juros"],
  [/\b(late payment|overdraft|interests? charged|bank fees|account fees|credit card fees|wire transfer fees|atm fees|loans?|financing|student loan|juros|tarifas?|emprestimos?|financiamentos?)\b/, "dividas-juros"],
  [/\b(same person transfer|credit card payment|pagamento de fatura|mesma titularidade|investments?|automatic investment|fixed income|mutual funds|variable income|investimentos?|aplicacao)\b/, TRANSFER],
  [/\b(transfers?|transferencias?)\b/, NO_GUESS],
  [/\b(gas stations?|parking|tolls?|traffic tickets|bus tickets|vehicle insurance|vehicle ownership|vehicle maintenance|taxi|ride hailing|public transportation|car rental|bicycle|automotive|transportation|transporte|combustivel|estacionamento|pedagio)\b/, "transporte"],
  [/\b(groceries|supermarkets?|supermercados?)\b/, "mercado"],
  [/\b(eating out|food delivery|food and drinks|restaurants?|bakery|restaurantes?|padaria|delivery)\b/, "alimentacao-fora"],
  [/\b(video streaming|music streaming|digital services|streaming|assinaturas?)\b/, "assinaturas"],
  [/\b(pharmacy|dentist|optometry|hospital|clinics?|healthcare|health insurance|gyms?|fitness|wellness|sports practice|farmacia|saude)\b/, "saude"],
  [/\b(education|online courses|university|school|kindergarten|educacao|escola|faculdade|cursos?)\b/, "educacao"],
  [/\b(rent|housing|utilities|water|electricity|gas|telecommunications|internet|mobile|tv|urban land|home insurance|aluguel|moradia|energia|agua|telefone)\b/, "moradia"],
  [/\b(tickets|stadiums|museums|cinema|theater|concerts|leisure|travel|airlines?|airport|accomodation|accommodation|mileage|gaming|gambling|lottery|online bet|lazer|viagem)\b/, "lazer"],
  [/\b(shopping|electronics|clothing|kids and toys|department store|pet supplies|bookstore|arts and crafts|sports goods|office supplies|compras|vestuario)\b/, "compras"],
  [/\b(taxes|donations|insurance|legal obligations|alimony|impostos?|doacoes|seguros?)\b/, "outros"],
];

const INCOME_HINTS: [RegExp, string][] = [
  [/\b(interests? and dividends|proceeds|rendimentos?|dividendos)\b/, "rendimentos"],
  // No cartão, o pagamento da fatura entra como crédito.
  [/\b(same person transfer|credit card payment|pagamento de fatura|mesma titularidade|investments?|automatic investment|fixed income|mutual funds|variable income|investimentos?|resgate)\b/, TRANSFER],
  [/\b(salary|salario|payroll)\b/, "salario"],
  [/\b(retirement|government aid|entrepreneurial activities|non recurring income|cashback|aposentadoria)\b/, "outros-ganhos"],
];

/**
 * Categoria (ou transferência) sugerida pelo agregador. Só vale para o que o app não
 * reconheceu sozinho pela descrição. null = sem palpite.
 */
export function classifyHint(hint: string | null, amountCents: number): HintResult | null {
  if (!hint) return null;
  const text = normalizeText(hint);
  for (const [pattern, slug] of amountCents < 0 ? EXPENSE_HINTS : INCOME_HINTS) {
    if (!pattern.test(text)) continue;
    if (slug === NO_GUESS) return null;
    return slug === TRANSFER ? { categorySlug: null, isTransfer: true } : { categorySlug: slug, isTransfer: false };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Situação da conexão, para a tela

export type ConnectionTone = "ok" | "atualizando" | "atencao" | "erro";

export type ConnectionSituation = {
  tone: ConnectionTone;
  text: string;
  /** Mostrar o botão Reconectar: senha trocada, autorização vencida ou perto de vencer... */
  needsReconnect: boolean;
  /** Sem a pessoa, o app não consegue atualizar (a sincronização automática só confere). */
  blocked: boolean;
};

const EXECUTION_TEXT: Record<string, string> = {
  SITE_NOT_AVAILABLE: "O banco está fora do ar agora. O app tenta de novo sozinho.",
  CONNECTION_ERROR: "Não deu para falar com o banco agora. O app tenta de novo sozinho.",
  UNEXPECTED_ERROR: "A última atualização falhou. O app tenta de novo sozinho.",
  ACCOUNT_LOCKED: "O banco bloqueou o acesso. Desbloqueie no app do banco e toque em Reconectar.",
  ACCOUNT_NEEDS_ACTION: "O banco pediu uma ação no app dele. Resolva lá e toque em Reconectar.",
  USER_AUTHORIZATION_NOT_GRANTED: "A autorização no banco não foi concluída. Toque em Reconectar.",
  USER_AUTHORIZATION_PENDING: "Falta concluir a autorização no app do banco. Toque em Reconectar.",
};

/** Em quantos dias a autorização do Open Finance precisa ser renovada para o app avisar. */
const CONSENT_WARNING_DAYS = 15;

export function connectionSituation(input: {
  status: string;
  executionStatus: string | null;
  consentExpiresAt: Date | null;
  now: Date;
}): ConnectionSituation {
  const status = input.status as ItemStatus;
  const reconnect = (tone: ConnectionTone, text: string): ConnectionSituation => ({ tone, text, needsReconnect: true, blocked: true });
  if (input.consentExpiresAt && input.consentExpiresAt.getTime() <= input.now.getTime()) {
    return reconnect("erro", "A autorização no banco venceu. Toque em Reconectar para renovar.");
  }
  if (status === "LOGIN_ERROR") {
    return reconnect("erro", "O banco não aceitou o acesso (senha trocada ou autorização cancelada). Toque em Reconectar.");
  }
  if (status === "WAITING_USER_INPUT" || status === "WAITING_USER_ACTION") {
    return reconnect("atencao", "O banco pediu uma confirmação sua. Toque em Reconectar.");
  }
  if (status === "UPDATING" || status === "MERGING") {
    return { tone: "atualizando", text: "Buscando dados novos no banco…", needsReconnect: false, blocked: false };
  }
  if (status === "OUTDATED") {
    const text = (input.executionStatus && EXECUTION_TEXT[input.executionStatus]) || EXECUTION_TEXT.UNEXPECTED_ERROR;
    if (/Reconectar/.test(text)) return reconnect("erro", text);
    return { tone: "atencao", text, needsReconnect: false, blocked: false };
  }
  if (input.consentExpiresAt) {
    const days = (input.consentExpiresAt.getTime() - input.now.getTime()) / 86_400_000;
    if (days <= CONSENT_WARNING_DAYS) {
      return {
        tone: "atencao",
        text: `A autorização no banco vence em ${formatShortDate(todayISO(input.consentExpiresAt))}. Toque em Reconectar para renovar.`,
        needsReconnect: true,
        blocked: false,
      };
    }
  }
  return { tone: "ok", text: "Conectado", needsReconnect: false, blocked: false };
}

/** "Atualizado hoje às 9h05", "ontem às 22h10", "em 15 de dez. às 9h05". */
export function lastSyncText(syncedAt: Date | null, now: Date): string {
  if (!syncedAt) return "Ainda não trouxe movimentações";
  const day = todayISO(syncedAt);
  const today = todayISO(now);
  const time = formatTime(syncedAt);
  if (day === today) return `Atualizado hoje às ${time}`;
  if (day === addDays(today, -1)) return `Atualizado ontem às ${time}`;
  return `Atualizado em ${formatShortDate(day)} às ${time}`;
}
