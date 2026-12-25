import { describe, expect, it } from "vitest";
import { addDays, todayISO } from "@/lib/datas";
import {
  accountSchema,
  balanceSchema,
  billSchema,
  correctionSchema,
  entrySchema,
  importSchema,
  pushSubscriptionSchema,
  remindersSettingsSchema,
  safeFileName,
} from "./formularios";

describe("lançamento pelo +", () => {
  const today = todayISO();
  const valid = { tipo: "gasto", valor: "2550", categoria: "mercado", data: today };

  it("aceita valor, categoria e data", () => {
    expect(entrySchema.parse(valid)).toEqual({ tipo: "gasto", valor: 2550, categoria: "mercado", forma: "CASH", data: today, descricao: undefined });
    expect(entrySchema.parse({ ...valid, descricao: "  Feira de domingo " }).descricao).toBe("Feira de domingo");
  });

  it("recusa valor zero, negativo, quebrado ou absurdo", () => {
    for (const valor of ["0", "-100", "12.5", "abc", "", "99999999999"]) {
      expect(entrySchema.safeParse({ ...valid, valor }).success, valor).toBe(false);
    }
  });

  it("recusa data no futuro, muito antiga ou inválida", () => {
    for (const data of [addDays(today, 1), addDays(today, -6 * 366), "2026-02-30", "ontem"]) {
      expect(entrySchema.safeParse({ ...valid, data }).success, data).toBe(false);
    }
  });

  it("recusa categoria com formato estranho e descrição longa demais", () => {
    expect(entrySchema.safeParse({ ...valid, categoria: "../etc" }).success).toBe(false);
    expect(entrySchema.parse({ ...valid, forma: "PIX" }).forma).toBe("PIX");
    expect(entrySchema.safeParse({ ...valid, forma: "WITHDRAWAL" }).success).toBe(false);
    expect(entrySchema.safeParse({ ...valid, descricao: "x".repeat(121) }).success).toBe(false);
  });
});

describe("correção com um toque", () => {
  it("aceita uma categoria ou transferência", () => {
    expect(correctionSchema.parse({ id: "12", escolha: "mercado" })).toEqual({ id: 12, escolha: "mercado" });
    expect(correctionSchema.parse({ id: "12", escolha: "transferencia" }).escolha).toBe("transferencia");
    expect(correctionSchema.safeParse({ id: "0", escolha: "mercado" }).success).toBe(false);
    expect(correctionSchema.safeParse({ id: "1", escolha: "DROP TABLE" }).success).toBe(false);
  });
});

describe("contas e saldos", () => {
  it("lê o saldo inicial em reais e aceita vazio como zero", () => {
    const base = { nome: "Conta corrente", banco: "Banco Alfa", tipo: "CHECKING", dataSaldoInicial: "2026-12-01" };
    expect(accountSchema.parse({ ...base, saldoInicial: "1.234,56" }).saldoInicial).toBe(123456);
    expect(accountSchema.parse({ ...base, saldoInicial: "" }).saldoInicial).toBe(0);
    expect(accountSchema.parse({ ...base, saldoInicial: "-50" }).saldoInicial).toBe(-5000);
    expect(accountSchema.safeParse({ ...base, tipo: "BITCOIN" }).success).toBe(false);
    expect(accountSchema.safeParse({ ...base, nome: " " }).success).toBe(false);
  });

  it("saldo do banco aceita negativo e recusa texto", () => {
    expect(balanceSchema.parse({ id: "3", saldo: "-120,00" }).saldo).toBe(-12000);
    expect(balanceSchema.safeParse({ id: "3", saldo: "muito" }).success).toBe(false);
  });
});

describe("importação", () => {
  it("conta nova precisa de nome, banco e tipo (dinheiro vivo não tem extrato)", () => {
    expect(importSchema.parse({ conta: "nova", nome: "Cartão", banco: "Banco Gama", tipo: "CREDIT_CARD" })).toMatchObject({
      conta: "nova",
      inverter: "auto",
      parecidas: "0",
    });
    expect(importSchema.safeParse({ conta: "nova", nome: "Carteira", banco: "-", tipo: "CASH" }).success).toBe(false);
    expect(importSchema.parse({ conta: "existente", contaId: "4", inverter: "sim" })).toMatchObject({ contaId: 4, inverter: "sim" });
    expect(importSchema.safeParse({ conta: "existente", contaId: "x" }).success).toBe(false);
  });

  it("nome do arquivo sem pastas nem caracteres estranhos", () => {
    expect(safeFileName("C:\\Users\\eu\\Downloads\\extrato-dez.ofx")).toBe("extrato-dez.ofx");
    expect(safeFileName("../../etc/passwd")).toBe("passwd");
    expect(safeFileName("fatura\u0000.csv")).toBe("fatura.csv");
    expect(safeFileName("")).toBe("extrato");
  });
});

describe("contas a pagar", () => {
  const today = todayISO();
  const valid = { nome: "Conta de luz", valor: "168,40", vencimento: addDays(today, 3), repete: "on", avisar: "1" };

  it("aceita o cadastro rápido e converte valor, caixinhas e aviso", () => {
    expect(billSchema.parse(valid)).toEqual({
      nome: "Conta de luz",
      valor: 16_840,
      vencimento: addDays(today, 3),
      repete: true,
      avisar: 1,
      fatura: false,
    });
    expect(billSchema.parse({ ...valid, repete: undefined, avisar: "nao", fatura: "on" })).toMatchObject({
      repete: false,
      avisar: "nao",
      fatura: true,
    });
  });

  it("recusa valor zero, data inválida ou fora do alcance e aviso estranho", () => {
    expect(billSchema.safeParse({ ...valid, valor: "0" }).success).toBe(false);
    expect(billSchema.safeParse({ ...valid, valor: "abc" }).success).toBe(false);
    expect(billSchema.safeParse({ ...valid, vencimento: "2026-02-30" }).success).toBe(false);
    expect(billSchema.safeParse({ ...valid, vencimento: addDays(today, 5 * 366) }).success).toBe(false);
    expect(billSchema.safeParse({ ...valid, avisar: "40" }).success).toBe(false);
    expect(billSchema.safeParse({ ...valid, avisar: "-1" }).success).toBe(false);
    expect(billSchema.safeParse({ ...valid, nome: "  " }).success).toBe(false);
  });

  it("confere a hora e os dias dos lembretes", () => {
    expect(remindersSettingsSchema.parse({ hora: "8", diasAntes: "2" })).toEqual({ hora: 8, diasAntes: 2 });
    expect(remindersSettingsSchema.safeParse({ hora: "3", diasAntes: "1" }).success).toBe(false);
    expect(remindersSettingsSchema.safeParse({ hora: "23", diasAntes: "1" }).success).toBe(false);
    expect(remindersSettingsSchema.safeParse({ hora: "8", diasAntes: "30" }).success).toBe(false);
  });
});

describe("aparelho para as notificações", () => {
  const device = {
    endpoint: "https://fcm.googleapis.com/fcm/send/abc123",
    keys: { p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM", auth: "tBHItJI5svbpez7KI4CCXg" },
    expirationTime: null,
  };

  it("aceita o que o navegador entrega", () => {
    expect(pushSubscriptionSchema.safeParse(device).success).toBe(true);
  });

  it("recusa endereço sem https, chaves com caracteres estranhos ou grandes demais", () => {
    expect(pushSubscriptionSchema.safeParse({ ...device, endpoint: "http://exemplo.com/push" }).success).toBe(false);
    expect(pushSubscriptionSchema.safeParse({ ...device, endpoint: "javascript:alert(1)" }).success).toBe(false);
    expect(pushSubscriptionSchema.safeParse({ ...device, keys: { ...device.keys, auth: "<script>" } }).success).toBe(false);
    expect(pushSubscriptionSchema.safeParse({ ...device, keys: { ...device.keys, p256dh: "A".repeat(500) } }).success).toBe(false);
    expect(pushSubscriptionSchema.safeParse({ ...device, endpoint: `https://x.com/${"a".repeat(1200)}` }).success).toBe(false);
  });
});

