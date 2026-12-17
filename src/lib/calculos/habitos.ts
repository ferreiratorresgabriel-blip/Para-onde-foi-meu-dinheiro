// Hábitos que passam despercebidos: assinaturas e gastinhos pequenos e frequentes
// ("formiguinhas"), que um por um parecem nada e juntos pesam no mês.

import { ruleKey } from "@/lib/categorizacao/normalizar";
import { addDays, type ISODate } from "@/lib/datas";
import { capitalize } from "@/lib/texto";
import { sideAmount, sideOf } from "./resumo";
import type { AnalysisTx } from "./mes";

/** Até quanto um gasto conta como "pequeno" (R$ 50). */
export const SMALL_EXPENSE_CENTS = 5_000;
/** A partir de quantas vezes no mês um gastinho conta como frequente. */
export const FREQUENT_MIN_COUNT = 4;

/** Gastinhos de um mesmo lugar. `categoryId` é a categoria do primeiro deles. */
export type HabitGroup = { label: string; count: number; totalCents: number; categoryId: number | null };

/**
 * Nome curto do estabelecimento: a primeira palavra que sobra da descrição
 * ("IFOOD *PIZZA" -> "Ifood"). Se ela for curta demais para dizer algo, vem a
 * segunda junto ("APP TRANSPORTE *VIAGEM" -> "App transporte").
 */
export function merchantLabel(description: string): string | null {
  const [first, second] = ruleKey(description).split(" ");
  if (!first) return null;
  return capitalize(first.length <= 3 && second ? `${first} ${second}` : first);
}

/**
 * Gastos pequenos (até R$ 50) que se repetem no mês no mesmo lugar,
 * do grupo que mais pesou para o que menos pesou.
 */
export function smallFrequentExpenses(
  transactions: AnalysisTx[],
  options: { maxCents?: number; minCount?: number; excludeCategoryIds?: Set<number> } = {},
): HabitGroup[] {
  const maxCents = options.maxCents ?? SMALL_EXPENSE_CENTS;
  const minCount = options.minCount ?? FREQUENT_MIN_COUNT;
  const groups = new Map<string, HabitGroup>();
  for (const tx of transactions) {
    if (sideOf(tx) !== "expense" || tx.amountCents >= 0) continue;
    if (tx.categoryId !== null && options.excludeCategoryIds?.has(tx.categoryId)) continue;
    const cents = sideAmount(tx);
    if (cents > maxCents) continue;
    const label = merchantLabel(tx.description);
    if (!label) continue;
    const group = groups.get(label) ?? { label, count: 0, totalCents: 0, categoryId: tx.categoryId };
    group.count += 1;
    group.totalCents += cents;
    groups.set(label, group);
  }
  return [...groups.values()].filter((g) => g.count >= minCount).sort((a, b) => b.totalCents - a.totalCents);
}

/** Quantos dias para trás contam para achar as assinaturas ativas. */
export const SUBSCRIPTION_WINDOW_DAYS = 35;

/**
 * Assinaturas ativas (categoria "Assinaturas"): a cobrança mais recente de cada serviço
 * nos 35 dias até `until`, da mais cara para a mais barata. Olhar um pouco mais que um
 * mês dá o valor mensal certo mesmo no começo do mês, antes de todas serem cobradas.
 */
export function subscriptionCharges(transactions: AnalysisTx[], subscriptionCategoryId: number | null, until: ISODate) {
  if (subscriptionCategoryId === null) return { items: [], totalCents: 0, yearlyCents: 0 };
  const since = addDays(until, -(SUBSCRIPTION_WINDOW_DAYS - 1));
  const latest = new Map<string, { description: string; date: ISODate; cents: number }>();
  for (const tx of transactions) {
    if (tx.categoryId !== subscriptionCategoryId || sideOf(tx) !== "expense" || tx.amountCents >= 0) continue;
    if (tx.date < since || tx.date > until) continue;
    const key = ruleKey(tx.description) || tx.description;
    const seen = latest.get(key);
    if (!seen || tx.date >= seen.date) latest.set(key, { description: tx.description, date: tx.date, cents: sideAmount(tx) });
  }
  const items = [...latest.values()].sort((a, b) => b.cents - a.cents);
  const totalCents = items.reduce((sum, item) => sum + item.cents, 0);
  return { items, totalCents, yearlyCents: totalCents * 12 };
}
