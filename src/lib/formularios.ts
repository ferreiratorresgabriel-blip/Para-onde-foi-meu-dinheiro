// Esquemas dos formulários do app. Ficam fora das ações para poderem ser testados.
import { z } from "zod";
import { addDays, todayISO } from "@/lib/datas";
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

/** Lançamento pelo "+": valor em centavos, categoria, data, forma de pagamento e descrição opcional. */
export const entrySchema = z.object({
  tipo: z.enum(["gasto", "ganho"], { error: "Escolha se gastou ou recebeu." }),
  valor: positiveCentsSchema,
  categoria: slugSchema,
  forma: z.enum(["CASH", "PIX", "DEBIT", "CREDIT", "TRANSFER"], { error: "Escolha a forma de pagamento." }).default("CASH"),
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

/** Caixinha marcada no formulário ("on") vira true; desmarcada nem chega (vira false). */
const checkboxSchema = z
  .string()
  .optional()
  .transform((value) => value === "on" || value === "1");

/** Quantos dias antes avisar: "nao" desliga os lembretes desta conta. */
export const remindOptionSchema = z.union([
  z.literal("nao"),
  z.coerce.number({ error: "Escolha quando avisar." }).int().min(0, "Escolha quando avisar.").max(15, "Avise com até 15 dias."),
]);

/** Conta a pagar: o cadastro rápido e a edição usam o mesmo formulário. */
export const billSchema = z.object({
  nome: nameSchema,
  valor: moneySchema.refine((cents) => cents > 0, "Digite um valor maior que zero."),
  vencimento: isoDateSchema.refine((date) => {
    const today = todayISO();
    return date >= addDays(today, -366) && date <= addDays(today, 3 * 366);
  }, "Escolha um vencimento entre o ano passado e os próximos 3 anos."),
  repete: checkboxSchema,
  avisar: remindOptionSchema,
  fatura: checkboxSchema,
});

/** Hora dos lembretes (horário de Brasília) e com quantos dias de antecedência avisar as contas novas. */
export const remindersSettingsSchema = z.object({
  hora: z.coerce.number({ error: "Escolha a hora." }).int().min(5, "Escolha entre 5h e 21h.").max(21, "Escolha entre 5h e 21h."),
  diasAntes: z.coerce.number({ error: "Escolha os dias." }).int().min(0).max(15, "Avise com até 15 dias."),
});

/** Chaves de criptografia do aparelho, em base64url. */
const pushKeySchema = z.string().min(8).max(200).regex(/^[A-Za-z0-9_-]+=*$/);

/** O que o navegador entrega ao aceitar as notificações (PushSubscription.toJSON()). */
export const pushSubscriptionSchema = z.object({
  endpoint: z
    .string()
    .max(1000)
    .refine((value) => {
      try {
        return new URL(value).protocol === "https:";
      } catch {
        return false;
      }
    }, "Endereço do aparelho inválido."),
  keys: z.object({ p256dh: pushKeySchema, auth: pushKeySchema }),
});
