import { describe, expect, it } from "vitest";
import { addDays, todayISO } from "@/lib/datas";
import { accountSchema, balanceSchema, correctionSchema, entrySchema, importSchema, safeFileName } from "./formularios";

describe("lançamento pelo +", () => {
  const today = todayISO();
  const valid = { tipo: "gasto", valor: "2550", categoria: "mercado", data: today };

  it("aceita valor, categoria e data", () => {
    expect(entrySchema.parse(valid)).toEqual({ tipo: "gasto", valor: 2550, categoria: "mercado", data: today, descricao: undefined });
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
