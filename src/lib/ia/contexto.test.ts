import { describe, expect, it } from "vitest";
import type { PaymentMethod } from "@/generated/prisma/enums";
import { analyzeMonth, type AnalysisTx } from "@/lib/calculos/mes";
import type { DailyPlan } from "@/lib/calculos/ritmo";
import { DEFAULT_THRESHOLDS } from "@/lib/calculos/semaforo";
import { buildMonthlyReport } from "@/lib/relatorio/relatorio";
import { buildAdvisorSnapshot, type AdvisorBill, type AdvisorInput } from "./contexto";

/** O Intl separa "R$" do valor com espaço que não quebra; nos testes, espaço comum. */
const plain = (text: string) => text.replace(/\u00a0/g, " ");

const MORADIA = 1;
const MERCADO = 2;
const ALIMENTACAO = 4;
const ASSINATURAS = 5;
const DIVIDAS = 6;
const PIX_TERCEIROS = 8;
const SALARIO = 10;

const categories = [
  { id: MORADIA, slug: "moradia", name: "Moradia", icon: "house" },
  { id: MERCADO, slug: "mercado", name: "Mercado", icon: "shopping-cart" },
  { id: ALIMENTACAO, slug: "alimentacao-fora", name: "Alimentação fora", icon: "utensils" },
  { id: ASSINATURAS, slug: "assinaturas", name: "Assinaturas", icon: "repeat" },
  { id: DIVIDAS, slug: "dividas-juros", name: "Dívidas e juros", icon: "percent" },
  { id: PIX_TERCEIROS, slug: "pix-terceiros", name: "Pix para terceiros", icon: "send" },
  { id: SALARIO, slug: "salario", name: "Salário", icon: "briefcase" },
];

function tx(date: string, amountCents: number, categoryId: number | null, description: string, method = "DEBIT"): AnalysisTx {
  const kind = categoryId === null ? null : categoryId >= 10 ? "INCOME" : "EXPENSE";
  return { date, amountCents, isTransfer: false, categoryKind: kind, categoryId, paymentMethod: method as PaymentMethod, description };
}

function normalMonth(month: string): AnalysisTx[] {
  return [
    tx(`${month}-05`, 500_000, SALARIO, "SALARIO EMPRESA"),
    tx(`${month}-10`, -150_000, MORADIA, "ALUGUEL"),
    tx(`${month}-12`, -80_000, MERCADO, "SUPERMERCADO BOM PRECO"),
  ];
}

const december: AnalysisTx[] = [
  tx("2026-12-05", 500_000, SALARIO, "SALARIO EMPRESA"),
  tx("2026-12-10", -150_000, MORADIA, "ALUGUEL"),
  tx("2026-12-12", -95_000, MERCADO, "SUPERMERCADO BOM PRECO", "CREDIT"),
  tx("2026-12-02", -3_990, ASSINATURAS, "PG *NETFLIX 4029357733 SAO PAULO", "CREDIT"),
  tx("2026-12-14", -2_190, ASSINATURAS, "SPOTIFY P1A2B3C4", "CREDIT"),
  tx("2026-12-09", -1_200, DIVIDAS, "IOF ROTATIVO CARTAO"),
  tx("2026-12-11", -5_000, null, "COMPRA DESCONHECIDA XYZ"),
  ...[3, 6, 9, 13, 16].map((day) => tx(`2026-12-${String(day).padStart(2, "0")}`, -3_000, ALIMENTACAO, "IFOOD *PIZZARIA", "CREDIT")),
  ...[4, 8, 11, 15].map((day) => tx(`2026-12-${String(day).padStart(2, "0")}`, -2_000, PIX_TERCEIROS, "PIX ENVIADO JOAO DA SILVA", "PIX")),
];

const history = [...normalMonth("2026-09"), ...normalMonth("2026-10"), ...normalMonth("2026-11"), ...december];

const plan: DailyPlan = { daysLeft: 15, freeCents: 120_000, limitCents: 8_000, paceCents: 12_000, projectionCents: -60_000, light: "vermelho" };

const bills: AdvisorBill[] = [
  { name: "Internet", amountCents: 12_000, dueDate: "2026-12-15", paidDate: null, kind: "FIXED" },
  { name: "Fatura Cartão Azul", amountCents: 180_000, dueDate: "2026-12-20", paidDate: null, kind: "CARD_BILL" },
  { name: "Seguro do carro", amountCents: 90_000, dueDate: "2027-02-10", paidDate: null, kind: "FIXED" },
  { name: "IPVA", amountCents: 40_000, dueDate: "2027-01-08", paidDate: null, kind: "FIXED" },
  { name: "Aluguel", amountCents: 150_000, dueDate: "2026-12-10", paidDate: "2026-12-10", kind: "FIXED" },
];

function input(overrides: Partial<AdvisorInput> = {}): AdvisorInput {
  const dataStart = overrides.dataStart === undefined ? "2026-09-01" : overrides.dataStart;
  const transactions = overrides.history ?? history;
  const analysis = analyzeMonth({ month: "2026-12", today: "2026-12-17", transactions, dataStart, thresholds: DEFAULT_THRESHOLDS });
  return {
    today: "2026-12-17",
    analysis,
    plan,
    pendingSalaryCents: null,
    upcomingBillsCents: 12_000,
    history: transactions,
    dataStart,
    categories,
    bills,
    coverage: { billsCents: 192_000, projectedCents: 100_000, shortfallCents: 92_000 },
    lastReport: null,
    ...overrides,
  };
}

describe("resumo para a IA", () => {
  const snapshot = buildAdvisorSnapshot(input());
  const text = plain(snapshot.text);

  it("começa pelo dia de hoje e pelo mês até agora", () => {
    expect(snapshot.month).toBe("2026-12");
    expect(text).toContain("Hoje é quinta-feira, 17 de dezembro de 2026. O mês vai até o dia 31: faltam 15 dias, contando hoje.");
    expect(text).toContain("- Entrou: R$ 5.000,00.");
    expect(text).toContain("- Saiu: R$ 2.803,80.");
    expect(text).toContain("A média até o dia 17 nos últimos meses é R$ 2.300,00");
    expect(text).toContain("- Contas a pagar deste mês ainda em aberto: R$ 120,00 (sem a fatura do cartão).");
    expect(text).toContain("- Dinheiro livre para o resto do mês: R$ 1.200,00, ou R$ 80,00 por dia.");
    expect(text).toContain("- No ritmo atual, vão faltar R$ 600,00 no fim do mês.");
  });

  it("traz cada categoria com a média e o semáforo", () => {
    expect(text).toContain("- Mercado: R$ 950,00, 34% do que saiu. Média até hoje: R$ 800,00 (vermelho: acima da média). Em novembro, até o mesmo dia: R$ 800,00.");
    expect(text).toContain("- Moradia: R$ 1.500,00, 53% do que saiu. Média até hoje: R$ 1.500,00 (amarelo: na média).");
    expect(text).toContain(
      "- Assinaturas: R$ 61,80, 2% do que saiu. Nos últimos meses não houve gasto aqui até este dia (vermelho: acima da média). Em novembro, até o mesmo dia: nada.",
    );
    expect(text).toContain("- Sem categoria (fora do semáforo): R$ 50,00 em 1 movimentação ainda não organizada.");
    expect(text).toContain("- Débito: R$ 1.562,00; Crédito: R$ 1.161,80; Pix: R$ 80,00.");
    expect(text).toContain("- Salário: R$ 5.000,00.");
  });

  it("mostra os meses completos, assinaturas, gastinhos e juros", () => {
    expect(text).toContain("- novembro de 2026: entrou R$ 5.000,00, saiu R$ 2.300,00, sobrou R$ 2.700,00.");
    expect(text).toContain("- setembro de 2026:");
    expect(text).not.toContain("agosto de 2026");
    expect(text).toContain("- 2 assinaturas: R$ 61,80 por mês (R$ 742 por ano).");
    expect(text).toContain("- Pg netflix: R$ 39,90 por mês.");
    expect(text).toContain("- Spotify: R$ 21,90 por mês.");
    expect(text).not.toContain("4029357733");
    expect(text).toContain("- Ifood (Alimentação fora): 5 compras, R$ 150,00 no total.");
    expect(text).toContain("- Em dezembro, até hoje: R$ 12,00 em juros");
  });

  it("lista as contas em aberto dos próximos 30 dias e avisa se o saldo não cobre", () => {
    expect(text).toContain("- Atrasada: Internet, R$ 120,00, venceu em 15 de dezembro (2 dias de atraso).");
    expect(text).toContain(
      "- Fatura Cartão Azul, R$ 1.800,00, vence domingo, 20 de dezembro (fatura do cartão: as compras dela já contaram como gasto).",
    );
    expect(text).toContain("- IPVA, R$ 400,00, vence sexta-feira, 8 de janeiro de 2027.");
    expect(text).not.toContain("Seguro do carro");
    expect(text).not.toContain("- Aluguel,");
    expect(text).toContain("Faltam R$ 920,00.");
  });

  it("não manda descrições de transações nem nomes de quem recebeu Pix", () => {
    for (const secret of ["JOAO", "Joao", "SILVA", "PIX ENVIADO", "DESCONHECIDA", "SUPERMERCADO", "PIZZARIA", "IOF ROTATIVO"]) {
      expect(text).not.toContain(secret);
    }
  });

  it("muda a impressão digital só quando um número muda", () => {
    expect(buildAdvisorSnapshot(input()).fingerprint).toBe(snapshot.fingerprint);
    const changed = buildAdvisorSnapshot(input({ upcomingBillsCents: 15_000 }));
    expect(changed.fingerprint).not.toBe(snapshot.fingerprint);
    expect(snapshot.fingerprint).toMatch(/^[0-9a-f]{32}$/);
  });

  it("no primeiro mês, avisa que ainda está aprendendo", () => {
    const first = plain(buildAdvisorSnapshot(input({ history: december, dataStart: "2026-12-01" })).text);
    expect(first).toContain("Ainda não há meses completos para comparar (semáforo cinza: aprendendo o padrão).");
    expect(first).not.toContain("MESES ANTERIORES");
    expect(first).not.toContain("Média até hoje");
  });

  it("inclui o relatório do mês passado com os cortes sugeridos", () => {
    const novemberAnalysis = analyzeMonth({
      month: "2026-11",
      today: "2026-12-17",
      transactions: history,
      dataStart: "2026-09-01",
      thresholds: DEFAULT_THRESHOLDS,
    });
    const lastReport = buildMonthlyReport({
      analysis: novemberAnalysis,
      history,
      dataStart: "2026-09-01",
      bills: [],
      categories,
      today: "2026-12-17",
    });
    const withReport = plain(buildAdvisorSnapshot(input({ lastReport, pendingSalaryCents: 30_000 })).text);
    expect(withReport).toContain("RELATÓRIO DE NOVEMBRO (último mês fechado)");
    expect(withReport).toContain("- Entrou R$ 5.000,00, saiu R$ 2.300,00: sobrou R$ 2.700,00.");
    expect(withReport).toContain("- Ainda deve entrar R$ 300,00 de salário");
  });
});
