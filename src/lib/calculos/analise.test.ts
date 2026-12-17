import { describe, expect, it } from "vitest";
import type { PaymentMethod } from "@/generated/prisma/enums";
import { merchantLabel, smallFrequentExpenses, subscriptionCharges } from "./habitos";
import { analyzeMonth, expenseByMonth, incomeByMonth, pickVillain, type AnalysisTx, type CategoryLine } from "./mes";
import { dailyPlan, everydayExpense, pendingSalary } from "./ritmo";
import { baselineMonths, cutoffDay, DEFAULT_THRESHOLDS, trafficLight } from "./semaforo";

const MERCADO = 1;
const LAZER = 2;
const ASSINATURAS = 3;
const SALARIO = 10;

let nextId = 0;
function tx(date: string, amountCents: number, categoryId: number | null, extra: Partial<AnalysisTx> = {}): AnalysisTx {
  nextId += 1;
  const kind = categoryId === null ? null : categoryId >= 10 ? "INCOME" : "EXPENSE";
  return {
    date,
    amountCents,
    isTransfer: false,
    categoryKind: kind,
    categoryId,
    paymentMethod: "DEBIT" as PaymentMethod,
    description: `MOVIMENTO ${nextId}`,
    ...extra,
  };
}

/** Três meses iguais (set., out., nov.): R$ 100 no dia 5 e R$ 100 no dia 25, no mercado. */
const history: AnalysisTx[] = ["2026-09", "2026-10", "2026-11"].flatMap((month) => [
  tx(`${month}-05`, -10_000, MERCADO),
  tx(`${month}-25`, -10_000, MERCADO),
  tx(`${month}-05`, 500_000, SALARIO),
]);

describe("trafficLight", () => {
  const t = DEFAULT_THRESHOLDS;
  it("verde abaixo de 90%, amarelo de 90% a 110%, vermelho acima de 110%", () => {
    expect(trafficLight(8_990, 10_000, t)).toBe("verde");
    expect(trafficLight(9_000, 10_000, t)).toBe("amarelo");
    expect(trafficLight(11_000, 10_000, t)).toBe("amarelo");
    expect(trafficLight(11_001, 10_000, t)).toBe("vermelho");
  });
  it("sem média fica cinza; média zero com gasto é vermelho", () => {
    expect(trafficLight(5_000, null, t)).toBe("aprendendo");
    expect(trafficLight(5_000, 0, t)).toBe("vermelho");
    expect(trafficLight(0, 0, t)).toBe("verde");
  });
  it("os limites são configuráveis", () => {
    expect(trafficLight(9_500, 10_000, { greenBelowPct: 96, redAbovePct: 104 })).toBe("verde");
    expect(trafficLight(10_500, 10_000, { greenBelowPct: 96, redAbovePct: 104 })).toBe("vermelho");
  });
});

describe("meses de referência", () => {
  it("usa até 3 meses completos antes do mês", () => {
    expect(baselineMonths("2026-12", "2026-01-10")).toEqual(["2026-11", "2026-10", "2026-09"]);
  });
  it("usa o que existir quando há menos de 3 meses completos", () => {
    expect(baselineMonths("2026-12", "2026-10-02")).toEqual(["2026-11", "2026-10"]);
    expect(baselineMonths("2026-12", "2026-10-15")).toEqual(["2026-11"]);
  });
  it("no primeiro mês não há referência (fica aprendendo)", () => {
    expect(baselineMonths("2026-12", "2026-11-20")).toEqual([]);
    expect(baselineMonths("2026-12", null)).toEqual([]);
  });
  it("o dia de corte respeita meses curtos e o mês inteiro", () => {
    expect(cutoffDay("2027-02", 30, false)).toBe(28);
    expect(cutoffDay("2027-01", 17, false)).toBe(17);
    expect(cutoffDay("2027-01", 28, true)).toBe(31);
  });
});

describe("analyzeMonth", () => {
  it("compara o gasto até hoje com a média até o mesmo dia", () => {
    const december = [tx("2026-12-03", -9_000, MERCADO), tx("2026-12-10", -6_000, MERCADO)];
    const result = analyzeMonth({
      month: "2026-12",
      today: "2026-12-17",
      transactions: [...history, ...december],
      dataStart: "2026-09-01",
      thresholds: DEFAULT_THRESHOLDS,
    });
    // Até o dia 17 dos meses anteriores só havia a compra do dia 5: média de R$ 100.
    expect(result.expectedExpenseCents).toBe(10_000);
    expect(result.expenseCents).toBe(15_000);
    expect(result.light).toBe("vermelho");
    expect(result.previousExpenseCents).toBe(10_000);
    expect(result.categories[0]).toMatchObject({ categoryId: MERCADO, totalCents: 15_000, expectedCents: 10_000, light: "vermelho", share: 1 });
  });

  it("no primeiro mês tudo fica cinza", () => {
    const result = analyzeMonth({
      month: "2026-12",
      today: "2026-12-17",
      transactions: [tx("2026-12-03", -9_000, MERCADO)],
      dataStart: "2026-12-03",
      thresholds: DEFAULT_THRESHOLDS,
    });
    expect(result.light).toBe("aprendendo");
    expect(result.categories[0].light).toBe("aprendendo");
    expect(result.previousExpenseCents).toBeNull();
  });

  it("categoria que você não costuma ter fica vermelha; estorno diminui o gasto", () => {
    const december = [
      tx("2026-12-03", -9_000, MERCADO),
      tx("2026-12-04", -20_000, LAZER),
      tx("2026-12-08", 5_000, LAZER), // estorno de parte do lazer
      tx("2026-12-09", -3_000, MERCADO, { isTransfer: true }), // não é gasto
    ];
    const result = analyzeMonth({ month: "2026-12", today: "2026-12-17", transactions: [...history, ...december], dataStart: "2026-09-01", thresholds: DEFAULT_THRESHOLDS });
    const lazer = result.categories.find((line) => line.categoryId === LAZER)!;
    expect(lazer.totalCents).toBe(15_000);
    expect(lazer.expectedCents).toBe(0);
    expect(lazer.light).toBe("vermelho");
    expect(result.expenseCents).toBe(24_000);
    // R$ 90 contra R$ 100 de média: exatamente 90%, já é amarelo.
    expect(result.categories.find((line) => line.categoryId === MERCADO)!.light).toBe("amarelo");
  });

  it("mês fechado e último dia do mês comparam com os meses inteiros", () => {
    const november = analyzeMonth({ month: "2026-11", today: "2026-12-17", transactions: history, dataStart: "2026-08-01", thresholds: DEFAULT_THRESHOLDS });
    expect(november.isCurrent).toBe(false);
    expect(november.day).toBe(30);
    expect(november.expenseCents).toBe(20_000);
    expect(november.baselineMonths).toEqual(["2026-10", "2026-09", "2026-08"]);
    // Agosto não tem gastos: média (0 + 200 + 200) / 3.
    expect(november.expectedExpenseCents).toBe(13_333);

    const lastDay = analyzeMonth({
      month: "2026-11",
      today: "2026-11-30",
      transactions: history,
      dataStart: "2026-09-01",
      thresholds: DEFAULT_THRESHOLDS,
    });
    expect(lastDay.expectedExpenseCents).toBe(20_000);
    expect(lastDay.light).toBe("amarelo");
  });

  it("separa por forma de pagamento e soma os ganhos por origem", () => {
    const december = [
      tx("2026-12-03", -9_000, MERCADO, { paymentMethod: "PIX" }),
      tx("2026-12-04", -1_000, MERCADO, { paymentMethod: "CREDIT" }),
      tx("2026-12-05", 500_000, SALARIO),
    ];
    const result = analyzeMonth({ month: "2026-12", today: "2026-12-17", transactions: [...history, ...december], dataStart: "2026-09-01", thresholds: DEFAULT_THRESHOLDS });
    expect(result.paymentMethods.map((g) => [g.key, g.totalCents])).toEqual([["PIX", 9_000], ["CREDIT", 1_000]]);
    expect(result.incomeByCategory).toEqual([{ key: SALARIO, totalCents: 500_000, count: 1 }]);
    expect(result.balanceCents).toBe(490_000);
  });
});

describe("pickVillain", () => {
  const line = (categoryId: number | null, totalCents: number, expectedCents: number | null, light: CategoryLine["light"]): CategoryLine => ({
    categoryId, totalCents, count: 1, share: 0, expectedCents, light, previousCents: null,
  });
  it("escolhe a categoria que mais passou da média", () => {
    const villain = pickVillain([line(MERCADO, 50_000, 45_000, "amarelo"), line(LAZER, 30_000, 10_000, "vermelho")]);
    expect(villain).toMatchObject({ reason: "acima-da-media", excessCents: 20_000, line: { categoryId: LAZER } });
  });
  it("sem nenhuma acima da média, é o maior gasto", () => {
    const villain = pickVillain([line(MERCADO, 50_000, 60_000, "verde"), line(LAZER, 30_000, 40_000, "verde")]);
    expect(villain).toMatchObject({ reason: "maior-gasto", line: { categoryId: MERCADO } });
  });
  it("ignora o que está sem categoria", () => {
    expect(pickVillain([line(null, 90_000, null, "aprendendo")])).toBeNull();
  });
});

describe("dailyPlan", () => {
  const base = { today: "2026-12-17", expectedIncomeCents: 0, thresholds: DEFAULT_THRESHOLDS, learning: false };
  it("divide o dinheiro livre pelos dias que faltam e projeta o fim do mês", () => {
    const plan = dailyPlan({ ...base, incomeCents: 500_000, expenseCents: 300_000, everydayExpenseCents: 170_000, upcomingBillsCents: 100_000 });
    expect(plan.daysLeft).toBe(15);
    expect(plan.freeCents).toBe(100_000);
    expect(plan.limitCents).toBe(6_666);
    expect(plan.paceCents).toBe(10_000);
    expect(plan.projectionCents).toBe(100_000 - 10_000 * 15);
    expect(plan.light).toBe("vermelho");
  });
  it("quando o ritmo cabe no limite, a previsão fecha positiva e fica verde", () => {
    const plan = dailyPlan({ ...base, incomeCents: 500_000, expenseCents: 100_000, everydayExpenseCents: 51_000, upcomingBillsCents: 0 });
    expect(plan.paceCents).toBe(3_000);
    expect(plan.limitCents).toBe(26_666);
    expect(plan.projectionCents).toBeGreaterThan(0);
    expect(plan.light).toBe("verde");
  });
  it("sem dinheiro livre o limite é zero e o semáforo é vermelho", () => {
    const plan = dailyPlan({ ...base, incomeCents: 100_000, expenseCents: 150_000, everydayExpenseCents: 50_000, upcomingBillsCents: 0 });
    expect(plan.limitCents).toBe(0);
    expect(plan.light).toBe("vermelho");
  });
  it("conta o salário que ainda vai entrar e fica cinza enquanto aprende", () => {
    const plan = dailyPlan({ ...base, incomeCents: 0, expectedIncomeCents: 450_000, expenseCents: 0, everydayExpenseCents: 0, upcomingBillsCents: 0, learning: true });
    expect(plan.freeCents).toBe(450_000);
    expect(plan.light).toBe("aprendendo");
  });
  it("o gasto do dia a dia não inclui contas pagas", () => {
    expect(everydayExpense([tx("2026-12-05", -150_000, MERCADO, { paysBill: true }), tx("2026-12-06", -2_000, MERCADO)])).toBe(2_000);
  });
});

describe("pendingSalary", () => {
  const isSalary = (t: AnalysisTx) => t.categoryId === SALARIO;
  const months = ["2026-11", "2026-10"];
  it("espera o salário que costuma entrar e ainda não entrou", () => {
    expect(pendingSalary({ today: "2026-12-03", transactions: history, baselineMonths: months, isSalary })).toEqual({ cents: 500_000, usualLastDay: 5 });
  });
  it("desconta a parte que já entrou", () => {
    const partial = [...history, tx("2026-12-02", 200_000, SALARIO)];
    expect(pendingSalary({ today: "2026-12-03", transactions: partial, baselineMonths: months, isSalary })?.cents).toBe(300_000);
  });
  it("não espera depois de passar muito do dia de costume, nem com pouca história", () => {
    expect(pendingSalary({ today: "2026-12-20", transactions: history, baselineMonths: months, isSalary })).toBeNull();
    expect(pendingSalary({ today: "2026-12-03", transactions: history, baselineMonths: ["2026-11"], isSalary })).toBeNull();
    const received = [...history, tx("2026-12-05", 500_000, SALARIO)];
    expect(pendingSalary({ today: "2026-12-06", transactions: received, baselineMonths: months, isSalary })).toBeNull();
  });
});

describe("hábitos", () => {
  it("acha gastinhos pequenos e frequentes no mesmo lugar", () => {
    const month = [
      ...[1, 3, 5, 8, 12].map((day) => tx(`2026-12-${String(day).padStart(2, "0")}`, -3_500, LAZER, { description: `IFOOD *LANCHE ${day}` })),
      ...[2, 4, 6].map((day) => tx(`2026-12-0${day}`, -1_200, MERCADO, { description: "PADARIA BOM PAO" })),
      tx("2026-12-09", -25_000, LAZER, { description: "IFOOD *FESTA" }),
    ];
    expect(smallFrequentExpenses(month)).toEqual([{ label: "Ifood", count: 5, totalCents: 17_500, categoryId: LAZER }]);
    expect(smallFrequentExpenses(month, { minCount: 3 }).map((g) => g.label)).toEqual(["Ifood", "Padaria"]);
  });
  it("soma as assinaturas ativas (a cobrança mais recente de cada uma) e mostra quanto custam por ano", () => {
    const charges = [
      tx("2026-10-20", -1_500, ASSINATURAS, { description: "REVISTA DIGITAL" }), // fora dos 35 dias: cancelada
      tx("2026-11-14", -2_190, ASSINATURAS, { description: "MUSICA APP 1234" }),
      tx("2026-11-25", -990, ASSINATURAS, { description: "NUVEM FOTOS" }), // ainda não cobrada em dezembro
      tx("2026-12-05", -3_990, ASSINATURAS, { description: "STREAMING FILMES" }),
      tx("2026-12-14", -2_190, ASSINATURAS, { description: "MUSICA APP 5678" }),
      tx("2026-12-11", -9_000, MERCADO),
    ];
    const result = subscriptionCharges(charges, ASSINATURAS, "2026-12-17");
    expect(result.items.map((i) => i.description)).toEqual(["STREAMING FILMES", "MUSICA APP 5678", "NUVEM FOTOS"]);
    expect(result.totalCents).toBe(7_170);
    expect(result.yearlyCents).toBe(86_040);
    expect(subscriptionCharges(charges, null, "2026-12-17").items).toEqual([]);
  });
  it("dá nome curto aos lugares dos gastinhos", () => {
    expect(merchantLabel("IFOOD *PIZZARIA")).toBe("Ifood");
    expect(merchantLabel("APP TRANSPORTE *VIAGEM")).toBe("App transporte");
    expect(merchantLabel("COMPRA CARTAO 1234")).toBeNull();
  });
  it("soma entradas e saídas mês a mês, com zero nos meses vazios", () => {
    const months = ["2026-08", "2026-09", "2026-10", "2026-11"];
    expect(incomeByMonth(history, months).map((m) => m.totalCents)).toEqual([0, 500_000, 500_000, 500_000]);
    expect(expenseByMonth(history, months).map((m) => m.totalCents)).toEqual([0, 20_000, 20_000, 20_000]);
  });
});
