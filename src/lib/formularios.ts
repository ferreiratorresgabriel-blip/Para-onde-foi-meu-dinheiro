// Esquemas dos formulários do app. Ficam fora das ações para poderem ser testados.
import { z } from "zod";
import {
  accountTypeSchema,
  entryDateSchema,
  idSchema,
  isoDateSchema,
  moneySchema,
  nameSchema,
  optionalTextSchema,
  positiveCentsSchema,
  slugSchema,
} from "@/lib/validacao";

/** Lançamento pelo "+": valor em centavos (teclado numérico), categoria, data e descrição opcional. */
export const entrySchema = z.object({
  tipo: z.enum(["gasto", "ganho"], { error: "Escolha se gastou ou recebeu." }),
  valor: positiveCentsSchema,
  categoria: slugSchema,
  descricao: optionalTextSchema,
  data: entryDateSchema,
});

/** Correção com um toque: uma categoria ou "transferência entre minhas contas". */
export const correctionSchema = z.object({
  id: idSchema,
  escolha: z.union([z.literal("transferencia"), slugSchema]),
});

export const accountSchema = z.object({
  nome: nameSchema,
  banco: z.string().trim().min(1, "Diga qual é o banco.").max(60, "Use até 60 letras."),
  tipo: accountTypeSchema,
  saldoInicial: z
    .string()
    .trim()
    .optional()
    .transform((text) => text || "0")
    .pipe(moneySchema),
  dataSaldoInicial: isoDateSchema,
});

export const balanceSchema = z.object({
  id: idSchema,
  saldo: moneySchema,
});

/** Opções da importação (o arquivo é conferido à parte). */
export const importSchema = z.discriminatedUnion("conta", [
  z.object({
    conta: z.literal("nova"),
    nome: nameSchema,
    banco: z.string().trim().min(1, "Diga qual é o banco.").max(60),
    tipo: accountTypeSchema.exclude(["CASH"]),
    inverter: z.enum(["auto", "sim", "nao"]).default("auto"),
    parecidas: z.enum(["0", "1"]).default("0"),
  }),
  z.object({
    conta: z.literal("existente"),
    contaId: idSchema,
    inverter: z.enum(["auto", "sim", "nao"]).default("auto"),
    parecidas: z.enum(["0", "1"]).default("0"),
  }),
  z.object({
    conta: z.literal("nenhuma"),
    inverter: z.enum(["auto", "sim", "nao"]).default("auto"),
    parecidas: z.enum(["0", "1"]).default("0"),
  }),
]);

/** Nome do arquivo para mostrar no histórico: sem pastas, sem caracteres de controle, curto. */
export function safeFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  const clean = base.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 80);
  return clean || "extrato";
}

/**
 * Limites do semáforo, em % da sua média. Abaixo do primeiro é verde, acima do
 * segundo é vermelho, entre os dois é amarelo.
 */
export const thresholdsSchema = z
  .object({
    verdeAbaixo: z.coerce
      .number({ error: "Digite um número." })
      .int("Use um número inteiro.")
      .min(50, "O verde precisa ser de pelo menos 50%.")
      .max(100, "O verde vai até no máximo 100%."),
    vermelhoAcima: z.coerce
      .number({ error: "Digite um número." })
      .int("Use um número inteiro.")
      .min(100, "O vermelho começa em pelo menos 100%.")
      .max(200, "O vermelho começa em no máximo 200%."),
  })
  .refine((data) => data.verdeAbaixo < data.vermelhoAcima, {
    error: "O limite do verde precisa ser menor que o do vermelho.",
  });
