// Relatório do mês que passou. Conta o mês fechado como uma história curta (resumo,
// para onde foi, comparação com o mês anterior, semáforo e contas) e explica por que não
// sobrou dinheiro, com até três cortes possíveis do maior para o menor.
// Funções puras: a tela e o PDF usam os mesmos números e as mesmas frases.

import { smallFrequentExpenses, subscriptionCharges } from "@/lib/calculos/habitos";
import type { AnalysisTx, MonthAnalysis } from "@/lib/calculos/mes";
import { sideAmount, sideOf, summarize, totalsBy } from "@/lib/calculos/resumo";
import { isMonthCovered, previousMonth } from "@/lib/calculos/semaforo";
import { normalizeText } from "@/lib/categorizacao/normalizar";
import type { TrafficLight } from "@/lib/cores";
import { daysBetween, formatShortDate, lastDayOfMonth, monthKey, monthName, type ISODate } from "@/lib/datas";
import { formatBRL, formatBRLWhole, formatPercent, formatShare } from "@/lib/dinheiro";
import { capitalize, joinList, plural } from "@/lib/texto";

/** Quantas categorias aparecem no cartão "Para onde mais foi". */
export const TOP_CATEGORIES = 3;
/** Quantos cortes o relatório sugere. */
export const SUGGESTION_COUNT = 3;
/** Sobrou menos que esta fração do que entrou: "sobrou pouco". */
export const LOW_SAVINGS_SHARE = 0.1;
/** Corte que não chega a R$ 10 por mês não vira sugestão. */
export const MIN_SAVINGS_CENTS = 1_000;
/** Sugestão padrão nas categorias de gasto livre: gastar 10% menos. */
export const TRIM_SHARE = 0.1;

/** Categorias em que dá para gastar um pouco menos sem mexer em conta fixa. */
const FLEXIBLE_SLUGS = new Set(["alimentacao-fora", "lazer", "compras", "mercado", "transporte", "outros"]);
/** Juros e tarifas (o resto de "Dívidas e juros" são parcelas de empréstimo, que não dá para cortar de uma vez). */
const FEE_WORDS =
  /\b(juros|iof|multa|mora|encargos?|tarifas?|tar|anuidade|cheque especial|limite especial|rotativo|pacote de servicos|cesta de servicos|manutencao de conta)\b/;

/** Quanto saiu em juros e tarifas do banco (na categoria "Dívidas e juros"). */
export function bankFeesCents(transactions: AnalysisTx[], debtsCategoryId: number): number {
  return transactions
    .filter((tx) => tx.categoryId === debtsCategoryId && sideOf(tx) === "expense" && FEE_WORDS.test(normalizeText(tx.description)))
    .reduce((sum, tx) => sum + sideAmount(tx), 0);
}

export type ReportCategoryInfo = { id: number; slug: string; name: string; icon: string };
export type ReportBillInput = { id: number; name: string; amountCents: number; dueDate: ISODate; paidDate: ISODate | null };

export type ReportInput = {
  /** Análise do mês fechado (loadMonthAnalysis). */
  analysis: MonthAnalysis;
  /** Movimentações do mês e dos meses anteriores (comparação e assinaturas). */
  history: AnalysisTx[];
  dataStart: ISODate | null;
  /** Contas a pagar que venceram no mês. */
  bills: ReportBillInput[];
  categories: ReportCategoryInfo[];
  today: ISODate;
};

export type ReportCategory = {
  categoryId: number;
  name: string;
  slug: string;
  icon: string;
  totalCents: number;
  /** Fração de tudo que saiu no mês (0 a 1). */
  share: number;
  light: TrafficLight;
  expectedCents: number | null;
  previousCents: number | null;
};

export type ComparisonRow = { currentCents: number; previousCents: number };
export type CategoryChange = { name: string; diffCents: number };

export type Comparison = {
  previousMonth: string;
  income: ComparisonRow;
  expense: ComparisonRow;
  balance: ComparisonRow;
  /** Categoria que mais aumentou e a que mais diminuiu (null se nada mudou pelo menos R$ 1). */
  rise: CategoryChange | null;
  drop: CategoryChange | null;
};

export type ReportBillStatus = "em-dia" | "com-atraso" | "em-aberto";
export type ReportBill = ReportBillInput & { status: ReportBillStatus; daysLate: number };

/** Um corte possível: o título, o que aconteceu e o que fazer, e quanto sobra por mês com ele. */
export type Suggestion = { key: string; title: string; text: string; savingsCents: number };

/** "R$ 414,79 a mais por mês" (o selo de cada corte). */
export function savingsLabel(savingsCents: number): string {
  return `${formatBRL(savingsCents)} a mais por mês`;
}

export type AdviceKind = "faltou" | "sobrou-pouco" | "sobrou";

export type Advice = {
  kind: AdviceKind;
  title: string;
  lead: string;
  /** Uma ou duas frases sobre o que pesou no mês. */
  drivers: string[];
  /** Até 3 cortes, do que mais deixa dinheiro para o que menos deixa. */
  suggestions: Suggestion[];
  totalSavingsCents: number;
  closing: string | null;
};

export type MonthlyReport = {
  month: string;
  previousMonth: string;
  /** Os dados começam no meio do mês: o relatório não tem o mês inteiro. */
  partialSince: ISODate | null;
  incomeCents: number;
  expenseCents: number;
  balanceCents: number;
  light: TrafficLight;
  expectedExpenseCents: number | null;
  /** Ainda não há mês completo antes deste: o semáforo fica cinza. */
  learning: boolean;
  /** Categorias com gasto, da maior para a menor ("Sem categoria" fica de fora). */
  categories: ReportCategory[];
  uncategorizedCents: number;
  top: ReportCategory[];
  comparison: Comparison | null;
  bills: ReportBill[];
  advice: Advice;
};

export function buildMonthlyReport(input: ReportInput): MonthlyReport {
  const { analysis, history, dataStart, bills, categories, today } = input;
  const month = analysis.month;
  const byId = new Map(categories.map((category) => [category.id, category]));

  const named: ReportCategory[] = [];
  let uncategorizedCents = 0;
  for (const line of analysis.categories) {
    const info = line.categoryId === null ? undefined : byId.get(line.categoryId);
    if (!info) {
      uncategorizedCents += line.totalCents;
      continue;
    }
    named.push({
      categoryId: info.id,
      name: info.name,
      slug: info.slug,
      icon: info.icon,
      totalCents: line.totalCents,
      share: line.share,
      light: line.light,
      expectedCents: line.expectedCents,
      previousCents: line.previousCents,
    });
  }

  const comparison = buildComparison(analysis, history, dataStart, byId);
  const partialSince = dataStart && monthKey(dataStart) === month && !isMonthCovered(month, dataStart) ? dataStart : null;
  const base = {
    month,
    previousMonth: previousMonth(month),
    partialSince,
    incomeCents: analysis.incomeCents,
    expenseCents: analysis.expenseCents,
    balanceCents: analysis.balanceCents,
    light: analysis.light,
    expectedExpenseCents: analysis.expectedExpenseCents,
    learning: analysis.baselineMonths.length === 0,
    categories: named,
    uncategorizedCents,
    top: named.slice(0, TOP_CATEGORIES),
    comparison,
    bills: bills.map((bill) => billWithStatus(bill, today)).sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.id - b.id),
  };
  return { ...base, advice: buildAdvice(base, input) };
}

function buildComparison(
  analysis: MonthAnalysis,
  history: AnalysisTx[],
  dataStart: ISODate | null,
  byId: Map<number, ReportCategoryInfo>,
): Comparison | null {
  const previous = previousMonth(analysis.month);
  if (!isMonthCovered(previous, dataStart)) return null;
  const previousTransactions = history.filter((tx) => monthKey(tx.date) === previous);
  const before = summarize(previousTransactions);

  const totals = (transactions: AnalysisTx[]) =>
    new Map(totalsBy(transactions, "expense", (tx) => tx.categoryId).map((group) => [group.key, group.totalCents]));
  const now = totals(analysis.transactions);
  const then = totals(previousTransactions);
  let rise: CategoryChange | null = null;
  let drop: CategoryChange | null = null;
  for (const id of new Set([...now.keys(), ...then.keys()])) {
    const info = id === null ? undefined : byId.get(id);
    if (!info) continue;
    const diffCents = (now.get(id) ?? 0) - (then.get(id) ?? 0);
    if (diffCents >= 100 && (!rise || diffCents > rise.diffCents)) rise = { name: info.name, diffCents };
    if (diffCents <= -100 && (!drop || diffCents < drop.diffCents)) drop = { name: info.name, diffCents };
  }

  return {
    previousMonth: previous,
    income: { currentCents: analysis.incomeCents, previousCents: before.incomeCents },
    expense: { currentCents: analysis.expenseCents, previousCents: before.expenseCents },
    balance: { currentCents: analysis.balanceCents, previousCents: before.balanceCents },
    rise,
    drop,
  };
}

function billWithStatus(bill: ReportBillInput, today: ISODate): ReportBill {
  if (bill.paidDate === null) return { ...bill, status: "em-aberto", daysLate: Math.max(0, daysBetween(bill.dueDate, today)) };
  const late = daysBetween(bill.dueDate, bill.paidDate);
  return { ...bill, status: late > 0 ? "com-atraso" : "em-dia", daysLate: Math.max(0, late) };
}

// ---------------------------------------------------------------------------
// Por que não sobrou dinheiro

type Candidate = Suggestion & { categoryId: number | null };

const ADVICE_TITLES: Record<AdviceKind, string> = {
  faltou: "Por que não sobrou dinheiro",
  "sobrou-pouco": "Por que sobrou pouco",
  sobrou: "Onde dá para guardar mais",
};

function buildAdvice(report: Omit<MonthlyReport, "advice">, input: ReportInput): Advice {
  const { incomeCents, expenseCents, balanceCents } = report;
  const name = monthName(report.month);
  const kind: AdviceKind =
    balanceCents < 0 ? "faltou" : incomeCents > 0 && balanceCents >= incomeCents * LOW_SAVINGS_SHARE ? "sobrou" : "sobrou-pouco";

  let lead: string;
  if (kind === "faltou") {
    lead =
      incomeCents > 0
        ? `Saiu ${formatBRL(expenseCents)} e entrou ${formatBRL(incomeCents)}: faltou ${formatBRL(-balanceCents)}.`
        : `Não entrou dinheiro em ${name}, e saiu ${formatBRL(expenseCents)}.`;
  } else if (kind === "sobrou") {
    lead = `Sobrou ${formatBRL(balanceCents)}, ${formatPercent(balanceCents / incomeCents)} do que entrou. Dá para guardar ainda mais.`;
  } else if (incomeCents === 0 && expenseCents === 0) {
    lead = `Não houve ganhos nem gastos em ${name}, só transferências entre as suas contas.`;
  } else {
    lead =
      balanceCents === 0
        ? "Saiu exatamente o que entrou: não sobrou nada."
        : `Sobrou ${formatBRL(balanceCents)}, só ${formatShare(balanceCents / incomeCents)} do que entrou.`;
  }

  const suggestions = pickSuggestions(report, input);
  const totalSavingsCents = suggestions.reduce((sum, suggestion) => sum + suggestion.savingsCents, 0);
  return {
    kind,
    title: ADVICE_TITLES[kind],
    lead,
    drivers: adviceDrivers(report, kind),
    suggestions,
    totalSavingsCents,
    closing: adviceClosing(kind, suggestions.length, totalSavingsCents, -balanceCents),
  };
}

/** O que pesou no mês: as categorias que mais passaram da média e a queda do que entrou. */
function adviceDrivers(report: Omit<MonthlyReport, "advice">, kind: AdviceKind): string[] {
  const drivers: string[] = [];
  const reds = report.categories
    .filter((line) => line.light === "vermelho" && line.expectedCents !== null)
    .map((line) => ({ line, excess: line.totalCents - line.expectedCents! }))
    .sort((a, b) => b.excess - a.excess)
    .slice(0, 2);
  if (reds.length === 1) {
    drivers.push(`O que pesou: ${reds[0].line.name} passou ${formatBRL(reds[0].excess)} da sua média.`);
  } else if (reds.length === 2) {
    drivers.push(
      `O que pesou: ${reds[0].line.name} passou ${formatBRL(reds[0].excess)} da sua média, e ${reds[1].line.name}, ${formatBRL(reds[1].excess)}.`,
    );
  }

  const comparison = report.comparison;
  const incomeDrop = comparison ? comparison.income.previousCents - comparison.income.currentCents : 0;
  if (kind !== "sobrou" && comparison && incomeDrop >= 100) {
    drivers.push(`Entrou ${formatBRL(incomeDrop)} a menos que em ${monthName(comparison.previousMonth)}.`);
  }

  if (drivers.length === 0) {
    const expected = report.expectedExpenseCents;
    const biggest = report.categories[0];
    if (kind === "faltou" && expected !== null && report.incomeCents > 0 && expected > report.incomeCents) {
      drivers.push(`Mesmo sem exageros, a sua média de gastos (${formatBRL(expected)}) já é maior do que entra.`);
    } else if (biggest) {
      drivers.push(`O maior gasto foi ${biggest.name}: ${formatBRL(biggest.totalCents)}, ${formatShare(biggest.share)} de tudo que saiu.`);
    }
  }
  return drivers;
}

function adviceClosing(kind: AdviceKind, count: number, totalCents: number, shortfallCents: number): string | null {
  if (count === 0) return kind === "sobrou" ? null : "Não achei um corte claro neste mês: os gastos ficaram perto do seu normal.";
  const subject = count === 1 ? "Essa mudança deixa" : "Juntas, essas mudanças deixam";
  if (kind === "faltou") {
    return totalCents >= shortfallCents
      ? `${subject} ${formatBRL(totalCents)} a mais por mês: o bastante para fechar no azul.`
      : `${subject} ${formatBRL(totalCents)} a mais por mês, ${formatPercent(totalCents / shortfallCents)} do que faltou.`;
  }
  return `${subject} ${formatBRL(totalCents)} a mais por mês: ${formatBRLWhole(totalCents * 12)} em um ano.`;
}

/** "STREAMING DE FILMES" -> "Streaming de filmes" */
function readableDescription(description: string): string {
  return capitalize(description.toLocaleLowerCase("pt-BR").replace(/\s+/g, " ").trim());
}

/**
 * Até 3 cortes, do maior para o menor, nunca dois na mesma categoria (para a soma
 * não contar o mesmo dinheiro duas vezes). Primeiro os cortes com motivo claro
 * (acima da média, juros, assinaturas, gastinhos); se faltar, 10% a menos nas
 * categorias de gasto livre.
 */
function pickSuggestions(report: Omit<MonthlyReport, "advice">, input: ReportInput): Suggestion[] {
  const { analysis, history, categories } = input;
  const candidates: Candidate[] = [];

  for (const line of report.categories) {
    if (line.light !== "vermelho" || line.expectedCents === null) continue;
    const savingsCents = line.totalCents - line.expectedCents;
    if (savingsCents < MIN_SAVINGS_CENTS) continue;
    candidates.push(
      line.expectedCents > 0
        ? {
            key: `media-${line.slug}`,
            categoryId: line.categoryId,
            title: `${line.name} acima da média`,
            text: `Saiu ${formatBRL(line.totalCents)}, e a sua média é ${formatBRL(line.expectedCents)}. Dá para voltar à média.`,
            savingsCents,
          }
        : {
            key: `media-${line.slug}`,
            categoryId: line.categoryId,
            title: `${line.name} fora do costume`,
            text: `Saiu ${formatBRL(line.totalCents)}, e normalmente não sai nada aqui. Se não foi algo de uma vez só, é um bom lugar para cortar.`,
            savingsCents,
          },
    );
  }

  const debts = categories.find((category) => category.slug === "dividas-juros");
  if (debts) {
    const feesCents = bankFeesCents(analysis.transactions, debts.id);
    if (feesCents >= MIN_SAVINGS_CENTS) {
      candidates.push({
        key: "juros",
        categoryId: debts.id,
        title: "Juros e tarifas do banco",
        text: `Foram ${formatBRL(feesCents)} só em juros e tarifas. Dá para chegar perto de zero evitando o cheque especial e o rotativo do cartão e pedindo ao banco a conta só com os serviços essenciais, que são gratuitos.`,
        savingsCents: feesCents,
      });
    }
  }

  const subscriptions = categories.find((category) => category.slug === "assinaturas");
  const charges = subscriptionCharges(history, subscriptions?.id ?? null, lastDayOfMonth(`${report.month}-01`));
  const priciest = charges.items[0];
  if (subscriptions && priciest && priciest.cents >= MIN_SAVINGS_CENTS) {
    const service = readableDescription(priciest.description);
    candidates.push({
      key: "assinaturas",
      categoryId: subscriptions.id,
      title: charges.items.length === 1 ? "Rever a assinatura" : "Rever as assinaturas",
      text:
        charges.items.length === 1
          ? `${service} custa ${formatBRL(priciest.cents)} por mês, ${formatBRLWhole(priciest.cents * 12)} por ano. Se você usa pouco, vale cancelar.`
          : `São ${charges.items.length} assinaturas: ${formatBRL(charges.totalCents)} por mês, ${formatBRLWhole(charges.yearlyCents)} por ano. Cancele a que você menos usa; a mais cara é ${service}.`,
      savingsCents: priciest.cents,
    });
  }

  // Só o grupo de gastinhos que mais pesou, para as sugestões não ficarem repetidas.
  const [habit] = smallFrequentExpenses(analysis.transactions, {
    excludeCategoryIds: subscriptions ? new Set([subscriptions.id]) : undefined,
  });
  const half = habit ? Math.round(habit.totalCents / 2) : 0;
  if (habit && half >= MIN_SAVINGS_CENTS) {
    candidates.push({
      key: `gastinhos-${habit.label}`,
      categoryId: habit.categoryId,
      title: `Gastinhos: ${habit.label}`,
      text: `Foram ${plural(habit.count, "compra pequena", "compras pequenas")} que somaram ${formatBRL(habit.totalCents)}. Cortar pela metade já ajuda.`,
      savingsCents: half,
    });
  }

  const chosen: Candidate[] = [];
  const used = new Set<number>();
  const take = (list: Candidate[]) => {
    for (const candidate of [...list].sort((a, b) => b.savingsCents - a.savingsCents)) {
      if (chosen.length >= SUGGESTION_COUNT) return;
      if (candidate.categoryId !== null && used.has(candidate.categoryId)) continue;
      chosen.push(candidate);
      if (candidate.categoryId !== null) used.add(candidate.categoryId);
    }
  };
  take(candidates);

  if (chosen.length < SUGGESTION_COUNT) {
    take(
      report.categories
        .filter((line) => FLEXIBLE_SLUGS.has(line.slug))
        .map((line) => ({
          key: `menos-${line.slug}`,
          categoryId: line.categoryId,
          title: `10% a menos em ${line.name}`,
          text: `Saiu ${formatBRL(line.totalCents)} com ${line.name}. Gastar 10% menos já ajuda.`,
          savingsCents: Math.round(line.totalCents * TRIM_SHARE),
        }))
        .filter((candidate) => candidate.savingsCents >= MIN_SAVINGS_CENTS),
    );
  }

  return chosen
    .sort((a, b) => b.savingsCents - a.savingsCents)
    .map(({ key, title, text, savingsCents }) => ({ key, title, text, savingsCents }));
}

// ---------------------------------------------------------------------------
// Frases dos cartões (as mesmas na tela e no PDF)

/** "Sobrou R$ 1.200" / "Faltou R$ 307" (sem centavos: é o número grande do cartão). */
export function balanceHeadline(balanceCents: number): string {
  return `${balanceCents >= 0 ? "Sobrou" : "Faltou"} ${formatBRLWhole(Math.abs(balanceCents))}`;
}

/** "Para cada R$ 100 que entrou, saiu R$ 105." */
export function perHundredPhrase(incomeCents: number, expenseCents: number): string | null {
  if (incomeCents <= 0) return null;
  const perHundred = Math.round((expenseCents * 100) / incomeCents);
  return `Para cada R$ 100 que entrou, saiu ${formatBRLWhole(perHundred * 100)}.`;
}

/** "Moradia, Mercado e Alimentação fora levaram 62% de tudo que saiu." */
export function topPhrase(top: ReportCategory[]): string {
  if (top.length === 0) return "Nenhum gasto com categoria neste mês.";
  const share = formatShare(top.reduce((sum, line) => sum + line.share, 0));
  return `${joinList(top.map((line) => line.name))} ${top.length === 1 ? "levou" : "levaram"} ${share} de tudo que saiu.`;
}

/** "Você gastou R$ 60,85 a mais e recebeu R$ 183,56 a mais que em outubro." */
export function comparisonSentence(comparison: Comparison): string {
  const previous = monthName(comparison.previousMonth);
  const expenseDiff = comparison.expense.currentCents - comparison.expense.previousCents;
  const incomeDiff = comparison.income.currentCents - comparison.income.previousCents;
  const same = (diff: number) => Math.abs(diff) < 100;
  if (same(expenseDiff) && same(incomeDiff)) return `Você gastou e recebeu praticamente o mesmo que em ${previous}.`;
  const part = (diff: number, verb: string) =>
    same(diff) ? `${verb} o mesmo` : `${verb} ${formatBRL(Math.abs(diff))} a ${diff > 0 ? "mais" : "menos"}`;
  return `Você ${part(expenseDiff, "gastou")} e ${part(incomeDiff, "recebeu")} que em ${previous}.`;
}

/** "Em outubro, faltou R$ 429,29." */
export function previousBalancePhrase(comparison: Comparison): string {
  const cents = comparison.balance.previousCents;
  return `Em ${monthName(comparison.previousMonth)}, ${cents >= 0 ? "sobrou" : "faltou"} ${formatBRL(Math.abs(cents))}.`;
}

/** Categorias de cada cor, na ordem do corte: vermelhas primeiro. */
export function lightGroups(categories: ReportCategory[]): { light: "vermelho" | "amarelo" | "verde"; items: ReportCategory[] }[] {
  return (["vermelho", "amarelo", "verde"] as const).map((light) => ({
    light,
    items: categories.filter((line) => line.light === light),
  }));
}

const LIGHT_GROUP_LABEL = { vermelho: "acima da média", amarelo: "na média", verde: "abaixo da média" } as const;

/** "3 categorias ficaram acima da média, 2 na média e 5 abaixo da média." */
export function lightsSentence(categories: ReportCategory[], learning: boolean): string {
  if (learning) return "Ainda estou aprendendo seu padrão. O semáforo começa quando houver um mês completo antes deste.";
  const present = lightGroups(categories).filter((group) => group.items.length > 0);
  if (present.length === 0) return "Nenhum gasto com categoria neste mês.";
  const [first, ...rest] = present;
  const parts = [
    `${plural(first.items.length, "categoria ficou", "categorias ficaram")} ${LIGHT_GROUP_LABEL[first.light]}`,
    ...rest.map((group) => `${group.items.length} ${LIGHT_GROUP_LABEL[group.light]}`),
  ];
  return `${capitalize(joinList(parts))}.`;
}

/** "6 de 7 contas pagas em dia." */
export function billsSentence(bills: ReportBill[], month: string): string {
  const total = bills.length;
  if (total === 0) return `Nenhuma conta a pagar venceu em ${monthName(month)}.`;
  const onTime = bills.filter((bill) => bill.status === "em-dia").length;
  if (onTime === total) return total === 1 ? "A conta do mês foi paga em dia." : `Todas as ${total} contas foram pagas em dia.`;
  if (total === 1) return bills[0].status === "em-aberto" ? "A conta do mês ainda não foi paga." : "A conta do mês foi paga com atraso.";
  return `${onTime} de ${total} contas pagas em dia.`;
}

/** "Venceu em 15 de nov. e foi paga 3 dias depois." */
export function billPhrase(bill: ReportBill): string {
  if (bill.status === "em-aberto") return `Venceu em ${formatShortDate(bill.dueDate)} e ainda não foi paga.`;
  if (bill.status === "com-atraso") return `Venceu em ${formatShortDate(bill.dueDate)} e foi paga ${plural(bill.daysLate, "dia", "dias")} depois.`;
  return `Paga em ${formatShortDate(bill.paidDate!)}`; // a data já termina com ponto ("7 de nov.")
}
