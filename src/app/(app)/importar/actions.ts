"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth/dal";
import { todayISO } from "@/lib/datas";
import { importSchema, safeFileName } from "@/lib/formularios";
import { MAX_FILE_BYTES, StatementError } from "@/lib/importacao/tipos";
import {
  commitImport,
  previewImport,
  type ImportOptions,
  type ImportPreview,
  type ImportResult,
} from "@/lib/servicos/importar";
import { settleBillsAutomatically } from "@/lib/servicos/contas";
import { firstError, formFields } from "@/lib/validacao";

type ReadForm = { ok: true; bytes: Uint8Array; fileName: string; options: ImportOptions } | { ok: false; error: string };

/** Confere o arquivo (tamanho, presença) e as opções. O conteúdo nunca vai para os logs. */
async function readForm(formData: FormData): Promise<ReadForm> {
  const file = formData.get("arquivo");
  if (!file || typeof file === "string" || file.size === 0) return { ok: false, error: "Escolha o arquivo do extrato." };
  if (file.size > MAX_FILE_BYTES) {
    return { ok: false, error: "O arquivo passa de 5 MB. Exporte um período menor (até alguns meses)." };
  }
  const parsed = importSchema.safeParse(formFields(formData));
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const data = parsed.data;

  const target: ImportOptions["target"] =
    data.conta === "nova"
      ? { kind: "new", name: data.nome, bank: data.banco, type: data.tipo }
      : data.conta === "existente"
        ? { kind: "existing", accountId: data.contaId }
        : null;
  return {
    ok: true,
    bytes: new Uint8Array(await file.arrayBuffer()),
    fileName: safeFileName(file.name),
    options: { target, invert: data.inverter === "auto" ? null : data.inverter === "sim", includeSimilar: data.parecidas === "1" },
  };
}

function friendlyError(error: unknown): string {
  if (error instanceof StatementError) return error.message;
  if (error instanceof Error && error.message === "Conta não encontrada.") return "Essa conta não existe mais. Escolha outra.";
  return "Não consegui ler este arquivo. Confira se é o extrato em OFX ou CSV que o banco exporta.";
}

export type PreviewResponse = { ok: true; preview: ImportPreview } | { ok: false; error: string };

/** Lê o arquivo e mostra o que vai entrar, sem gravar nada. */
export async function analisar(formData: FormData): Promise<PreviewResponse> {
  await requireUser();
  const form = await readForm(formData);
  if (!form.ok) return form;
  try {
    return { ok: true, preview: await previewImport(form.bytes, form.options, todayISO()) };
  } catch (error) {
    return { ok: false, error: friendlyError(error) };
  }
}

/** O que entrou, mais as contas a pagar que ficaram pagas com os pagamentos deste extrato. */
export type ImportOutcome = ImportResult & { billsSettled: number };

export type ImportResponse = { ok: true; result: ImportOutcome } | { ok: false; error: string };

/** Grava as movimentações novas na conta escolhida. */
export async function importar(formData: FormData): Promise<ImportResponse> {
  await requireUser();
  const form = await readForm(formData);
  if (!form.ok) return form;
  if (!form.options.target) return { ok: false, error: "Escolha de qual conta é este extrato." };
  try {
    const today = todayISO();
    const result = await commitImport(form.bytes, { ...form.options, fileName: form.fileName }, today);
    // Baixa automática: o pagamento de uma conta apareceu no extrato, a conta fica paga.
    const billsSettled = await settleBillsAutomatically(today);
    revalidatePath("/", "layout");
    return { ok: true, result: { ...result, billsSettled } };
  } catch (error) {
    return { ok: false, error: friendlyError(error) };
  }
}
