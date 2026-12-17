// Duplicatas: importar o mesmo extrato duas vezes (ou dois períodos que se sobrepõem)
// não pode contar nada em dobro. Mas dois cafés iguais no mesmo dia são dois cafés.
import { createHash } from "node:crypto";
import { normalizeText } from "@/lib/categorizacao/normalizar";
import type { StatementRow } from "./tipos";

/**
 * Impressão digital da movimentação: data + valor + descrição + qual ocorrência é
 * (o 1º café igual do dia, o 2º...). Reimportar o mesmo arquivo gera as mesmas chaves.
 */
export function dedupeKey(row: Pick<StatementRow, "date" | "amountCents" | "description">, occurrence: number): string {
  return createHash("sha256")
    .update(`${row.date}|${row.amountCents}|${normalizeText(row.description)}|${occurrence}`)
    .digest("base64url")
    .slice(0, 22);
}

export function withDedupeKeys<T extends StatementRow>(rows: T[]): (T & { dedupeKey: string })[] {
  const seen = new Map<string, number>();
  return rows.map((row) => {
    const base = `${row.date}|${row.amountCents}|${normalizeText(row.description)}`;
    const occurrence = seen.get(base) ?? 0;
    seen.set(base, occurrence + 1);
    return { ...row, dedupeKey: dedupeKey(row, occurrence) };
  });
}

export type ExistingTransaction = {
  dedupeKey: string | null;
  externalId: string | null;
  date: string;
  amountCents: number;
};

/**
 * - "duplicate": já foi importada (mesma impressão digital ou mesmo identificador do banco).
 * - "similar": já existe uma com a mesma data e valor, mas descrita de outro jeito
 *   (outro formato de arquivo, ou o banco mudou o texto). Por segurança, não entra sem você pedir.
 * - "new": nova.
 */
export type DuplicateStatus = "new" | "duplicate" | "similar";

export function findDuplicates(
  rows: (StatementRow & { dedupeKey: string })[],
  existing: ExistingTransaction[],
): DuplicateStatus[] {
  const keys = new Set(existing.map((tx) => tx.dedupeKey).filter(Boolean));
  const ids = new Set(existing.map((tx) => tx.externalId).filter(Boolean));
  const group = (date: string, amountCents: number) => `${date}|${amountCents}`;

  const available = new Map<string, number>();
  for (const tx of existing) {
    const key = group(tx.date, tx.amountCents);
    available.set(key, (available.get(key) ?? 0) + 1);
  }

  const statuses: DuplicateStatus[] = rows.map((row) =>
    keys.has(row.dedupeKey) || (row.externalId !== null && ids.has(row.externalId)) ? "duplicate" : "new",
  );
  // Cada duplicata já "usou" uma das existentes com a mesma data e valor.
  rows.forEach((row, i) => {
    if (statuses[i] !== "duplicate") return;
    const key = group(row.date, row.amountCents);
    available.set(key, (available.get(key) ?? 0) - 1);
  });
  // As que sobraram podem ser a mesma movimentação descrita de outro jeito.
  rows.forEach((row, i) => {
    if (statuses[i] !== "new") return;
    const key = group(row.date, row.amountCents);
    const left = available.get(key) ?? 0;
    if (left > 0) {
      statuses[i] = "similar";
      available.set(key, left - 1);
    }
  });
  return statuses;
}
