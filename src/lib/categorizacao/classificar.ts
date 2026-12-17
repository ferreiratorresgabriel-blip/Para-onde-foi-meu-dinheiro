// Descobre sozinho a forma de pagamento, a categoria, se é transferência entre
// minhas contas e se é parcela. Funções puras: recebem tudo que precisam.
import type { AccountType, PaymentMethod } from "@/generated/prisma/enums";
import { addDays } from "@/lib/datas";
import { containsWords, matchesPattern, removeWords, ruleKey, tokenize } from "./normalizar";
import {
  BOLETO_WORDS,
  CARD_PAYMENT_WORDS,
  DEBIT_WORDS,
  EXPENSE_KEYWORDS,
  INCOME_KEYWORDS,
  INVESTMENT_COST_WORDS,
  NEUTRAL_WORDS,
  REFUND_WORDS,
  TRANSFER_METHOD_WORDS,
  TRANSFER_WORDS,
  WITHDRAWAL_WORDS,
  YIELD_WORDS,
} from "./palavras-chave";

export type Direction = "IN" | "OUT";

export function directionOf(amountCents: number): Direction {
  return amountCents < 0 ? "OUT" : "IN";
}

// ---- Listas de palavras pré-processadas ----

type Phrase = { words: string[]; prefix: boolean; length: number };

function toPhrase(text: string): Phrase {
  const prefix = text.endsWith("*");
  const clean = prefix ? text.slice(0, -1) : text;
  return { words: clean.split(" "), prefix, length: clean.length };
}

function phrases(list: string[]): Phrase[] {
  return list.map(toPhrase);
}

function hasAny(words: string[], list: Phrase[]): boolean {
  return list.some((phrase) => containsWords(words, phrase.words, phrase.prefix));
}

type KeywordEntry = Phrase & { slug: string };

/** Da mais longa para a mais curta: a mais específica ganha ("uber eats" antes de "uber"). */
function keywordTable(table: Record<string, string[]>): KeywordEntry[] {
  return Object.entries(table)
    .flatMap(([slug, list]) => list.map((text) => ({ ...toPhrase(text), slug })))
    .sort((a, b) => b.length - a.length);
}

const EXPENSE_TABLE = keywordTable(EXPENSE_KEYWORDS);
const INCOME_TABLE = keywordTable(INCOME_KEYWORDS);
const NEUTRAL = phrases(NEUTRAL_WORDS);
const TRANSFER = phrases(TRANSFER_WORDS);
const SAVINGS_TRANSFER = phrases(["conta corrente"]);
const YIELD = phrases(YIELD_WORDS);
const CARD_PAYMENT = phrases(CARD_PAYMENT_WORDS);
const REFUND = phrases(REFUND_WORDS);
const INVESTMENT_COST = phrases(INVESTMENT_COST_WORDS);
const WITHDRAWAL = phrases(WITHDRAWAL_WORDS);
const BOLETO = phrases(BOLETO_WORDS);
const TRANSFER_METHOD = phrases(TRANSFER_METHOD_WORDS);
const DEBIT = phrases(DEBIT_WORDS);

/** Categoria pela lista de palavras, ignorando os intermediários de pagamento. */
export function matchKeyword(description: string, direction: Direction): string | null {
  let words = tokenize(description);
  for (const neutral of NEUTRAL) words = removeWords(words, neutral.words);
  const table = direction === "OUT" ? EXPENSE_TABLE : INCOME_TABLE;
  return table.find((entry) => containsWords(words, entry.words, entry.prefix))?.slug ?? null;
}

// ---- Forma de pagamento ----

export type PaymentMethodInput = {
  description: string;
  amountCents: number;
  accountType: AccountType;
  /** TRNTYPE do OFX, quando houver. */
  ofxType?: string | null;
};

const OFX_TYPES: Record<string, PaymentMethod> = {
  ATM: "WITHDRAWAL",
  XFER: "TRANSFER",
  POS: "DEBIT",
  PAYMENT: "BOLETO",
  DIRECTDEBIT: "DEBIT",
  DIRECTDEP: "TRANSFER",
};

export function detectPaymentMethod(input: PaymentMethodInput): PaymentMethod {
  if (input.accountType === "CASH") return "CASH";
  const words = tokenize(input.description);
  if (input.accountType === "CREDIT_CARD") {
    return input.amountCents > 0 && !hasAny(words, REFUND) && hasAny(words, CARD_PAYMENT) ? "TRANSFER" : "CREDIT";
  }
  if (words.includes("pix")) return "PIX";
  if (hasAny(words, WITHDRAWAL)) return "WITHDRAWAL";
  if (hasAny(words, BOLETO)) return "BOLETO";
  if (hasAny(words, TRANSFER_METHOD)) return "TRANSFER";
  if (hasAny(words, DEBIT)) return "DEBIT";
  return (input.ofxType && OFX_TYPES[input.ofxType.toUpperCase()]) || "OTHER";
}

// ---- Categoria ----

/** Regra aprendida com uma correção sua. */
export type LearnedRule = {
  pattern: string;
  direction: Direction;
  /** null quando a regra diz que é transferência entre minhas contas. */
  categorySlug: string | null;
  isTransfer: boolean;
};

/** Regra que vale para a descrição: a mais específica (mais palavras) ganha. */
export function findRule(description: string, direction: Direction, rules: LearnedRule[]): LearnedRule | null {
  const words = ruleKey(description).split(" ").filter(Boolean);
  if (words.length === 0) return null;
  let best: LearnedRule | null = null;
  let bestSize = 0;
  for (const rule of rules) {
    if (rule.direction !== direction || !rule.pattern) continue;
    const pattern = rule.pattern.split(" ");
    if (pattern.length > bestSize && matchesPattern(words, pattern)) {
      best = rule;
      bestSize = pattern.length;
    }
  }
  return best;
}

export type CategorizeInput = {
  description: string;
  amountCents: number;
  accountType: AccountType;
  paymentMethod: PaymentMethod;
};

export type CategorizeReason =
  | "rule"
  | "card-payment"
  | "investment"
  | "transfer-word"
  | "withdrawal"
  | "refund"
  | "keyword"
  | "payment-method"
  | "none";

export type CategorizeResult = {
  /** null = "Sem categoria" (ou transferência). */
  categorySlug: string | null;
  isTransfer: boolean;
  /** Estorno sem loja conhecida: vale procurar a compra original para herdar a categoria. */
  needsRefundOrigin: boolean;
  reason: CategorizeReason;
};

const result = (categorySlug: string | null, reason: CategorizeReason): CategorizeResult => ({
  categorySlug,
  isTransfer: false,
  needsRefundOrigin: false,
  reason,
});

const transfer = (reason: CategorizeReason): CategorizeResult => ({
  categorySlug: null,
  isTransfer: true,
  needsRefundOrigin: false,
  reason,
});

/** Estorno diminui o gasto da categoria da compra. Sem pista da loja, vai para "Outros". */
function refund(description: string): CategorizeResult {
  const slug = matchKeyword(description, "OUT");
  if (slug) return result(slug, "refund");
  return { categorySlug: "outros", isTransfer: false, needsRefundOrigin: true, reason: "refund" };
}

/**
 * Ordem de decisão:
 * 1. regras que você ensinou; 2. pagamento da fatura (no cartão); 3. investimentos;
 * 4. transferências entre minhas contas; 5. saque; 6. estorno; 7. palavras conhecidas;
 * 8. forma de pagamento (Pix enviado/recebido, TED recebida). Senão, "Sem categoria".
 */
export function categorize(input: CategorizeInput, rules: LearnedRule[] = []): CategorizeResult {
  const direction = directionOf(input.amountCents);

  const rule = findRule(input.description, direction, rules);
  if (rule) return rule.isTransfer ? transfer("rule") : result(rule.categorySlug, "rule");

  const words = tokenize(input.description);
  const isYield = hasAny(words, YIELD);

  if (input.accountType === "CREDIT_CARD" && direction === "IN") {
    if (!hasAny(words, REFUND) && hasAny(words, CARD_PAYMENT)) return transfer("card-payment");
    return refund(input.description);
  }

  if (input.accountType === "INVESTMENT") {
    if (direction === "IN" && isYield) return result("rendimentos", "investment");
    if (direction === "OUT" && hasAny(words, INVESTMENT_COST)) return result("dividas-juros", "investment");
    return transfer("investment");
  }

  if (!isYield && hasAny(words, TRANSFER)) return transfer("transfer-word");
  if (input.accountType === "SAVINGS" && !isYield && hasAny(words, SAVINGS_TRANSFER)) {
    return transfer("transfer-word");
  }

  if (direction === "OUT" && input.paymentMethod === "WITHDRAWAL") return result("saques", "withdrawal");

  if (direction === "IN" && hasAny(words, REFUND)) return refund(input.description);

  const slug = matchKeyword(input.description, direction);
  if (slug) return result(slug, "keyword");

  if (input.paymentMethod === "PIX") return result(direction === "OUT" ? "pix-terceiros" : "pix-recebido", "payment-method");
  if (direction === "IN" && input.paymentMethod === "TRANSFER") return result("transferencia-recebida", "payment-method");

  return result(null, "none");
}

// ---- Estorno: herda a categoria da compra original ----

export type PurchaseForRefund = { accountId: number; date: string; amountCents: number; categorySlug: string | null };

/** Compra mais recente, na mesma conta, com o mesmo valor, até 120 dias antes do estorno. */
export function findRefundOrigin(
  refundTx: { accountId: number; date: string; amountCents: number },
  purchases: PurchaseForRefund[],
): string | null {
  const oldest = addDays(refundTx.date, -120);
  let best: PurchaseForRefund | null = null;
  for (const purchase of purchases) {
    if (
      purchase.accountId === refundTx.accountId &&
      purchase.amountCents === -refundTx.amountCents &&
      purchase.categorySlug &&
      purchase.date <= refundTx.date &&
      purchase.date >= oldest &&
      (!best || purchase.date > best.date)
    ) {
      best = purchase;
    }
  }
  return best?.categorySlug ?? null;
}

// ---- Parcelas ----

const EXPLICIT_INSTALLMENT = /\bparc(?:ela)?s?\.?\s*(\d{1,2})\s*(?:\/|de)\s*(\d{1,2})\b/i;
const TRAILING_INSTALLMENT = /(?:^|\s)(\d{1,2})\s*\/\s*(\d{1,2})\s*$/;

/**
 * "LOJA PARC 03/10", "Loja - Parcela 3/10", "PARCELA 3 DE 10". No cartão também
 * "LOJA 03/10" no fim da descrição. Devolve null se não for parcela.
 */
export function parseInstallment(
  description: string,
  accountType: AccountType,
): { number: number; total: number } | null {
  const match =
    EXPLICIT_INSTALLMENT.exec(description) ??
    (accountType === "CREDIT_CARD" ? TRAILING_INSTALLMENT.exec(description) : null);
  if (!match) return null;
  const number = Number(match[1]);
  const total = Number(match[2]);
  if (number < 1 || total < 2 || total > 72 || number > total) return null;
  return { number, total };
}
