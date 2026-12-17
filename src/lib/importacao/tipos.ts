// Formato comum dos extratos lidos (OFX ou CSV), antes de ir para o banco de dados.
import type { ISODate } from "@/lib/datas";

export type StatementRow = {
  date: ISODate;
  /** Negativo = saiu. */
  amountCents: number;
  description: string;
  /** Identificador do banco (FITID do OFX, "Identificador" do CSV), quando confiável. */
  externalId: string | null;
  /** TRNTYPE do OFX. */
  ofxType: string | null;
};

export type ParsedStatement = {
  format: "OFX" | "CSV";
  /** Como o arquivo foi entendido, em português: "OFX", "CSV separado por ponto e vírgula"... */
  formatLabel: string;
  rows: StatementRow[];
  /** Saldo informado pelo banco no fim do extrato. */
  balance: { cents: number; date: ISODate } | null;
  /** É extrato de cartão de crédito? (null = não dá para saber) */
  isCard: boolean | null;
  /** Impressão digital (hash) do banco + conta, para reconhecer a conta da próxima vez. */
  accountKey: string | null;
  /** Código do banco (COMPE), quando o arquivo informa. */
  bankCode: string | null;
  /** Linhas ignoradas: saldos, linhas sem data ou sem valor. */
  skippedRows: number;
};

/** Erro com mensagem pronta para mostrar na tela. */
export class StatementError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StatementError";
  }
}

/** Limites de segurança para não travar o app com arquivos gigantes. */
export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_ROWS = 20_000;
export const MAX_DESCRIPTION = 200;

/** Junta espaços e corta descrições muito longas. */
export function cleanDescription(text: string): string {
  return text
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_DESCRIPTION);
}
