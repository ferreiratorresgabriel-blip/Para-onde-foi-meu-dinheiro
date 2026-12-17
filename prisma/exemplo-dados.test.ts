import { describe, expect, it } from "vitest";
import { allocateCash } from "../src/lib/calculos/dinheiro-vivo";
import { billStatus } from "../src/lib/contas/status";
import { generateDemoData } from "./exemplo-dados";

const today = "2026-12-17";
const data = generateDemoData(today);

describe("dados de exemplo", () => {
  it("são sempre iguais para a mesma data", () => {
    expect(generateDemoData(today)).toEqual(data);
  });

  it("não têm transações no futuro nem antes de 3 meses completos", () => {
    expect(data.transactions.every((t) => t.date <= today && t.date >= "2026-09-01")).toBe(true);
  });

  it("transferências entre minhas contas sempre fecham em zero", () => {
    const transfers = data.transactions.filter((t) => t.isTransfer);
    expect(transfers.length).toBeGreaterThan(0);
    expect(transfers.reduce((sum, t) => sum + t.amountCents, 0)).toBe(0);
  });

  it("a fatura do cartão de hoje é igual às compras do mês passado no cartão", () => {
    const novemberCard = data.transactions
      .filter((t) => t.account === "cartao" && !t.isTransfer && t.date.startsWith("2026-11"))
      .reduce((sum, t) => sum - t.amountCents, 0);
    const bill = data.bills.find((b) => b.kind === "CARD_BILL" && b.paidDate === null);
    expect(bill?.amountCents).toBe(novemberCard);
    expect(bill?.dueDate).toBe(today);
  });

  it("parcelas aparecem uma por mês, numeradas", () => {
    const phone = data.transactions.filter((t) => t.description.startsWith("CELULAR NOVO"));
    expect(phone.map((t) => t.installmentNumber)).toEqual([1, 2, 3, 4]);
    expect(phone.every((t) => t.installmentTotal === 10)).toBe(true);
  });

  it("mostram os quatro status de conta a pagar", () => {
    const statuses = new Set(data.bills.map((b) => billStatus(b, today)));
    expect(statuses).toEqual(new Set(["a-vencer", "vence-hoje", "atrasada", "paga"]));
  });

  it("contas pagas têm o pagamento no extrato, com a mesma descrição", () => {
    const paid = data.bills.filter((b) => b.paidDate);
    expect(paid.length).toBeGreaterThanOrEqual(3);
    for (const bill of paid) {
      const payment = data.transactions.find(
        (t) => t.date === bill.paidDate && t.amountCents === -bill.amountCents && t.description === bill.paymentDescription,
      );
      expect(payment, bill.name).toBeDefined();
    }
  });

  it("guardam o histórico das contas dos meses que passaram, uma delas paga com atraso", () => {
    const november = data.bills.filter((b) => b.dueDate.startsWith("2026-11"));
    expect(november.map((b) => b.name).sort()).toEqual(
      ["Aluguel", "Condomínio", "Conta de luz", "Curso de inglês", "Fatura do cartão", "Internet", "Água e esgoto"].sort(),
    );
    expect(november.every((b) => b.paidDate !== null)).toBe(true);
    const late = november.filter((b) => b.paidDate! > b.dueDate);
    expect(late.map((b) => [b.name, b.dueDate, b.paidDate])).toEqual([["Conta de luz", "2026-11-15", "2026-11-18"]]);
  });

  it("os gastos em dinheiro da carteira são explicados pelos saques, sem contar duas vezes", () => {
    const toMovement = (t: (typeof data.transactions)[number], id: number) => ({ id, date: t.date, amountCents: -t.amountCents });
    const withdrawals = data.transactions.filter((t) => t.paymentMethod === "WITHDRAWAL").map(toMovement);
    const cash = data.transactions.filter((t) => t.account === "carteira").map((t, i) => toMovement(t, 1000 + i));
    expect(cash.length).toBeGreaterThan(0);
    const covered = [...allocateCash(withdrawals, cash).values()].reduce((sum, cents) => sum + cents, 0);
    expect(covered).toBe(cash.reduce((sum, t) => sum + t.amountCents, 0));
  });
});
