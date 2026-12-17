import { describe, expect, it } from "vitest";
import { classifyHint, connectionSituation, lastSyncText, localDateOf, paymentMethodOf } from "./mapear";

describe("datas", () => {
  it("dia sem hora (ou meia-noite UTC) vale o dia escrito", () => {
    expect(localDateOf("2026-12-15")).toBe("2026-12-15");
    expect(localDateOf("2026-12-15T00:00:00.000Z")).toBe("2026-12-15");
    expect(localDateOf("2026-12-15T00:00:00Z")).toBe("2026-12-15");
  });

  it("com hora, vale o dia em Brasília", () => {
    expect(localDateOf("2026-12-16T01:30:00.000Z")).toBe("2026-12-15");
    expect(localDateOf("2026-12-15T14:00:00-03:00")).toBe("2026-12-15");
  });

  it("data inválida", () => {
    expect(localDateOf("ontem")).toBeNull();
  });
});

describe("forma de pagamento", () => {
  it("usa a primeira pista conhecida", () => {
    expect(paymentMethodOf(["PIX"])).toBe("PIX");
    expect(paymentMethodOf([null, "ted"])).toBe("TRANSFER");
    expect(paymentMethodOf([undefined, "CONVENIO_ARRECADACAO"])).toBe("BOLETO");
    expect(paymentMethodOf(["SAQUE"])).toBe("WITHDRAWAL");
    expect(paymentMethodOf(["OUTRO", null])).toBeNull();
  });
});

describe("categoria sugerida pelo agregador", () => {
  const gasto = (hint: string) => classifyHint(hint, -1000);
  const ganho = (hint: string) => classifyHint(hint, 1000);
  const categoria = (slug: string) => ({ categorySlug: slug, isTransfer: false });
  const transferencia = { categorySlug: null, isTransfer: true };

  it.each([
    ["Groceries", "mercado"],
    ["Gas stations", "transporte"],
    ["Gas", "moradia"],
    ["Bus tickets", "transporte"],
    ["Tickets", "lazer"],
    ["Vehicle insurance", "transporte"],
    ["Vehicle ownership taxes and fees", "transporte"],
    ["Health insurance", "saude"],
    ["Life insurance", "outros"],
    ["Wire transfer fees and ATM fees", "dividas-juros"],
    ["Taxes on investments", "dividas-juros"],
    ["Real estate financing", "dividas-juros"],
    ["Taxi and ride-hailing", "transporte"],
    ["Eating out", "alimentacao-fora"],
    ["Video streaming", "assinaturas"],
    ["Online courses", "educacao"],
    ["Pet supplies and vet", "compras"],
    ["Income taxes", "outros"],
  ])("gasto %s -> %s", (hint, slug) => {
    expect(gasto(hint)).toEqual(categoria(slug));
  });

  it("transferências entre minhas contas, pagamento de fatura e investimentos não são gasto", () => {
    expect(gasto("Same person transfer - PIX")).toEqual(transferencia);
    expect(gasto("Credit card payment")).toEqual(transferencia);
    expect(gasto("Automatic investment")).toEqual(transferencia);
    expect(ganho("Investments")).toEqual(transferencia);
  });

  it("transferência para outra pessoa e o que não se sabe: sem palpite", () => {
    expect(gasto("Third party transfer - PIX")).toBeNull();
    expect(gasto("Transfers")).toBeNull();
    expect(gasto("Other")).toBeNull();
    expect(classifyHint(null, -1)).toBeNull();
  });

  it("ganhos", () => {
    expect(ganho("Salary")).toEqual(categoria("salario"));
    expect(ganho("Proceeds interests and dividends")).toEqual(categoria("rendimentos"));
    expect(ganho("Retirement")).toEqual(categoria("outros-ganhos"));
    expect(ganho("Transfer - PIX")).toBeNull();
    expect(ganho("Loans")).toBeNull();
  });
});

describe("situação da conexão", () => {
  const now = new Date("2026-12-17T12:00:00Z");
  const base = { status: "UPDATED", executionStatus: "SUCCESS", consentExpiresAt: null, now };

  it("tudo certo", () => {
    expect(connectionSituation(base)).toEqual({ tone: "ok", text: "Conectado", needsReconnect: false, blocked: false });
  });

  it("buscando dados", () => {
    expect(connectionSituation({ ...base, status: "UPDATING" })).toMatchObject({ tone: "atualizando", needsReconnect: false });
  });

  it("senha trocada ou autorização vencida: reconectar", () => {
    expect(connectionSituation({ ...base, status: "LOGIN_ERROR" })).toMatchObject({ tone: "erro", needsReconnect: true, blocked: true });
    expect(connectionSituation({ ...base, consentExpiresAt: new Date("2026-12-01T00:00:00Z") })).toMatchObject({
      tone: "erro",
      needsReconnect: true,
    });
    expect(connectionSituation({ ...base, status: "WAITING_USER_INPUT" })).toMatchObject({ tone: "atencao", needsReconnect: true });
  });

  it("banco fora do ar: o app tenta de novo sozinho", () => {
    expect(connectionSituation({ ...base, status: "OUTDATED", executionStatus: "SITE_NOT_AVAILABLE" })).toMatchObject({
      tone: "atencao",
      needsReconnect: false,
      blocked: false,
    });
    expect(connectionSituation({ ...base, status: "OUTDATED", executionStatus: "ACCOUNT_LOCKED" })).toMatchObject({
      tone: "erro",
      needsReconnect: true,
      blocked: true,
    });
  });

  it("autorização perto de vencer: avisa, mas continua atualizando", () => {
    const situation = connectionSituation({ ...base, consentExpiresAt: new Date("2026-12-27T12:00:00Z") });
    expect(situation.tone).toBe("atencao");
    expect(situation.needsReconnect).toBe(true);
    expect(situation.blocked).toBe(false);
    expect(situation.text).toContain("27 de dez");
    expect(connectionSituation({ ...base, consentExpiresAt: new Date("2027-06-01T00:00:00Z") }).tone).toBe("ok");
  });
});

describe("última atualização", () => {
  const now = new Date("2026-12-17T15:00:00Z");
  it("hoje, ontem ou a data", () => {
    expect(lastSyncText(null, now)).toBe("Ainda não trouxe movimentações");
    expect(lastSyncText(new Date("2026-12-17T12:05:00Z"), now)).toBe("Atualizado hoje às 9h05");
    expect(lastSyncText(new Date("2026-12-17T01:10:00Z"), now)).toBe("Atualizado ontem às 22h10");
    expect(lastSyncText(new Date("2026-12-15T12:05:00Z"), now)).toBe("Atualizado em 15 de dez. às 9h05");
  });
});
