// Frases curtas que acompanham cada cor do semáforo: cor nunca aparece sozinha.

import type { Villain } from "@/lib/calculos/mes";
import type { TrafficLight } from "@/lib/cores";
import { formatBRL, formatPercent } from "@/lib/dinheiro";

/** Versão curtíssima, para caber dentro de um cartão pequeno. */
export const LIGHT_SHORT: Record<TrafficLight, string> = {
  verde: "Abaixo da média",
  amarelo: "Na média",
  vermelho: "Acima da média",
  aprendendo: "Aprendendo seu padrão",
};

/** Frase do total do mês. `closed` = mês já terminou. */
export function monthLightPhrase(light: TrafficLight, spentCents: number, expectedCents: number | null, closed = false): string {
  const when = closed ? "no mês" : "até hoje";
  const gap = expectedCents === null ? 0 : Math.abs(spentCents - expectedCents);
  switch (light) {
    case "aprendendo":
      return "Ainda estou aprendendo seu padrão";
    case "verde":
      return `Gastos ${formatBRL(gap)} abaixo da média ${when}`;
    case "amarelo":
      return `Gastos na média ${when}`;
    case "vermelho":
      return `Gastos ${formatBRL(gap)} acima da média ${when}`;
  }
}

/** Frase curta de uma categoria. */
export function categoryLightPhrase(light: TrafficLight, spentCents: number, expectedCents: number | null): string {
  switch (light) {
    case "aprendendo":
      return "Aprendendo seu padrão";
    case "verde":
      return expectedCents === null || expectedCents === 0 ? "Abaixo da média" : `${formatBRL(expectedCents - spentCents)} abaixo da média`;
    case "amarelo":
      return "Na média";
    case "vermelho":
      return !expectedCents ? "Fora do seu costume" : `${formatBRL(spentCents - expectedCents)} acima da média`;
  }
}

/** Frase do limite de hoje, comparando o ritmo do mês com o limite. */
export function paceLightPhrase(light: TrafficLight, paceCents: number, freeCents: number): string {
  switch (light) {
    case "aprendendo":
      return "Ainda estou aprendendo seu padrão";
    case "verde":
      return `Seu ritmo de ${formatBRL(paceCents)} por dia cabe no limite`;
    case "amarelo":
      return `Seu ritmo de ${formatBRL(paceCents)} por dia está no limite`;
    case "vermelho":
      return freeCents <= 0
        ? "O dinheiro do mês já acabou"
        : `Seu ritmo de ${formatBRL(paceCents)} por dia passa do limite`;
  }
}

/** "R$ 40,00 a mais que em novembro" / "R$ 12,00 a menos..." / "igual a novembro". */
export function comparisonPhrase(currentCents: number, previousCents: number, previousName: string): string {
  const diff = currentCents - previousCents;
  if (Math.abs(diff) < 100) return `igual a ${previousName}`;
  return `${formatBRL(Math.abs(diff))} a ${diff > 0 ? "mais" : "menos"} que em ${previousName}`;
}

/** Por que a categoria é o "maior vilão" do mês. */
export function villainPhrase(villain: Villain): string {
  if (villain.reason === "acima-da-media") return `${formatBRL(villain.excessCents)} acima da sua média até hoje`;
  const where = `Onde mais saiu dinheiro: ${formatBRL(villain.line.totalCents)} (${formatPercent(villain.line.share)} do total)`;
  return villain.line.light === "aprendendo" ? where : `${where}, mas dentro da sua média`;
}
