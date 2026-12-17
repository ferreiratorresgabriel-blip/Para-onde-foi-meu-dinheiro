// Sistema de cores com significado fixo. As cores em si ficam em src/app/globals.css
// (tokens --color-*). Aqui ficam o significado, o texto e as classes de cada estado.
// Regra de acessibilidade: cor nunca vem sozinha; sempre há ícone e texto junto.

import type { PaymentMethod } from "@/generated/prisma/enums";

/** Semáforo dos GASTOS, comparado com a sua própria média. */
export type TrafficLight = "verde" | "amarelo" | "vermelho" | "aprendendo";

export const TRAFFIC_LIGHT_STYLE: Record<
  TrafficLight,
  { label: string; meaning: string; text: string; soft: string; fill: string; stroke: string; color: string }
> = {
  verde: {
    label: "Verde",
    meaning: "Gasto baixo: abaixo da sua média",
    text: "text-verde-tinta",
    soft: "bg-verde-fundo",
    fill: "bg-verde",
    stroke: "stroke-verde",
    color: "var(--color-verde)",
  },
  amarelo: {
    label: "Amarelo",
    meaning: "Gasto na sua média",
    text: "text-amarelo-tinta",
    soft: "bg-amarelo-fundo",
    fill: "bg-amarelo",
    stroke: "stroke-amarelo",
    color: "var(--color-amarelo)",
  },
  vermelho: {
    label: "Vermelho",
    meaning: "Gasto alto: acima da sua média",
    text: "text-vermelho-tinta",
    soft: "bg-vermelho-fundo",
    fill: "bg-vermelho",
    stroke: "stroke-vermelho",
    color: "var(--color-vermelho)",
  },
  aprendendo: {
    label: "Cinza",
    meaning: "Ainda estou aprendendo seu padrão",
    text: "text-aprendendo-tinta",
    soft: "bg-aprendendo-fundo",
    fill: "bg-aprendendo",
    stroke: "stroke-aprendendo",
    color: "var(--color-aprendendo)",
  },
};

/** Ganhos e entradas: sempre azul. */
export const INCOME_STYLE = {
  label: "Azul",
  meaning: "Dinheiro que entrou",
  text: "text-ganho-tinta",
  soft: "bg-ganho-fundo",
  fill: "bg-ganho",
  stroke: "stroke-ganho",
  color: "var(--color-ganho)",
};

/** Status das contas a pagar (cores próprias, fora do semáforo). */
export type BillStatus = "a-vencer" | "vence-hoje" | "atrasada" | "paga";

export const BILL_STATUS_STYLE: Record<BillStatus, { label: string; text: string; soft: string; fill: string }> = {
  "a-vencer": { label: "A vencer", text: "text-a-vencer-tinta", soft: "bg-a-vencer-fundo", fill: "bg-a-vencer" },
  "vence-hoje": { label: "Vence hoje", text: "text-vence-hoje-tinta", soft: "bg-vence-hoje-fundo", fill: "bg-vence-hoje" },
  atrasada: { label: "Atrasada", text: "text-atrasada-tinta", soft: "bg-atrasada-fundo", fill: "bg-atrasada" },
  paga: { label: "Paga", text: "text-ganho-tinta", soft: "bg-ganho-fundo", fill: "bg-ganho" },
};

/** Formas de pagamento: uma cor própria para cada, usada só nos gráficos. */
export const PAYMENT_METHOD_STYLE: Record<PaymentMethod, { label: string; color: string; dot: string }> = {
  PIX: { label: "Pix", color: "var(--color-pix)", dot: "bg-pix" },
  CREDIT: { label: "Crédito", color: "var(--color-credito)", dot: "bg-credito" },
  DEBIT: { label: "Débito", color: "var(--color-debito)", dot: "bg-debito" },
  TRANSFER: { label: "Transferência", color: "var(--color-transferencia)", dot: "bg-transferencia" },
  BOLETO: { label: "Boleto", color: "var(--color-boleto)", dot: "bg-boleto" },
  WITHDRAWAL: { label: "Saque", color: "var(--color-saque)", dot: "bg-saque" },
  CASH: { label: "Dinheiro", color: "var(--color-dinheiro)", dot: "bg-dinheiro" },
  OTHER: { label: "Outros", color: "var(--color-outros)", dot: "bg-outros" },
};
