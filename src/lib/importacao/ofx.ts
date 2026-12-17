// Leitor de OFX, o formato de extrato que quase todo banco brasileiro exporta.
// Aceita o OFX 1.x (SGML, tags sem fechamento) e o OFX 2.x (XML).
// Lê só texto com expressões simples: nada de entidades externas nem código do arquivo.
import { createHash } from "node:crypto";
import { isISODate, makeDate, type ISODate } from "@/lib/datas";
import { parseBRL } from "@/lib/dinheiro";
import { normalizeText } from "@/lib/categorizacao/normalizar";
import { normalizeBankCode } from "./bancos";
import { cleanDescription, StatementError, type ParsedStatement, type StatementRow } from "./tipos";

export function isOfx(text: string): boolean {
  const head = text.slice(0, 4000);
  return /OFXHEADER\s*:/i.test(head) || /<\?OFX\b/i.test(head) || /<OFX>/i.test(head);
}

/** Pedaços entre <TAG> e </TAG>. Se o banco esqueceu o fechamento, vai até a próxima <TAG>. */
function blocks(body: string, tag: string): string[] {
  const open = new RegExp(`<${tag}>`, "gi");
  const close = new RegExp(`</${tag}>|</BANKTRANLIST>`, "i");
  const starts: number[] = [];
  for (let match = open.exec(body); match; match = open.exec(body)) starts.push(match.index + match[0].length);
  return starts.map((start, i) => {
    const chunk = body.slice(start, starts[i + 1] ?? body.length);
    const end = chunk.search(close);
    return end >= 0 ? chunk.slice(0, end) : chunk;
  });
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
    if (name[0] === "#") {
      const code = name[1].toLowerCase() === "x" ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : " ";
    }
    return ENTITIES[name.toLowerCase()] ?? whole;
  });
}

/** Valores das tags simples de um bloco: <TAG>valor. A primeira ocorrência vale. */
function leafValues(block: string): Record<string, string> {
  const values: Record<string, string> = {};
  const leaf = /<([A-Za-z0-9.]+)>([^<\r\n]*)/g;
  for (let match = leaf.exec(block); match; match = leaf.exec(block)) {
    const tag = match[1].toUpperCase();
    const value = decodeEntities(match[2]).trim();
    if (value && !(tag in values)) values[tag] = value;
  }
  return values;
}

/** "20261203120000[-3:BRT]" -> "2026-12-03" */
function ofxDate(value: string | undefined): ISODate | null {
  const match = value && /^(\d{4})(\d{2})(\d{2})/.exec(value);
  if (!match) return null;
  const date = makeDate(Number(match[1]), Number(match[2]), Number(match[3]));
  return isISODate(date) ? date : null;
}

/** NAME e MEMO: muitos bancos repetem a mesma coisa nos dois; junta só quando somam informação. */
function describe(fields: Record<string, string>): string {
  const name = cleanDescription(fields.NAME ?? "");
  const memo = cleanDescription(fields.MEMO ?? "");
  if (!name || !memo) return name || memo || "Sem descrição";
  const n = normalizeText(name);
  const m = normalizeText(memo);
  if (m.includes(n)) return memo;
  if (n.includes(m)) return name;
  return cleanDescription(`${name} - ${memo}`);
}

export function parseOfx(text: string): ParsedStatement {
  const start = text.search(/<OFX>/i);
  if (start < 0) throw new StatementError("Este OFX está incompleto: não achei o começo do extrato.");
  const body = text.slice(start);

  const rows: StatementRow[] = [];
  let skippedRows = 0;
  for (const block of blocks(body, "STMTTRN")) {
    const fields = leafValues(block);
    const date = ofxDate(fields.DTPOSTED ?? fields.DTUSER);
    const amountCents = fields.TRNAMT ? parseBRL(fields.TRNAMT) : null;
    if (!date || amountCents === null || amountCents === 0) {
      skippedRows++;
      continue;
    }
    rows.push({
      date,
      amountCents,
      description: describe(fields),
      externalId: fields.FITID ? `ofx:${fields.FITID.slice(0, 100)}` : null,
      ofxType: fields.TRNTYPE?.toUpperCase().slice(0, 20) ?? null,
    });
  }

  // Alguns bancos repetem o FITID: aí ele não serve para achar duplicadas.
  const ids = rows.map((row) => row.externalId).filter(Boolean);
  if (new Set(ids).size !== ids.length) for (const row of rows) row.externalId = null;

  const ledger = leafValues(blocks(body, "LEDGERBAL")[0] ?? "");
  const balanceCents = ledger.BALAMT ? parseBRL(ledger.BALAMT) : null;
  const balanceDate = ofxDate(ledger.DTASOF);

  const isCard = /<CCSTMTRS>|<CCACCTFROM>/i.test(body) ? true : /<BANKACCTFROM>/i.test(body) ? false : null;
  const account = leafValues(blocks(body, isCard ? "CCACCTFROM" : "BANKACCTFROM")[0] ?? "");
  const bankCode = normalizeBankCode(account.BANKID);
  const accountId = (account.ACCTID ?? "").replace(/[^0-9a-z]/gi, "");
  const accountKey = accountId
    ? createHash("sha256").update(`ofx|${bankCode ?? ""}|${accountId}`).digest("hex").slice(0, 32)
    : null;

  return {
    format: "OFX",
    formatLabel: isCard ? "OFX de cartão de crédito" : "OFX",
    rows,
    balance: balanceCents !== null && balanceDate ? { cents: balanceCents, date: balanceDate } : null,
    isCard,
    accountKey,
    bankCode,
    skippedRows,
  };
}
