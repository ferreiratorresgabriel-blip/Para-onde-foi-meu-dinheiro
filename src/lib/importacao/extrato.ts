// Porta de entrada da importação: recebe os bytes do arquivo e devolve as movimentações.
// O formato é descoberto pelo conteúdo, não pela extensão do arquivo.
import type { ISODate } from "@/lib/datas";
import { parseCsv } from "./csv";
import { decodeBytes, rejectBinary } from "./decodificar";
import { isOfx, parseOfx } from "./ofx";
import { MAX_FILE_BYTES, MAX_ROWS, StatementError, type ParsedStatement } from "./tipos";

export function parseStatement(bytes: Uint8Array, today: ISODate): ParsedStatement {
  if (bytes.length === 0) throw new StatementError("O arquivo está vazio.");
  if (bytes.length > MAX_FILE_BYTES) {
    throw new StatementError("O arquivo passa de 5 MB. Exporte um período menor (até alguns meses).");
  }
  rejectBinary(bytes);

  const text = decodeBytes(bytes);
  const statement = isOfx(text) ? parseOfx(text) : parseCsv(text, today);

  if (statement.rows.length === 0) {
    throw new StatementError("Não encontrei nenhuma movimentação neste arquivo.");
  }
  if (statement.rows.length > MAX_ROWS) {
    throw new StatementError("O arquivo tem movimentações demais. Exporte um período menor.");
  }
  return statement;
}
