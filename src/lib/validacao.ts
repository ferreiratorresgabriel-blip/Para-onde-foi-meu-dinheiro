// Validação das entradas dos formulários (zod). Toda ação do servidor passa por aqui:
// nada que vem do navegador é usado sem conferir formato e limites.
import { z } from "zod";
import { addDays, isISODate, todayISO } from "@/lib/datas";
import { parseBRL } from "@/lib/dinheiro";

/** Valor máximo aceito num lançamento ou saldo: R$ 10 milhões. */
export const MAX_CENTS = 1_000_000_000;

export const idSchema = z.coerce.number().int().positive().max(2_147_483_647);

export const slugSchema = z.string().regex(/^[a-z][a-z-]{1,39}$/, "Categoria inválida.");

export const isoDateSchema = z.string().refine(isISODate, "Data inválida.");

/** Data de um lançamento: até 5 anos para trás e no máximo hoje. */
export const entryDateSchema = isoDateSchema.refine(
  (date) => date <= todayISO() && date >= addDays(todayISO(), -5 * 366),
  "Escolha uma data entre os últimos 5 anos e hoje.",
);

/** Centavos positivos, vindos do teclado numérico do "+" ("2550" = R$ 25,50). */
export const positiveCentsSchema = z.coerce
  .number({ error: "Digite o valor." })
  .int("Digite o valor.")
  .min(1, "Digite o valor.")
  .max(MAX_CENTS, "Valor alto demais.");

/** Valor digitado em reais ("1.234,56", "-50"), convertido para centavos. */
export const moneySchema = z
  .string()
  .trim()
  .min(1, "Digite o valor.")
  .transform((text, ctx) => {
    const cents = parseBRL(text);
    if (cents === null || Math.abs(cents) > MAX_CENTS) {
      ctx.addIssue({ code: "custom", message: "Valor inválido. Use o formato 1.234,56." });
      return z.NEVER;
    }
    return cents;
  });

export const nameSchema = z.string().trim().min(1, "Dê um nome.").max(60, "Use até 60 letras.");

export const accountTypeSchema = z.enum(["CHECKING", "SAVINGS", "CREDIT_CARD", "CASH", "INVESTMENT"], {
  error: "Escolha o tipo da conta.",
});

export const optionalTextSchema = z
  .string()
  .trim()
  .max(120, "Use até 120 letras.")
  .optional()
  .transform((text) => text || undefined);

/** Lê um FormData como objeto simples (só campos de texto). */
export function formFields(formData: FormData): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const [key, value] of formData.entries()) {
    if (typeof value === "string") fields[key] = value;
  }
  return fields;
}

/** Primeira mensagem de erro do zod, pronta para mostrar. */
export function firstError(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Confira os dados e tente de novo.";
}

const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

/** Mês vindo do endereço (?mes=AAAA-MM). Inválido ou no futuro: vale o mês atual. */
export function monthFromQuery(value: unknown, current: string): string {
  return typeof value === "string" && MONTH_PATTERN.test(value) && value <= current ? value : current;
}
