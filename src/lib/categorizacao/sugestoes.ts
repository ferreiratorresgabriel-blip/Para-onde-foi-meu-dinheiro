// Categorias sugeridas na correção com um toque (tela Organizar).
import type { PaymentMethod } from "@/generated/prisma/enums";

/** Categorias que só fazem sentido com uma forma de pagamento específica. */
const ONLY_WITH: Record<string, PaymentMethod> = {
  "pix-terceiros": "PIX",
  "pix-recebido": "PIX",
  saques: "WITHDRAWAL",
  "transferencia-recebida": "TRANSFER",
};

/** A categoria que a forma de pagamento já indica, em cada direção. */
const BY_METHOD: Record<"OUT" | "IN", Partial<Record<PaymentMethod, string>>> = {
  OUT: { PIX: "pix-terceiros", WITHDRAWAL: "saques" },
  IN: { PIX: "pix-recebido", TRANSFER: "transferencia-recebida" },
};

const FALLBACK = { OUT: ["mercado", "alimentacao-fora", "compras", "outros"], IN: ["outros-ganhos", "salario", "rendimentos"] };

/**
 * Até `max` categorias, das mais prováveis para as menos: primeiro a que a forma de
 * pagamento indica (Pix enviado, Pix recebido...), depois as que você mais usa, e por fim
 * as mais comuns. Saída só recebe categoria de gasto; entrada, só de ganho.
 */
export function suggestCategories(
  tx: { amountCents: number; paymentMethod: PaymentMethod },
  frequent: { OUT: string[]; IN: string[] },
  max = 4,
): string[] {
  const direction = tx.amountCents < 0 ? "OUT" : "IN";
  const first = BY_METHOD[direction][tx.paymentMethod];
  const candidates = [...(first ? [first] : []), ...frequent[direction], ...FALLBACK[direction]];
  const allowed = candidates.filter((slug) => !ONLY_WITH[slug] || ONLY_WITH[slug] === tx.paymentMethod);
  return [...new Set(allowed)].slice(0, max);
}
