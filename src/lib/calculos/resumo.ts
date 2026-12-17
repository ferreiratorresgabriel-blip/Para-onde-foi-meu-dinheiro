// Regras básicas de soma do mês. Todas as telas usam estas funções,
// para que "entrou" e "saiu" signifiquem sempre a mesma coisa.

export type CategoryKindValue = "EXPENSE" | "INCOME";

export type SummaryTransaction = {
  amountCents: number;
  isTransfer: boolean;
  /** Tipo da categoria; null quando está "Sem categoria". */
  categoryKind: CategoryKindValue | null;
};

export type Side = "expense" | "income";

/**
 * Diz se a transação é gasto ou ganho.
 * - Transferência entre minhas contas: não é nenhum dos dois (null).
 * - Com categoria: o tipo da categoria manda. Assim um estorno (valor positivo
 *   numa categoria de gasto) diminui o gasto em vez de virar "ganho".
 * - Sem categoria: decide pelo sinal (saiu = gasto, entrou = ganho).
 */
export function sideOf(tx: SummaryTransaction): Side | null {
  if (tx.isTransfer) return null;
  if (tx.categoryKind === "EXPENSE") return "expense";
  if (tx.categoryKind === "INCOME") return "income";
  return tx.amountCents < 0 ? "expense" : "income";
}

/** Valor que a transação soma no seu lado (gasto positivo = dinheiro que saiu). */
export function sideAmount(tx: SummaryTransaction): number {
  const side = sideOf(tx);
  if (side === "expense") return -tx.amountCents;
  if (side === "income") return tx.amountCents;
  return 0;
}

export type MonthSummary = {
  incomeCents: number;
  expenseCents: number;
  /** Entrou − saiu. Positivo = sobrou; negativo = faltou. */
  balanceCents: number;
};

export function summarize(transactions: SummaryTransaction[]): MonthSummary {
  let incomeCents = 0;
  let expenseCents = 0;
  for (const tx of transactions) {
    const side = sideOf(tx);
    if (side === "income") incomeCents += tx.amountCents;
    else if (side === "expense") expenseCents += -tx.amountCents;
  }
  return { incomeCents, expenseCents, balanceCents: incomeCents - expenseCents };
}

export type GroupTotal<K> = { key: K; totalCents: number; count: number };

/**
 * Soma um lado (gasto ou ganho) agrupando por uma chave (categoria, forma de pagamento...).
 * Devolve do maior para o menor e descarta grupos que somam zero ou menos.
 */
export function totalsBy<T extends SummaryTransaction, K>(
  transactions: T[],
  side: Side,
  keyOf: (tx: T) => K,
): GroupTotal<K>[] {
  const groups = new Map<K, GroupTotal<K>>();
  for (const tx of transactions) {
    if (sideOf(tx) !== side) continue;
    const key = keyOf(tx);
    const group = groups.get(key) ?? { key, totalCents: 0, count: 0 };
    group.totalCents += sideAmount(tx);
    group.count += 1;
    groups.set(key, group);
  }
  return [...groups.values()].filter((g) => g.totalCents > 0).sort((a, b) => b.totalCents - a.totalCents);
}
