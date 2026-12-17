import { describe, expect, it } from "vitest";
import { sideOf, summarize, totalsBy, type SummaryTransaction } from "./resumo";

const tx = (amountCents: number, categoryKind: SummaryTransaction["categoryKind"], isTransfer = false) => ({
  amountCents,
  categoryKind,
  isTransfer,
});

describe("regras de soma do mês", () => {
  it("transferência entre minhas contas não é ganho nem gasto", () => {
    expect(sideOf(tx(-30000, null, true))).toBeNull();
    expect(sideOf(tx(30000, null, true))).toBeNull();
    const summary = summarize([tx(520000, "INCOME"), tx(-30000, null, true), tx(30000, null, true)]);
    expect(summary).toEqual({ incomeCents: 520000, expenseCents: 0, balanceCents: 520000 });
  });

  it("estorno numa categoria de gasto diminui o gasto, não vira ganho", () => {
    const summary = summarize([tx(-10000, "EXPENSE"), tx(2500, "EXPENSE")]);
    expect(summary).toEqual({ incomeCents: 0, expenseCents: 7500, balanceCents: -7500 });
  });

  it("sem categoria: decide pelo sinal", () => {
    expect(sideOf(tx(-4500, null))).toBe("expense");
    expect(sideOf(tx(4500, null))).toBe("income");
  });

  it("calcula sobrou ou faltou", () => {
    expect(summarize([tx(300000, "INCOME"), tx(-350000, "EXPENSE")]).balanceCents).toBe(-50000);
    expect(summarize([])).toEqual({ incomeCents: 0, expenseCents: 0, balanceCents: 0 });
  });

  it("agrupa por chave, do maior para o menor, sem grupos zerados", () => {
    const rows = [
      { ...tx(-5000, "EXPENSE"), key: "mercado" },
      { ...tx(-20000, "EXPENSE"), key: "moradia" },
      { ...tx(-3000, "EXPENSE"), key: "mercado" },
      { ...tx(-1000, "EXPENSE"), key: "lazer" },
      { ...tx(1000, "EXPENSE"), key: "lazer" }, // estorno total
      { ...tx(9000, "INCOME"), key: "salario" },
      { ...tx(-7000, null, true), key: "transferencia" },
    ];
    expect(totalsBy(rows, "expense", (r) => r.key)).toEqual([
      { key: "moradia", totalCents: 20000, count: 1 },
      { key: "mercado", totalCents: 8000, count: 2 },
    ]);
    expect(totalsBy(rows, "income", (r) => r.key)).toEqual([{ key: "salario", totalCents: 9000, count: 1 }]);
  });
});
