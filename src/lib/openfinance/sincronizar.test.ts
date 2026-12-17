import { describe, expect, it } from "vitest";
import {
  classifyProviderTransaction,
  nextSyncStep,
  planSync,
  stillUpdating,
  syncStart,
  type LocalTransaction,
} from "./sincronizar";
import type { ProviderTransaction } from "./tipos";

function tx(id: string, date: string, amountCents: number, extra: Partial<ProviderTransaction> = {}): ProviderTransaction {
  return {
    id,
    date,
    amountCents,
    description: `Movimentação ${id}`,
    pending: false,
    paymentMethod: null,
    categoryHint: null,
    installment: null,
    ...extra,
  };
}

const local = (externalId: string | null, date: string, amountCents: number): LocalTransaction => ({ externalId, date, amountCents });
const ids = (list: ProviderTransaction[]) => list.map((t) => t.id);

describe("período de busca", () => {
  it("primeira vez: um ano; depois: desde 30 dias antes da última", () => {
    expect(syncStart({ today: "2026-12-17", lastSyncDay: null, alreadySynced: false })).toBe("2025-12-17");
    expect(syncStart({ today: "2026-12-17", lastSyncDay: "2026-12-17", alreadySynced: false })).toBe("2025-12-17");
    expect(syncStart({ today: "2026-12-17", lastSyncDay: "2026-12-16", alreadySynced: true })).toBe("2026-11-16");
  });
});

describe("o que entra", () => {
  it("tudo novo entra, em ordem de data", () => {
    const plan = planSync({ transactions: [tx("b", "2026-12-02", -100), tx("a", "2026-12-01", -50)], local: [], coveredUntil: null });
    expect(ids(plan.toInsert)).toEqual(["a", "b"]);
  });

  it("pendentes ficam para depois", () => {
    const plan = planSync({ transactions: [tx("a", "2026-12-01", -50, { pending: true })], local: [], coveredUntil: null });
    expect(plan).toMatchObject({ toInsert: [], pending: 1 });
  });

  it("dias cobertos por extrato importado ficam com o extrato", () => {
    const plan = planSync({
      transactions: [tx("a", "2026-12-10", -50), tx("b", "2026-12-11", -60)],
      local: [],
      coveredUntil: "2026-12-10",
    });
    expect(ids(plan.toInsert)).toEqual(["b"]);
    expect(plan.covered).toBe(1);
  });

  it("o que já veio (mesmo identificador) não entra de novo", () => {
    const plan = planSync({ transactions: [tx("a", "2026-12-01", -50)], local: [local("a", "2026-12-01", -50)], coveredUntil: null });
    expect(plan).toMatchObject({ toInsert: [], duplicates: 1, matched: 0 });
  });

  it("lançada à mão com a mesma data e valor: não conta em dobro", () => {
    const plan = planSync({ transactions: [tx("a", "2026-12-01", -1250)], local: [local(null, "2026-12-01", -1250)], coveredUntil: null });
    expect(plan).toMatchObject({ toInsert: [], matched: 1 });
  });

  it("cada uma do app segura só uma do banco: dois cafés no banco, um à mão = entra um", () => {
    const plan = planSync({
      transactions: [tx("c2", "2026-12-01", -800), tx("c1", "2026-12-01", -800)],
      local: [local(null, "2026-12-01", -800)],
      coveredUntil: null,
    });
    expect(ids(plan.toInsert)).toEqual(["c2"]);
    expect(plan.matched).toBe(1);
  });

  it("o resultado é o mesmo na sincronização seguinte", () => {
    const transactions = [tx("c2", "2026-12-01", -800), tx("c1", "2026-12-01", -800)];
    const first = planSync({ transactions, local: [local(null, "2026-12-01", -800)], coveredUntil: null });
    const second = planSync({
      transactions: [...transactions].reverse(),
      local: [local(null, "2026-12-01", -800), ...first.toInsert.map((t) => local(t.id, t.date, t.amountCents))],
      coveredUntil: null,
    });
    expect(second).toMatchObject({ toInsert: [], duplicates: 1, matched: 1 });
  });

  it("uma do app que já tem o identificador de outra da resposta não segura nada", () => {
    const plan = planSync({
      transactions: [tx("a", "2026-12-01", -500), tx("b", "2026-12-01", -500)],
      local: [local("a", "2026-12-01", -500)],
      coveredUntil: null,
    });
    expect(ids(plan.toInsert)).toEqual(["b"]);
  });

  it("conexão antiga do mesmo banco (outros identificadores): reconhece por data e valor", () => {
    const plan = planSync({
      transactions: [tx("novo-1", "2026-12-01", -500), tx("novo-2", "2026-12-03", 9000)],
      local: [local("velho-1", "2026-12-01", -500), local("velho-2", "2026-12-03", 9000)],
      coveredUntil: null,
    });
    expect(plan).toMatchObject({ toInsert: [], matched: 2 });
  });

  it("mesma movimentação repetida na resposta entra uma vez", () => {
    const plan = planSync({ transactions: [tx("a", "2026-12-01", -50), tx("a", "2026-12-01", -50)], local: [], coveredUntil: null });
    expect(ids(plan.toInsert)).toEqual(["a"]);
  });
});

describe("agendador", () => {
  const now = new Date("2026-12-17T12:00:00Z");
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000);
  const base = { now, intervalHours: 3, requestedAt: hoursAgo(1), awaitingUpdate: false, blocked: false };

  it("a cada 3 horas pede dados novos", () => {
    expect(nextSyncStep({ ...base, requestedAt: null })).toBe("pedir");
    expect(nextSyncStep({ ...base, requestedAt: hoursAgo(3) })).toBe("pedir");
    expect(nextSyncStep(base)).toBe("nada");
  });

  it("depois de pedir, acompanha até trazer", () => {
    expect(nextSyncStep({ ...base, awaitingUpdate: true })).toBe("acompanhar");
  });

  it("conexão que precisa da pessoa: só confere, sem pedir dados", () => {
    expect(nextSyncStep({ ...base, requestedAt: hoursAgo(4), blocked: true })).toBe("conferir");
    expect(nextSyncStep({ ...base, blocked: true })).toBe("nada");
  });

  it("espera o banco terminar por até 1 hora", () => {
    expect(stillUpdating({ status: "UPDATING", requestedAt: hoursAgo(0.5), now })).toBe(true);
    expect(stillUpdating({ status: "MERGING", requestedAt: hoursAgo(0.5), now })).toBe(true);
    expect(stillUpdating({ status: "UPDATING", requestedAt: hoursAgo(1.1), now })).toBe(false);
    expect(stillUpdating({ status: "UPDATED", requestedAt: hoursAgo(0.1), now })).toBe(false);
  });
});

describe("categoria de cada movimentação do banco", () => {
  const classify = (t: ProviderTransaction, type: "CHECKING" | "CREDIT_CARD" = "CHECKING") => classifyProviderTransaction(t, type, []);

  it("o app reconhece pela descrição: a sugestão do agregador não manda", () => {
    const result = classify(tx("a", "2026-12-01", -9000, { description: "SUPERMERCADO BOM PRECO", categoryHint: "Electronics" }));
    expect(result).toMatchObject({ categorySlug: "mercado", isTransfer: false });
  });

  it("sem palpite do app, vale a sugestão do agregador", () => {
    const result = classify(tx("a", "2026-12-01", -4000, { description: "XPTO 123", categoryHint: "Gas stations" }));
    expect(result).toMatchObject({ categorySlug: "transporte", paymentMethod: "OTHER" });
  });

  it("transferência entre minhas contas pela sugestão do agregador", () => {
    const result = classify(tx("a", "2026-12-01", -50000, { description: "XPTO 123", categoryHint: "Same person transfer - TED" }));
    expect(result).toMatchObject({ categorySlug: null, isTransfer: true });
  });

  it("forma de pagamento do banco vale na conta; no cartão, vale a do app", () => {
    const pix = classify(tx("a", "2026-12-01", -2500, { description: "MARIA SOUZA", paymentMethod: "PIX" }));
    expect(pix).toMatchObject({ paymentMethod: "PIX", categorySlug: "pix-terceiros" });
    const card = classify(tx("b", "2026-12-01", -2500, { description: "LOJA", paymentMethod: "PIX" }), "CREDIT_CARD");
    expect(card.paymentMethod).toBe("CREDIT");
  });

  it("no cartão, entrada sem cara de pagamento: se o banco diz que é o pagamento da fatura, é transferência", () => {
    const pagamento = classify(tx("a", "2026-12-05", 120000, { description: "RECEBIMENTO", categoryHint: "Credit card payment" }), "CREDIT_CARD");
    expect(pagamento).toMatchObject({ isTransfer: true, categorySlug: null, needsRefundOrigin: false });
    const estorno = classify(tx("b", "2026-12-05", 5000, { description: "CREDITO XPTO 99", categoryHint: "Shopping" }), "CREDIT_CARD");
    expect(estorno).toMatchObject({ isTransfer: false, needsRefundOrigin: true });
  });

  it("parcela: do banco, ou lida da descrição", () => {
    expect(classify(tx("a", "2026-12-01", -100, { installment: { number: 2, total: 5 } }), "CREDIT_CARD").installment).toEqual({ number: 2, total: 5 });
    expect(classify(tx("b", "2026-12-01", -100, { description: "LOJA PARC 03/10" }), "CREDIT_CARD").installment).toEqual({ number: 3, total: 10 });
  });
});
