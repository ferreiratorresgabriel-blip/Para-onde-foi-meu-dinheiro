// Conferência de saldo: saldo inicial + entradas − saídas tem que dar o saldo que o banco
// mostra. Se não der, falta importar algum período (ou entrou algo em dobro).
import type { ISODate } from "@/lib/datas";

export type ReconcileInput = {
  initialBalanceCents: number;
  initialBalanceDate: ISODate;
  reportedBalanceCents: number | null;
  reportedBalanceDate: ISODate | null;
  transactions: { date: ISODate; amountCents: number }[];
};

export type Reconciliation = {
  /** "sem-saldo": o banco ainda não informou o saldo (ou você não digitou). */
  status: "sem-saldo" | "confere" | "nao-confere";
  /** Saldo de agora, pelas movimentações: inicial + tudo que entrou − tudo que saiu. */
  currentCents: number;
  /** As parcelas da conta, até a data do saldo do banco (ou até agora). */
  initialCents: number;
  inflowCents: number;
  outflowCents: number;
  computedCents: number;
  reportedCents: number | null;
  /** Calculado − banco. Positivo: o app acha que você tem mais do que tem. */
  differenceCents: number;
  asOf: ISODate | null;
};

export function reconcile(input: ReconcileInput): Reconciliation {
  const relevant = input.transactions.filter((tx) => tx.date >= input.initialBalanceDate);
  const currentCents = input.initialBalanceCents + relevant.reduce((sum, tx) => sum + tx.amountCents, 0);
  const asOf = input.reportedBalanceDate;
  const counted = asOf ? relevant.filter((tx) => tx.date <= asOf) : relevant;

  let inflowCents = 0;
  let outflowCents = 0;
  for (const tx of counted) {
    if (tx.amountCents > 0) inflowCents += tx.amountCents;
    else outflowCents -= tx.amountCents;
  }
  const computedCents = input.initialBalanceCents + inflowCents - outflowCents;

  if (input.reportedBalanceCents === null || !asOf) {
    return {
      status: "sem-saldo",
      currentCents,
      initialCents: input.initialBalanceCents,
      inflowCents,
      outflowCents,
      computedCents,
      reportedCents: null,
      differenceCents: 0,
      asOf: null,
    };
  }

  const differenceCents = computedCents - input.reportedBalanceCents;
  return {
    status: differenceCents === 0 ? "confere" : "nao-confere",
    currentCents,
    initialCents: input.initialBalanceCents,
    inflowCents,
    outflowCents,
    computedCents,
    reportedCents: input.reportedBalanceCents,
    differenceCents,
    asOf,
  };
}

/**
 * Na primeira importação de uma conta, o saldo inicial sai do próprio extrato:
 * saldo final do banco − tudo que aconteceu até aquela data.
 */
export function deriveInitialBalance(
  balance: { cents: number; date: ISODate },
  rows: { date: ISODate; amountCents: number }[],
): { initialBalanceCents: number; initialBalanceDate: ISODate } | null {
  if (rows.length === 0) return null;
  const firstDate = rows.reduce((min, row) => (row.date < min ? row.date : min), rows[0].date);
  const moved = rows.filter((row) => row.date <= balance.date).reduce((sum, row) => sum + row.amountCents, 0);
  return { initialBalanceCents: balance.cents - moved, initialBalanceDate: firstDate };
}
