// Leitor de CSV de extratos. Cada banco exporta de um jeito: aqui descobrimos sozinhos
// o separador, a linha de cabeçalho, as colunas (data, descrição, valor, crédito/débito,
// saldo), o formato das datas e dos valores. Linhas de saldo e de total são ignoradas.
import { addDays, isISODate, makeDate, type ISODate } from "@/lib/datas";
import { parseBRL } from "@/lib/dinheiro";
import { normalizeText } from "@/lib/categorizacao/normalizar";
import { cleanDescription, MAX_ROWS, StatementError, type ParsedStatement, type StatementRow } from "./tipos";

const DELIMITERS = [
  { char: ";", label: "ponto e vírgula" },
  { char: ",", label: "vírgula" },
  { char: "\t", label: "tabulação" },
  { char: "|", label: "barra vertical" },
];

/** Conta o separador fora das aspas. */
function countOutsideQuotes(line: string, char: string): number {
  let count = 0;
  let inQuotes = false;
  for (const c of line) {
    if (c === '"') inQuotes = !inQuotes;
    else if (c === char && !inQuotes) count++;
  }
  return count;
}

/** O separador certo aparece o mesmo número de vezes na maioria das linhas. */
export function detectDelimiter(text: string): (typeof DELIMITERS)[number] {
  const lines = text.split(/\r?\n/).filter((line) => line.trim()).slice(0, 40);
  let best = { delimiter: DELIMITERS[0], score: 0 };
  for (const delimiter of DELIMITERS) {
    const counts = lines.map((line) => countOutsideQuotes(line, delimiter.char)).filter((n) => n > 0);
    if (counts.length === 0) continue;
    const frequency = new Map<number, number>();
    for (const n of counts) frequency.set(n, (frequency.get(n) ?? 0) + 1);
    const score = Math.max(...frequency.values());
    if (score > best.score) best = { delimiter, score };
  }
  if (best.score === 0) {
    throw new StatementError("Não consegui separar as colunas deste arquivo. Ele precisa ser um CSV ou um OFX.");
  }
  return best.delimiter;
}

/** CSV de verdade: aspas, aspas dobradas ("") e quebras de linha dentro das aspas. */
export function parseDelimited(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  const endRow = () => {
    row.push(field);
    if (row.some((cell) => cell.trim() !== "")) rows.push(row.map((cell) => cell.trim()));
    row = [];
    field = "";
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c !== '"') field += c;
      else if (text[i + 1] === '"') {
        field += '"';
        i++;
      } else inQuotes = false;
    } else if (c === '"' && field.trim() === "") {
      inQuotes = true;
      field = "";
    } else if (c === delimiter) {
      row.push(field);
      field = "";
    } else if (c === "\n") {
      endRow();
      if (rows.length > MAX_ROWS + 50) throw new StatementError("O arquivo tem linhas demais. Exporte um período menor.");
    } else if (c !== "\r") {
      field += c;
    }
  }
  if (field || row.length) endRow();
  return rows;
}

// ---- Colunas ----

type Role = "date" | "balance" | "type" | "credit" | "debit" | "amount" | "id" | "installment" | "description";

/** Nomes de coluna conhecidos (já simplificados). A ordem importa: "data lançamento" é data, não descrição. */
const ROLE_NAMES: [Role, string[]][] = [
  ["date", ["data", "date", "dt lancamento", "dt", "dia"]],
  ["balance", ["saldo", "balance"]],
  ["type", ["tipo", "natureza", "d c", "c d", "dc", "cd", "credito debito", "debito credito"]],
  ["credit", ["credito", "creditos", "entrada", "entradas", "credit", "valor credito"]],
  ["debit", ["debito", "debitos", "saida", "saidas", "debit", "valor debito"]],
  ["amount", ["valor", "amount", "quantia", "montante", "value"]],
  ["id", ["identificador", "id", "fitid", "id transacao", "id da transacao", "transaction id"]],
  ["installment", ["parcela", "parcelas", "installment"]],
  [
    "description",
    ["descricao", "description", "historico", "lancamento", "lancamentos", "title", "titulo", "estabelecimento",
      "detalhes", "detalhe", "memo", "nome", "favorecido", "complemento", "transacao", "local"],
  ],
];

function roleOf(cell: string): Role | null {
  const name = normalizeText(cell);
  if (!name) return null;
  for (const [role, names] of ROLE_NAMES) {
    if (names.some((known) => name === known || name.startsWith(`${known} `))) return role;
  }
  return null;
}

type Columns = {
  date: number;
  descriptions: number[];
  amount?: number;
  credit?: number;
  debit?: number;
  balance?: number;
  id?: number;
  type?: number;
};

function columnsFromHeader(cells: string[]): Columns | null {
  const found: Partial<Record<Exclude<Role, "description">, number>> = {};
  const descriptions: number[] = [];
  cells.forEach((cell, index) => {
    const role = roleOf(cell);
    if (role === "description") descriptions.push(index);
    else if (role && found[role] === undefined) found[role] = index;
  });
  if (found.date === undefined) return null;
  if (found.amount === undefined && found.credit === undefined && found.debit === undefined) return null;
  return { ...found, date: found.date, descriptions };
}

// ---- Datas e valores ----

type DateOrder = "DMY" | "MDY";
const NUMERIC_DATE = /^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2}|\d{4}))?(?:$|[\sT])/;
const ISO_DATE = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:$|[\sT])/;

/** No Brasil é dia/mês; só vira mês/dia se o arquivo mostrar um "dia" maior que 12 na segunda posição. */
function detectDateOrder(values: string[]): DateOrder {
  let dayFirst = false;
  let monthFirst = false;
  for (const value of values) {
    const match = NUMERIC_DATE.exec(value.trim());
    if (!match) continue;
    if (Number(match[1]) > 12) dayFirst = true;
    if (Number(match[2]) > 12) monthFirst = true;
  }
  return monthFirst && !dayFirst ? "MDY" : "DMY";
}

export function parseCsvDate(raw: string, order: DateOrder, today: ISODate): ISODate | null {
  const value = raw.trim();
  const iso = ISO_DATE.exec(value);
  if (iso) {
    const date = makeDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));
    return isISODate(date) ? date : null;
  }
  const match = NUMERIC_DATE.exec(value);
  if (!match) return null;
  const [first, second] = [Number(match[1]), Number(match[2])];
  const [day, month] = order === "DMY" ? [first, second] : [second, first];
  let year: number;
  if (match[3]) {
    year = Number(match[3]);
    if (year < 100) year += 2000;
  } else {
    // Sem ano (algumas faturas): o mais recente que não esteja no futuro.
    year = Number(today.slice(0, 4));
    const candidate = makeDate(year, month, day);
    if (isISODate(candidate) && candidate > addDays(today, 7)) year -= 1;
  }
  const date = makeDate(year, month, day);
  return isISODate(date) ? date : null;
}

/** "-1.234,56", "1234.56", "R$ 50,00 D", "50,00C", "+12,00", "(45,90)". */
export function parseAmountCell(raw: string | undefined): number | null {
  let text = (raw ?? "").trim();
  if (!text) return null;
  let debit = false;
  const marker = /\s*([DC])$/i.exec(text);
  if (marker && /\d/.test(text.slice(0, marker.index))) {
    debit = marker[1].toUpperCase() === "D";
    text = text.slice(0, marker.index);
  }
  text = text.replace(/^BRL\s*/i, "").replace(/^\+\s*/, "");
  const cents = parseBRL(text);
  if (cents === null) return null;
  return debit ? -Math.abs(cents) : cents;
}

const DEBIT_TYPES = new Set(["d", "db", "deb", "debito", "saida", "debit", "despesa"]);
const BALANCE_LINE = /^(saldo|s a l d o)\b|saldo anterior|saldo do dia|saldo final/;
const TOTAL_LINES = new Set(["total", "subtotal", "total geral", "total da fatura", "total de creditos", "total de debitos"]);

/** Sem cabeçalho: descobre as colunas pelo conteúdo (coluna de datas, de valores, de texto). */
function inferColumns(rows: string[][], today: ISODate): Columns | null {
  const sample = rows.filter((row) => row.length >= 2).slice(0, 30);
  if (sample.length === 0) return null;
  const width = Math.max(...sample.map((row) => row.length));
  const share = (index: number, test: (cell: string) => boolean) =>
    sample.filter((row) => row[index] && test(row[index])).length / sample.length;

  const kinds = Array.from({ length: width }, (_, index) => ({
    index,
    date: share(index, (cell) => parseCsvDate(cell, "DMY", today) !== null),
    money: share(index, (cell) => /\d/.test(cell) && parseAmountCell(cell) !== null),
    text: share(index, (cell) => /[a-z]{3}/i.test(cell)),
  }));
  const dateColumn = kinds.find((kind) => kind.date >= 0.8);
  if (!dateColumn) return null;
  const moneyColumns = kinds.filter((kind) => kind.index !== dateColumn.index && kind.date < 0.5 && kind.money >= 0.8);
  if (moneyColumns.length === 0) return null;
  const descriptions = kinds
    .filter((kind) => kind.index !== dateColumn.index && kind.text >= 0.5 && !moneyColumns.includes(kind))
    .map((kind) => kind.index);
  return {
    date: dateColumn.index,
    amount: moneyColumns[0].index,
    balance: moneyColumns[1]?.index,
    descriptions,
  };
}

export function parseCsv(text: string, today: ISODate): ParsedStatement {
  const delimiter = detectDelimiter(text);
  const table = parseDelimited(text, delimiter.char);

  let columns: Columns | null = null;
  let firstDataRow = 0;
  for (let i = 0; i < Math.min(table.length, 40); i++) {
    columns = columnsFromHeader(table[i]);
    if (columns) {
      firstDataRow = i + 1;
      break;
    }
  }
  if (!columns) columns = inferColumns(table, today);
  if (!columns) {
    throw new StatementError(
      "Não encontrei as colunas de data e valor neste CSV. Confira se é o extrato exportado pelo banco.",
    );
  }

  const cols = columns;
  const dataRows = table.slice(firstDataRow);
  const order = detectDateOrder(dataRows.map((row) => row[cols.date] ?? ""));

  const rows: StatementRow[] = [];
  const balances: number[] = [];
  const balanceLines: number[] = [];
  let skippedRows = 0;

  for (const cells of dataRows) {
    const date = parseCsvDate(cells[cols.date] ?? "", order, today);
    if (!date) {
      skippedRows++;
      continue;
    }
    const description =
      cleanDescription(cols.descriptions.map((index) => cells[index] ?? "").filter(Boolean).join(" - ")) ||
      "Sem descrição";
    const normalized = normalizeText(description);

    let amountCents: number | null;
    if (cols.amount !== undefined) {
      amountCents = parseAmountCell(cells[cols.amount]);
    } else {
      const credit = parseAmountCell(cols.credit !== undefined ? cells[cols.credit] : undefined);
      const debit = parseAmountCell(cols.debit !== undefined ? cells[cols.debit] : undefined);
      amountCents = credit === null && debit === null ? null : Math.abs(credit ?? 0) - Math.abs(debit ?? 0);
    }

    if (BALANCE_LINE.test(normalized) || TOTAL_LINES.has(normalized)) {
      // "Saldo anterior" é o do começo; os outros (saldo do dia, saldo final) servem de saldo de fechamento.
      if (amountCents !== null && BALANCE_LINE.test(normalized) && !normalized.includes("anterior")) {
        balanceLines.push(amountCents);
      }
      skippedRows++;
      continue;
    }
    if (amountCents === null || amountCents === 0) {
      skippedRows++;
      continue;
    }
    if (cols.type !== undefined && amountCents > 0 && DEBIT_TYPES.has(normalizeText(cells[cols.type] ?? ""))) {
      amountCents = -amountCents;
    }

    if (cols.balance !== undefined) {
      const balance = parseAmountCell(cells[cols.balance]);
      if (balance !== null) balances.push(balance);
    }
    const id = cols.id !== undefined ? cells[cols.id] : "";
    rows.push({
      date,
      amountCents,
      description,
      externalId: id ? `csv:${id.slice(0, 100)}` : null,
      ofxType: null,
    });
  }

  const ids = rows.map((row) => row.externalId).filter(Boolean);
  if (new Set(ids).size !== ids.length) for (const row of rows) row.externalId = null;

  return {
    format: "CSV",
    formatLabel: `CSV separado por ${delimiter.label}`,
    rows,
    balance: closingBalance(rows, balances.length > 0 ? balances : balanceLines),
    isCard: null,
    accountKey: null,
    bankCode: null,
    skippedRows,
  };
}

/**
 * Saldo no fim do período: o último em ordem de data. O arquivo pode vir do mais
 * velho para o mais novo ou ao contrário.
 */
function closingBalance(rows: StatementRow[], balances: number[]): ParsedStatement["balance"] {
  if (rows.length === 0 || balances.length === 0) return null;
  const ascending = rows[0].date <= rows[rows.length - 1].date;
  return {
    cents: ascending ? balances[balances.length - 1] : balances[0],
    date: ascending ? rows[rows.length - 1].date : rows[0].date,
  };
}
