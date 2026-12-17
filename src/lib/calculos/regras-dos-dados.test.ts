// Regras dos dados do briefing, testadas de ponta a ponta: da descrição do extrato
// até o "entrou" e "saiu" do mês.
import { describe, expect, it } from "vitest";
import type { AccountType } from "@/generated/prisma/enums";
import { categorize, detectPaymentMethod, parseInstallment } from "@/lib/categorizacao/classificar";
import { deriveInitialBalance, reconcile } from "./conciliacao";
import { allocateCash, CASH_WINDOW_DAYS, effectiveAmount } from "./dinheiro-vivo";
import { summarize, totalsBy } from "./resumo";
import { findCounterpart, findTransferPairs, type PairCandidate } from "./transferencias";

const EXPENSE_SLUGS = new Set(["moradia", "mercado", "alimentacao-fora", "transporte", "saude", "educacao", "lazer",
  "assinaturas", "compras", "dividas-juros", "pix-terceiros", "saques", "outros"]);

/** Simula a importação: classifica e devolve no formato das somas. */
function imported(description: string, amountCents: number, accountType: AccountType = "CHECKING") {
  const paymentMethod = detectPaymentMethod({ description, amountCents, accountType });
  const result = categorize({ description, amountCents, accountType, paymentMethod });
  const kind = result.categorySlug === null ? null : EXPENSE_SLUGS.has(result.categorySlug) ? "EXPENSE" : "INCOME";
  return { amountCents, isTransfer: result.isTransfer, categoryKind: kind, slug: result.categorySlug } as const;
}

describe("fatura do cartão não conta em dobro", () => {
  it("as compras contam; o pagamento da fatura (nas duas pontas) não", () => {
    const month = [
      imported("IFOOD *RESTAURANTE", -4500, "CREDIT_CARD"),
      imported("SUPERMERCADO BOM PRECO", -25500, "CREDIT_CARD"),
      imported("PAGAMENTO FATURA CARTAO BETA", -30000, "CHECKING"),
      imported("PAGAMENTO RECEBIDO OBRIGADO", 30000, "CREDIT_CARD"),
      imported("SALARIO EMPRESA EXEMPLO", 520000, "CHECKING"),
    ];
    expect(summarize(month)).toEqual({ incomeCents: 520000, expenseCents: 30000, balanceCents: 490000 });
  });
});

describe("compras parceladas", () => {
  it("cada mês conta só a parcela dele", () => {
    const november = [imported("CELULAR NOVO PARC 02/10", -18990, "CREDIT_CARD")];
    const december = [imported("CELULAR NOVO PARC 03/10", -18990, "CREDIT_CARD")];
    expect(summarize(november).expenseCents).toBe(18990);
    expect(summarize(december).expenseCents).toBe(18990);
    expect(parseInstallment("CELULAR NOVO PARC 03/10", "CREDIT_CARD")).toEqual({ number: 3, total: 10 });
  });
});

describe("transferências entre minhas contas", () => {
  it("guardar na poupança não é gasto, e o rendimento é ganho", () => {
    const month = [
      imported("TRANSF PARA POUPANCA", -30000, "CHECKING"),
      imported("TRANSF DA CONTA CORRENTE", 30000, "SAVINGS"),
      imported("RENDIMENTO POUPANCA", 2100, "SAVINGS"),
    ];
    expect(summarize(month)).toEqual({ incomeCents: 2100, expenseCents: 0, balanceCents: 2100 });
  });

  const candidate = (over: Partial<PairCandidate>): PairCandidate => ({
    id: 1,
    accountId: 1,
    date: "2026-12-10",
    amountCents: -10000,
    description: "",
    paymentMethod: "PIX",
    isTransfer: false,
    categoryLocked: false,
    transferPeerId: null,
    ...over,
  });

  it("liga as pontas quando as duas já são transferência", () => {
    const pairs = findTransferPairs([
      candidate({ id: 1, accountId: 1, amountCents: -30000, isTransfer: true, paymentMethod: "OTHER" }),
      candidate({ id: 2, accountId: 2, amountCents: 30000, isTransfer: true, date: "2026-12-12", paymentMethod: "TRANSFER" }),
    ]);
    expect(pairs).toEqual([{ outId: 1, inId: 2 }]);
  });

  it("Pix seu para você mesmo em outro banco: mesmo valor e mesmo nome", () => {
    const pairs = findTransferPairs([
      candidate({ id: 1, accountId: 1, amountCents: -100000, description: "PIX ENVIADO ANA B LIMA" }),
      candidate({ id: 2, accountId: 2, amountCents: 100000, description: "PIX RECEBIDO ANA BEATRIZ LIMA" }),
    ]);
    expect(pairs).toEqual([{ outId: 1, inId: 2 }]);
  });

  it("não junta Pix de pessoas diferentes só porque o valor é igual", () => {
    const pairs = findTransferPairs([
      candidate({ id: 1, accountId: 1, amountCents: -5000, description: "PIX ENVIADO JOAO SANTOS" }),
      candidate({ id: 2, accountId: 2, amountCents: 5000, description: "PIX RECEBIDO MARIA SOUZA" }),
      candidate({ id: 3, accountId: 1, amountCents: 5000, isTransfer: true, description: "MESMA CONTA" }),
    ]);
    expect(pairs).toEqual([]);
  });

  it("não liga pontas longe no tempo nem já ligadas", () => {
    const pairs = findTransferPairs([
      candidate({ id: 1, accountId: 1, amountCents: -30000, isTransfer: true }),
      candidate({ id: 2, accountId: 2, amountCents: 30000, isTransfer: true, date: "2026-12-20" }),
      candidate({ id: 3, accountId: 2, amountCents: 30000, isTransfer: true, transferPeerId: 9 }),
    ]);
    expect(pairs).toEqual([]);
  });

  it("quando você marca uma como transferência, acha a outra ponta mais próxima", () => {
    const target = candidate({ id: 1, accountId: 1, amountCents: -20000, isTransfer: true, categoryLocked: true });
    const counterpart = findCounterpart(target, [
      target,
      candidate({ id: 2, accountId: 2, amountCents: 20000, date: "2026-12-13" }),
      candidate({ id: 3, accountId: 3, amountCents: 20000, date: "2026-12-11" }),
      candidate({ id: 4, accountId: 2, amountCents: 20000, categoryLocked: true }),
    ]);
    expect(counterpart?.id).toBe(3);
  });
});

describe("saque e gasto em dinheiro não contam duas vezes", () => {
  const withdrawal = { id: 10, date: "2026-12-09", amountCents: 20000 };

  it("o gasto lançado pelo + sai de dentro do saque", () => {
    const covered = allocateCash(
      [withdrawal],
      [
        { id: 1, date: "2026-12-10", amountCents: 5000 },
        { id: 2, date: "2026-12-12", amountCents: 1500 },
      ],
    );
    expect(covered.get(10)).toBe(6500);

    const month = [
      { amountCents: effectiveAmount({ id: 10, amountCents: -20000 }, covered), isTransfer: false, categoryKind: "EXPENSE" as const, slug: "saques" },
      { amountCents: -5000, isTransfer: false, categoryKind: "EXPENSE" as const, slug: "mercado" },
      { amountCents: -1500, isTransfer: false, categoryKind: "EXPENSE" as const, slug: "transporte" },
    ];
    // Saiu do banco R$ 200, e o total de gastos continua R$ 200.
    expect(summarize(month).expenseCents).toBe(20000);
    expect(totalsBy(month, "expense", (tx) => tx.slug)).toEqual([
      { key: "saques", totalCents: 13500, count: 1 },
      { key: "mercado", totalCents: 5000, count: 1 },
      { key: "transporte", totalCents: 1500, count: 1 },
    ]);
  });

  it("gasto maior que o saque: o que passa conta como gasto a mais (dinheiro que já estava na carteira)", () => {
    const covered = allocateCash([withdrawal], [{ id: 1, date: "2026-12-10", amountCents: 25000 }]);
    expect(covered.get(10)).toBe(20000);
  });

  it("usa o saque mais antigo primeiro e nunca um saque feito depois do gasto", () => {
    const covered = allocateCash(
      [
        { id: 11, date: "2026-12-01", amountCents: 3000 },
        { id: 12, date: "2026-12-05", amountCents: 10000 },
        { id: 13, date: "2026-12-20", amountCents: 10000 },
      ],
      [{ id: 1, date: "2026-12-06", amountCents: 5000 }],
    );
    expect(Object.fromEntries(covered)).toEqual({ 11: 3000, 12: 2000 });
  });

  it(`saque com mais de ${CASH_WINDOW_DAYS} dias não explica gasto novo`, () => {
    const covered = allocateCash([{ id: 11, date: "2026-09-01", amountCents: 10000 }], [{ id: 1, date: "2026-12-06", amountCents: 5000 }]);
    expect(covered.size).toBe(0);
  });
});

describe("conferência de saldo", () => {
  const account = {
    initialBalanceCents: 100000,
    initialBalanceDate: "2026-12-01",
    transactions: [
      { date: "2026-11-30", amountCents: -99999 }, // antes do saldo inicial: não entra
      { date: "2026-12-05", amountCents: 520000 },
      { date: "2026-12-06", amountCents: -140000 },
      { date: "2026-12-20", amountCents: -5000 }, // depois do saldo do banco
    ],
  };

  it("saldo inicial + entradas − saídas = saldo do banco: confere", () => {
    const result = reconcile({ ...account, reportedBalanceCents: 480000, reportedBalanceDate: "2026-12-16" });
    expect(result).toMatchObject({
      status: "confere",
      initialCents: 100000,
      inflowCents: 520000,
      outflowCents: 140000,
      computedCents: 480000,
      differenceCents: 0,
      currentCents: 475000,
    });
  });

  it("avisa quando não bate e mostra a diferença", () => {
    const result = reconcile({ ...account, reportedBalanceCents: 470000, reportedBalanceDate: "2026-12-16" });
    expect(result).toMatchObject({ status: "nao-confere", differenceCents: 10000 });
  });

  it("sem saldo do banco, só mostra o calculado", () => {
    const result = reconcile({ ...account, reportedBalanceCents: null, reportedBalanceDate: null });
    expect(result).toMatchObject({ status: "sem-saldo", currentCents: 475000 });
  });

  it("na primeira importação, o saldo inicial sai do próprio extrato", () => {
    const rows = [
      { date: "2026-12-03", amountCents: -4590 },
      { date: "2026-12-05", amountCents: 520000 },
      { date: "2026-12-09", amountCents: -20000 },
    ];
    const initial = deriveInitialBalance({ cents: 123456, date: "2026-12-16" }, rows);
    expect(initial).toEqual({ initialBalanceCents: 123456 - 495410, initialBalanceDate: "2026-12-03" });
    const check = reconcile({ ...initial!, reportedBalanceCents: 123456, reportedBalanceDate: "2026-12-16", transactions: rows });
    expect(check.status).toBe("confere");
  });
});
