import { describe, expect, it } from "vitest";
import type { PaymentMethod } from "@/generated/prisma/enums";
import { analyzeMonth, type AnalysisTx } from "@/lib/calculos/mes";
import { DEFAULT_THRESHOLDS } from "@/lib/calculos/semaforo";
import { isReportFresh, isReportPushDue, lastClosedMonth, reportPushMessage } from "./aviso";
import { reportToPdf } from "./pdf";
import {
  balanceHeadline,
  billPhrase,
  billsSentence,
  buildMonthlyReport,
  comparisonSentence,
  lightsSentence,
  perHundredPhrase,
  previousBalancePhrase,
  savingsLabel,
  topPhrase,
  type ReportBillInput,
  type ReportCategoryInfo,
} from "./relatorio";

/** O Intl separa "R$" do valor com espaço que não quebra; nos testes, espaço comum. */
const plain = (text: string | null) => (text === null ? null : text.replace(/\u00a0/g, " "));

const MORADIA = 1;
const MERCADO = 2;
const COMPRAS = 3;
const ALIMENTACAO = 4;
const ASSINATURAS = 5;
const DIVIDAS = 6;
const LAZER = 7;
const SALARIO = 10;

const categories: ReportCategoryInfo[] = [
  { id: MORADIA, slug: "moradia", name: "Moradia", icon: "house" },
  { id: MERCADO, slug: "mercado", name: "Mercado", icon: "shopping-cart" },
  { id: COMPRAS, slug: "compras", name: "Compras", icon: "bag" },
  { id: ALIMENTACAO, slug: "alimentacao-fora", name: "Alimentação fora", icon: "utensils" },
  { id: ASSINATURAS, slug: "assinaturas", name: "Assinaturas", icon: "repeat" },
  { id: DIVIDAS, slug: "dividas-juros", name: "Dívidas e juros", icon: "percent" },
  { id: LAZER, slug: "lazer", name: "Lazer", icon: "popcorn" },
  { id: SALARIO, slug: "salario", name: "Salário", icon: "briefcase" },
];

function tx(date: string, amountCents: number, categoryId: number | null, description = "MOVIMENTO"): AnalysisTx {
  const kind = categoryId === null ? null : categoryId >= 10 ? "INCOME" : "EXPENSE";
  return { date, amountCents, isTransfer: false, categoryKind: kind, categoryId, paymentMethod: "DEBIT" as PaymentMethod, description };
}

/** Um mês "normal": salário, moradia, mercado, compras, assinaturas, empréstimo, tarifa e cafezinhos. */
function normalMonth(month: string, salaryCents = 500_000): AnalysisTx[] {
  return [
    tx(`${month}-05`, salaryCents, SALARIO, "SALARIO EMPRESA"),
    tx(`${month}-10`, -150_000, MORADIA, "ALUGUEL"),
    tx(`${month}-12`, -80_000, MERCADO, "SUPERMERCADO"),
    tx(`${month}-20`, -30_000, COMPRAS, "LOJA DE ROUPAS"),
    tx(`${month}-02`, -3_990, ASSINATURAS, "STREAMING DE FILMES"),
    tx(`${month}-14`, -2_190, ASSINATURAS, "MUSICA STREAMING"),
    tx(`${month}-08`, -50_000, DIVIDAS, "PARCELA EMPRESTIMO PESSOAL"),
    tx(`${month}-01`, -2_490, DIVIDAS, "TARIFA PACOTE DE SERVICOS"),
    ...[3, 6, 9, 13, 16, 19].map((day) => tx(`${month}-${String(day).padStart(2, "0")}`, -1_500, ALIMENTACAO, "CAFE DA PRACA")),
  ];
}

/** Novembro: salário menor, compras da Black Friday, juros do cheque especial e mais cafezinhos. */
function november(salaryCents: number): AnalysisTx[] {
  return [
    ...normalMonth("2026-11", salaryCents).filter((t) => t.categoryId !== COMPRAS && t.categoryId !== ALIMENTACAO),
    tx("2026-11-27", -90_000, COMPRAS, "LOJA DE ROUPAS"),
    tx("2026-11-28", -3_840, DIVIDAS, "JUROS CHEQUE ESPECIAL"),
    ...[2, 4, 6, 9, 11, 13, 16, 19].map((day) => tx(`2026-11-${String(day).padStart(2, "0")}`, -1_500, ALIMENTACAO, "CAFE DA PRACA")),
  ];
}

const bills: ReportBillInput[] = [
  { id: 1, name: "Aluguel", amountCents: 150_000, dueDate: "2026-11-10", paidDate: "2026-11-10" },
  { id: 2, name: "Conta de luz", amountCents: 17_000, dueDate: "2026-11-15", paidDate: "2026-11-18" },
  { id: 3, name: "Internet", amountCents: 12_000, dueDate: "2026-11-20", paidDate: null },
];

function report(options: { salaryCents?: number; dataStart?: string; reportBills?: ReportBillInput[] } = {}) {
  const history = [...normalMonth("2026-09"), ...normalMonth("2026-10"), ...november(options.salaryCents ?? 380_000)];
  const analysis = analyzeMonth({
    month: "2026-11",
    today: "2026-12-17",
    transactions: history,
    dataStart: options.dataStart ?? "2026-09-01",
    thresholds: DEFAULT_THRESHOLDS,
  });
  return buildMonthlyReport({
    analysis,
    history,
    dataStart: options.dataStart ?? "2026-09-01",
    bills: options.reportBills ?? bills,
    categories,
    today: "2026-12-17",
  });
}

describe("relatório do mês", () => {
  const faltou = report();

  it("resume o mês fechado", () => {
    // 150.000 + 80.000 + 90.000 + 6.180 + 56.330 + 12.000
    expect(faltou.expenseCents).toBe(394_510);
    expect(faltou.incomeCents).toBe(380_000);
    expect(faltou.balanceCents).toBe(-14_510);
    expect(plain(balanceHeadline(faltou.balanceCents))).toBe("Faltou R$ 145");
    expect(plain(perHundredPhrase(faltou.incomeCents, faltou.expenseCents))).toBe("Para cada R$ 100 que entrou, saiu R$ 104.");
    expect(perHundredPhrase(0, 10_000)).toBeNull();
    expect(faltou.partialSince).toBeNull();
  });

  it("mostra as 3 categorias que mais levaram dinheiro", () => {
    expect(faltou.top.map((line) => line.name)).toEqual(["Moradia", "Compras", "Mercado"]);
    expect(topPhrase(faltou.top)).toBe("Moradia, Compras e Mercado levaram 81% de tudo que saiu.");
    expect(topPhrase(faltou.top.slice(0, 1))).toBe("Moradia levou 38% de tudo que saiu.");
  });

  it("compara com o mês anterior: totais e o que mais subiu e caiu", () => {
    const comparison = faltou.comparison!;
    expect(comparison.previousMonth).toBe("2026-10");
    expect(comparison.income).toEqual({ currentCents: 380_000, previousCents: 500_000 });
    expect(comparison.rise).toEqual({ name: "Compras", diffCents: 60_000 });
    expect(comparison.drop).toBeNull();
    expect(plain(comparisonSentence(comparison))).toBe("Você gastou R$ 668,40 a mais e recebeu R$ 1.200,00 a menos que em outubro.");
    expect(plain(previousBalancePhrase(comparison))).toBe("Em outubro, sobrou R$ 1.723,30.");
    const same = { ...comparison, income: { currentCents: 100, previousCents: 120 }, expense: { currentCents: 50, previousCents: 50 } };
    expect(comparisonSentence(same)).toBe("Você gastou e recebeu praticamente o mesmo que em outubro.");
  });

  it("sem o mês anterior completo, não compara", () => {
    expect(report({ dataStart: "2026-10-15" }).comparison).toBeNull();
  });

  it("conta as categorias de cada cor, vermelhas primeiro", () => {
    const red = faltou.categories.filter((line) => line.light === "vermelho").map((line) => line.name);
    expect(red).toEqual(["Compras", "Alimentação fora"]);
    expect(lightsSentence(faltou.categories, false)).toBe("2 categorias ficaram acima da média e 4 na média.");
    expect(lightsSentence(faltou.categories, true)).toMatch(/^Ainda estou aprendendo seu padrão/);
  });

  it("separa as contas pagas em dia, com atraso e as que ficaram em aberto", () => {
    expect(faltou.bills.map((bill) => [bill.name, bill.status, bill.daysLate])).toEqual([
      ["Aluguel", "em-dia", 0],
      ["Conta de luz", "com-atraso", 3],
      ["Internet", "em-aberto", 27],
    ]);
    expect(billsSentence(faltou.bills, "2026-11")).toBe("1 de 3 contas pagas em dia.");
    expect(faltou.bills.map(billPhrase)).toEqual([
      "Paga em 10 de nov.",
      "Venceu em 15 de nov. e foi paga 3 dias depois.",
      "Venceu em 20 de nov. e ainda não foi paga.",
    ]);
    expect(billsSentence([], "2026-11")).toBe("Nenhuma conta a pagar venceu em novembro.");
    expect(billsSentence(faltou.bills.slice(0, 1), "2026-11")).toBe("A conta do mês foi paga em dia.");
    expect(billsSentence(faltou.bills.slice(1, 2), "2026-11")).toBe("A conta do mês foi paga com atraso.");
  });

  describe("por que não sobrou dinheiro", () => {
    const advice = faltou.advice;

    it("explica que faltou e o que pesou", () => {
      expect(advice.kind).toBe("faltou");
      expect(advice.title).toBe("Por que não sobrou dinheiro");
      expect(plain(advice.lead)).toBe("Saiu R$ 3.945,10 e entrou R$ 3.800,00: faltou R$ 145,10.");
      expect(advice.drivers.map(plain)).toEqual([
        "O que pesou: Compras passou R$ 600,00 da sua média, e Alimentação fora, R$ 30,00.",
        "Entrou R$ 1.200,00 a menos que em outubro.",
      ]);
    });

    it("sugere 3 cortes do maior para o menor, sem repetir categoria", () => {
      expect(advice.suggestions.map((s) => [s.key, s.savingsCents])).toEqual([
        ["media-compras", 60_000],
        // Só juros e tarifa: a parcela do empréstimo não entra.
        ["juros", 6_330],
        // "Alimentação fora" passou da média em R$ 30, mas o corte dos cafezinhos (R$ 60) é maior.
        ["gastinhos-Cafe", 6_000],
      ]);
      expect(plain(advice.suggestions[0].text)).toBe("Saiu R$ 900,00, e a sua média é R$ 300,00. Dá para voltar à média.");
      expect(plain(advice.suggestions[2].text)).toBe("Foram 8 compras pequenas que somaram R$ 120,00. Cortar pela metade já ajuda.");
      expect(plain(savingsLabel(advice.suggestions[0].savingsCents))).toBe("R$ 600,00 a mais por mês");
      expect(advice.totalSavingsCents).toBe(72_330);
      expect(plain(advice.closing)).toBe("Juntas, essas mudanças deixam R$ 723,30 a mais por mês: o bastante para fechar no azul.");
    });

    it("quando sobrou bastante, mostra onde dá para guardar mais", () => {
      const sobrou = report({ salaryCents: 600_000 }).advice;
      expect(sobrou.kind).toBe("sobrou");
      expect(sobrou.title).toBe("Onde dá para guardar mais");
      expect(plain(sobrou.lead)).toBe("Sobrou R$ 2.054,90, 34% do que entrou. Dá para guardar ainda mais.");
      expect(plain(sobrou.closing)).toBe("Juntas, essas mudanças deixam R$ 723,30 a mais por mês: R$ 8.680 em um ano.");
    });

    it("quando sobrou pouco, diz quanto", () => {
      const pouco = report({ salaryCents: 420_000 }).advice;
      expect(pouco.kind).toBe("sobrou-pouco");
      expect(pouco.title).toBe("Por que sobrou pouco");
      expect(plain(pouco.lead)).toBe("Sobrou R$ 254,90, só 6% do que entrou.");
    });

    it("sem nenhum exagero, sugere gastar 10% menos onde o gasto é livre", () => {
      const steady = ["2026-09", "2026-10", "2026-11"].flatMap((month) => [
        tx(`${month}-05`, 300_000, SALARIO),
        tx(`${month}-10`, -100_000, MERCADO),
        tx(`${month}-15`, -50_000, LAZER),
        tx(`${month}-20`, -200_000, MORADIA),
      ]);
      const analysis = analyzeMonth({ month: "2026-11", today: "2026-12-17", transactions: steady, dataStart: "2026-09-01", thresholds: DEFAULT_THRESHOLDS });
      const result = buildMonthlyReport({ analysis, history: steady, dataStart: "2026-09-01", bills: [], categories, today: "2026-12-17" });
      expect(result.advice.kind).toBe("faltou");
      expect(result.advice.suggestions.map((s) => [s.title, s.savingsCents])).toEqual([
        ["10% a menos em Mercado", 10_000],
        ["10% a menos em Lazer", 5_000],
      ]);
      expect(result.advice.drivers.map(plain)).toEqual(["Mesmo sem exageros, a sua média de gastos (R$ 3.500,00) já é maior do que entra."]);
      expect(plain(result.advice.closing)).toBe("Juntas, essas mudanças deixam R$ 150,00 a mais por mês, 30% do que faltou.");
    });
  });

  it("avisa quando os dados começam no meio do mês e o semáforo ainda está aprendendo", () => {
    const partial = report({ dataStart: "2026-11-10" });
    expect(partial.partialSince).toBe("2026-11-10");
    expect(partial.learning).toBe(true);
    expect(partial.categories.every((line) => line.light === "aprendendo")).toBe(true);
  });

  it("gera o PDF com as mesmas frases", () => {
    const pdf = Buffer.from(reportToPdf(faltou, "2026-12-17", new Date("2026-12-17T12:00:00Z"))).toString("latin1");
    expect(pdf.startsWith("%PDF-1.4")).toBe(true);
    expect(pdf).toContain("(Relat\\363rio de novembro de 2026)");
    expect(pdf).toContain("(Por que n\\343o sobrou dinheiro)");
    expect(pdf).toContain("(1 de 3 contas pagas em dia.)");
    expect(pdf).toMatch(/\(P\\341gina 1 de \d\)/);
  });
});

describe("aviso do relatório", () => {
  it("o relatório padrão é o do mês que passou", () => {
    expect(lastClosedMonth("2027-01-01")).toBe("2026-12");
    expect(isReportFresh("2027-01-05")).toBe(true);
    expect(isReportFresh("2027-01-06")).toBe(false);
  });

  it("avisa no dia 1º a partir da hora dos lembretes, uma vez por mês", () => {
    const base = { today: "2027-01-01", hour: 8, reminderHour: 8, lastReportMonth: "2026-11" };
    expect(isReportPushDue(base)).toBe(true);
    expect(isReportPushDue({ ...base, hour: 7 })).toBe(false);
    expect(isReportPushDue({ ...base, hour: 22 })).toBe(false);
    expect(isReportPushDue({ ...base, lastReportMonth: "2026-12" })).toBe(false);
    expect(isReportPushDue({ ...base, lastReportMonth: null })).toBe(true);
    // Servidor desligado no dia 1º: ainda avisa até o dia 5.
    expect(isReportPushDue({ ...base, today: "2027-01-04" })).toBe(true);
    expect(isReportPushDue({ ...base, today: "2027-01-06" })).toBe(false);
  });

  it("o aviso traz o resultado do mês", () => {
    const message = reportPushMessage("2026-12", { incomeCents: 500_000, expenseCents: 520_000, balanceCents: -20_000 });
    expect(message.title).toBe("Seu relatório de dezembro chegou");
    expect(plain(message.body)).toBe("Entrou R$ 5.000,00 e saiu R$ 5.200,00: faltou R$ 200,00. Toque para ver para onde foi.");
  });
});
