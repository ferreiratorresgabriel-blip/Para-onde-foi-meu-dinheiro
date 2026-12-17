// O resumo dos números que vai para a IA (Claude). Função pura: recebe o que o app já
// calculou e devolve um texto curto em português.
//
// Privacidade: vão só totais e rótulos curtos (categorias, nomes das assinaturas, das
// contas a pagar e dos lugares dos gastinhos). Nunca vão descrições de transações,
// nomes de quem recebeu ou mandou Pix, nomes de bancos, números de conta ou saldos.

import { createHash } from "node:crypto";
import type { AnalysisTx, MonthAnalysis } from "@/lib/calculos/mes";
import { merchantLabel, smallFrequentExpenses, subscriptionCharges } from "@/lib/calculos/habitos";
import { summarize } from "@/lib/calculos/resumo";
import type { DailyPlan } from "@/lib/calculos/ritmo";
import { isMonthCovered, previousMonth } from "@/lib/calculos/semaforo";
import type { WeekCoverage } from "@/lib/contas/cobertura";
import { PAYMENT_METHOD_STYLE, type TrafficLight } from "@/lib/cores";
import { addDays, daysBetween, formatLongDate, monthKey, monthName, weekdayName, type ISODate } from "@/lib/datas";
import { formatBRL, formatBRLWhole, formatShare } from "@/lib/dinheiro";
import { bankFeesCents, type MonthlyReport } from "@/lib/relatorio/relatorio";
import { plural } from "@/lib/texto";

/** Quantos meses completos entram no histórico. */
export const HISTORY_MONTHS = 6;
/** Contas a pagar dos próximos dias que entram no resumo. */
export const BILLS_AHEAD_DAYS = 30;
/** No máximo quantos gastinhos e assinaturas aparecem (os que mais pesam). */
const MAX_HABITS = 5;
const MAX_SUBSCRIPTIONS = 8;

/** Categorias cujos rótulos de lugar podem ser nomes de pessoas: não viram "gastinhos". */
const PERSONAL_SLUGS = new Set(["pix-terceiros", "saques"]);

const LIGHT_TEXT: Record<TrafficLight, string> = {
  verde: "verde: abaixo da média",
  amarelo: "amarelo: na média",
  vermelho: "vermelho: acima da média",
  aprendendo: "cinza: ainda aprendendo o padrão",
};

export type AdvisorCategory = { id: number; name: string; slug: string };

export type AdvisorBill = {
  name: string;
  amountCents: number;
  dueDate: ISODate;
  paidDate: ISODate | null;
  kind: string;
};

export type AdvisorInput = {
  today: ISODate;
  /** Análise do mês atual (até hoje). */
  analysis: MonthAnalysis;
  plan: DailyPlan;
  /** Salário que costuma entrar e ainda não entrou neste mês. */
  pendingSalaryCents: number | null;
  /** Contas a pagar do mês ainda em aberto (sem a fatura do cartão). */
  upcomingBillsCents: number;
  /** Movimentações dos últimos meses até hoje (para o histórico e as assinaturas). */
  history: AnalysisTx[];
  /** Data da movimentação mais antiga: meses antes dela não entram no histórico. */
  dataStart: ISODate | null;
  categories: AdvisorCategory[];
  bills: AdvisorBill[];
  coverage: WeekCoverage | null;
  /** Relatório do último mês fechado, se houver. */
  lastReport: MonthlyReport | null;
};

export type AdvisorSnapshot = {
  month: string;
  text: string;
  /** Impressão digital do texto: muda quando algum número muda. */
  fingerprint: string;
};

/** "quinta" -> "quinta-feira"; sábado e domingo ficam como estão. */
function fullWeekday(date: ISODate): string {
  const name = weekdayName(date);
  return name === "sábado" || name === "domingo" ? name : `${name}-feira`;
}

function balancePhrase(balanceCents: number): string {
  return balanceCents >= 0 ? `sobrou ${formatBRL(balanceCents)}` : `faltou ${formatBRL(-balanceCents)}`;
}

/** Monta o resumo que a IA lê. */
export function buildAdvisorSnapshot(input: AdvisorInput): AdvisorSnapshot {
  const { today, analysis, plan } = input;
  const month = analysis.month;
  const name = monthName(month);
  const categoryName = new Map(input.categories.map((category) => [category.id, category.name]));
  const lines: string[] = [];
  const section = (title: string) => lines.push("", title);

  lines.push(
    `Hoje é ${fullWeekday(today)}, ${formatLongDate(today)}. O mês vai até o dia ${analysis.daysInMonth}: ` +
      `${plan.daysLeft === 1 ? "falta 1 dia" : `faltam ${plan.daysLeft} dias`}, contando hoje.`,
  );

  section(`${name.toUpperCase()} ATÉ HOJE`);
  lines.push(`- Entrou: ${formatBRL(analysis.incomeCents)}.`);
  const average =
    analysis.expectedExpenseCents === null
      ? "Ainda não há meses completos para comparar (semáforo cinza: aprendendo o padrão)."
      : `A média até o dia ${analysis.day} nos últimos meses é ${formatBRL(analysis.expectedExpenseCents)} (semáforo ${LIGHT_TEXT[analysis.light]}).`;
  lines.push(`- Saiu: ${formatBRL(analysis.expenseCents)}. ${average}`);
  lines.push(`- Até agora ${balancePhrase(analysis.balanceCents)}.`);
  if (input.pendingSalaryCents && input.pendingSalaryCents > 0) {
    lines.push(`- Ainda deve entrar ${formatBRL(input.pendingSalaryCents)} de salário, que costuma cair até o fim do mês.`);
  }
  if (input.upcomingBillsCents > 0) {
    lines.push(`- Contas a pagar deste mês ainda em aberto: ${formatBRL(input.upcomingBillsCents)} (sem a fatura do cartão).`);
  }
  lines.push(
    plan.freeCents > 0
      ? `- Dinheiro livre para o resto do mês: ${formatBRL(plan.freeCents)}, ou ${formatBRL(plan.limitCents)} por dia.`
      : `- O dinheiro do mês já acabou: faltam ${formatBRL(-plan.freeCents)} para pagar tudo até o fim do mês.`,
  );
  lines.push(`- Ritmo do dia a dia neste mês: ${formatBRL(plan.paceCents)} por dia (sem as contas a pagar cadastradas).`);
  lines.push(
    plan.projectionCents >= 0
      ? `- No ritmo atual, o mês fecha com ${formatBRL(plan.projectionCents)} sobrando.`
      : `- No ritmo atual, vão faltar ${formatBRL(-plan.projectionCents)} no fim do mês.`,
  );

  const named = analysis.categories.filter((line) => line.categoryId !== null);
  if (named.length > 0) {
    section(`GASTOS POR CATEGORIA EM ${name.toUpperCase()} (até hoje, do maior para o menor)`);
    const previousName = monthName(previousMonth(month));
    for (const line of named) {
      const parts = [`${categoryName.get(line.categoryId!) ?? "Outra"}: ${formatBRL(line.totalCents)}, ${formatShare(line.share)} do que saiu.`];
      if (line.expectedCents === 0) {
        parts.push(`Nos últimos meses não houve gasto aqui até este dia (${LIGHT_TEXT[line.light]}).`);
      } else if (line.expectedCents !== null) {
        parts.push(`Média até hoje: ${formatBRL(line.expectedCents)} (${LIGHT_TEXT[line.light]}).`);
      }
      if (line.previousCents !== null) {
        parts.push(`Em ${previousName}, até o mesmo dia: ${line.previousCents > 0 ? formatBRL(line.previousCents) : "nada"}.`);
      }
      lines.push(`- ${parts.join(" ")}`);
    }
  }
  const uncategorized = analysis.categories.find((line) => line.categoryId === null);
  if (uncategorized && uncategorized.totalCents > 0) {
    lines.push(
      `- Sem categoria (fora do semáforo): ${formatBRL(uncategorized.totalCents)} em ${plural(uncategorized.count, "movimentação ainda não organizada", "movimentações ainda não organizadas")}.`,
    );
  }

  const methods = analysis.paymentMethods.filter((item) => item.totalCents > 0);
  if (methods.length > 0) {
    section(`FORMAS DE PAGAMENTO EM ${name.toUpperCase()}`);
    lines.push(`- ${methods.map((item) => `${PAYMENT_METHOD_STYLE[item.key].label}: ${formatBRL(item.totalCents)}`).join("; ")}.`);
  }

  const income = analysis.incomeByCategory.filter((item) => item.totalCents > 0);
  if (income.length > 0) {
    section(`DE ONDE VEIO O DINHEIRO EM ${name.toUpperCase()}`);
    lines.push(
      `- ${income.map((item) => `${item.key === null ? "Sem categoria" : (categoryName.get(item.key) ?? "Outro")}: ${formatBRL(item.totalCents)}`).join("; ")}.`,
    );
  }

  const pastMonths: string[] = [];
  for (let back = 1; back <= HISTORY_MONTHS; back++) {
    const past = previousMonth(month, back);
    if (!isMonthCovered(past, input.dataStart)) break;
    const rows = input.history.filter((tx) => monthKey(tx.date) === past);
    const totals = summarize(rows);
    pastMonths.push(
      `- ${monthName(past, true)}: entrou ${formatBRL(totals.incomeCents)}, saiu ${formatBRL(totals.expenseCents)}, ${balancePhrase(totals.balanceCents)}.`,
    );
  }
  if (pastMonths.length > 0) {
    section("MESES ANTERIORES (completos, do mais recente para o mais antigo)");
    lines.push(...pastMonths);
  }

  const subscriptionId = input.categories.find((category) => category.slug === "assinaturas")?.id ?? null;
  const subscriptions = subscriptionCharges(input.history, subscriptionId, today);
  if (subscriptions.items.length > 0) {
    section("ASSINATURAS ATIVAS (cobradas nos últimos 35 dias)");
    lines.push(
      `- ${plural(subscriptions.items.length, "assinatura", "assinaturas")}: ${formatBRL(subscriptions.totalCents)} por mês (${formatBRLWhole(subscriptions.yearlyCents)} por ano).`,
    );
    for (const item of subscriptions.items.slice(0, MAX_SUBSCRIPTIONS)) {
      lines.push(`- ${merchantLabel(item.description) ?? "Assinatura"}: ${formatBRL(item.cents)} por mês.`);
    }
  }

  const personalIds = new Set(
    input.categories.filter((category) => PERSONAL_SLUGS.has(category.slug)).map((category) => category.id),
  );
  const habits = smallFrequentExpenses(
    analysis.transactions.filter((tx) => tx.categoryId === null || !personalIds.has(tx.categoryId)),
    { excludeCategoryIds: subscriptionId === null ? undefined : new Set([subscriptionId]) },
  ).filter((habit) => habit.categoryId !== null);
  if (habits.length > 0) {
    section(`GASTINHOS FREQUENTES EM ${name.toUpperCase()} (compras de até R$ 50 que se repetem no mesmo lugar)`);
    for (const habit of habits.slice(0, MAX_HABITS)) {
      const where = categoryName.get(habit.categoryId!);
      lines.push(`- ${habit.label}${where ? ` (${where})` : ""}: ${habit.count} compras, ${formatBRL(habit.totalCents)} no total.`);
    }
  }

  const debtsId = input.categories.find((category) => category.slug === "dividas-juros")?.id;
  const feesCents = debtsId === undefined ? 0 : bankFeesCents(analysis.transactions, debtsId);
  if (feesCents > 0) {
    section("JUROS E TARIFAS DO BANCO");
    lines.push(`- Em ${name}, até hoje: ${formatBRL(feesCents)} em juros, multas, IOF, anuidade ou tarifas.`);
  }

  const billLines = billsSection(input.bills, today);
  if (billLines.length > 0 || input.coverage) {
    section("CONTAS A PAGAR");
    lines.push(...billLines);
    if (input.coverage && input.coverage.shortfallCents > 0) {
      lines.push(
        `- Atenção: o saldo previsto nas contas (${formatBRL(input.coverage.projectedCents)}) não cobre as contas dos próximos 7 dias (${formatBRL(input.coverage.billsCents)}). Faltam ${formatBRL(input.coverage.shortfallCents)}.`,
      );
    }
  }

  const report = input.lastReport;
  if (report) {
    section(`RELATÓRIO DE ${monthName(report.month).toUpperCase()} (último mês fechado)`);
    lines.push(
      `- Entrou ${formatBRL(report.incomeCents)}, saiu ${formatBRL(report.expenseCents)}: ${balancePhrase(report.balanceCents)}.`,
    );
    for (const suggestion of report.advice.suggestions) {
      lines.push(`- Corte sugerido pelo app: ${suggestion.title} (${formatBRL(suggestion.savingsCents)} a mais por mês).`);
    }
    const late = report.bills.filter((bill) => bill.status !== "em-dia").length;
    if (report.bills.length > 0) {
      lines.push(`- Contas do mês: ${report.bills.length - late} de ${report.bills.length} pagas em dia.`);
    }
  }

  const text = lines.join("\n").trim();
  return { month, text, fingerprint: fingerprintOf(text) };
}

/** As contas em aberto: atrasadas e as que vencem nos próximos 30 dias. */
function billsSection(bills: AdvisorBill[], today: ISODate): string[] {
  const until = addDays(today, BILLS_AHEAD_DAYS - 1);
  const open = bills
    .filter((bill) => bill.paidDate === null && bill.dueDate <= until)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const lines: string[] = [];
  for (const bill of open) {
    const card = bill.kind === "CARD_BILL" ? " (fatura do cartão: as compras dela já contaram como gasto)" : "";
    if (bill.dueDate < today) {
      const late = daysBetween(bill.dueDate, today);
      lines.push(
        `- Atrasada: ${bill.name}, ${formatBRL(bill.amountCents)}, venceu em ${dayMonth(bill.dueDate, today)} (${plural(late, "dia", "dias")} de atraso)${card}.`,
      );
    } else {
      const when = bill.dueDate === today ? "vence hoje" : `vence ${fullWeekday(bill.dueDate)}, ${dayMonth(bill.dueDate, today)}`;
      lines.push(`- ${bill.name}, ${formatBRL(bill.amountCents)}, ${when}${card}.`);
    }
  }
  return lines;
}

/** "18 de dezembro" (com o ano só quando não é o ano de hoje). */
function dayMonth(date: ISODate, today: ISODate): string {
  const long = formatLongDate(date);
  return date.slice(0, 4) === today.slice(0, 4) ? long.replace(/ de \d{4}$/, "") : long;
}

export function fingerprintOf(text: string): string {
  return createHash("sha256").update(text).digest("hex").slice(0, 32);
}
