import { describe, expect, it } from "vitest";
import { parseAmountCell, parseCsvDate } from "./csv";
import { decodeBytes } from "./decodificar";
import { findDuplicates, withDedupeKeys } from "./duplicatas";
import { parseStatement } from "./extrato";
import { StatementError } from "./tipos";

const today = "2026-12-17";
const utf8 = (text: string) => new TextEncoder().encode(text);

/** Codifica em Windows-1252 (só os caracteres usados nos testes). */
function cp1252(text: string): Uint8Array {
  return Uint8Array.from([...text].map((c) => {
    const code = c.charCodeAt(0);
    if (code > 255) throw new Error(`caractere fora do teste: ${c}`);
    return code;
  }));
}

const OFX_SGML = `OFXHEADER:100
DATA:OFXSGML
VERSION:102
SECURITY:NONE
ENCODING:USASCII
CHARSET:1252
COMPRESSION:NONE
OLDFILEUID:NONE
NEWFILEUID:NONE

<OFX>
<SIGNONMSGSRSV1><SONRS><STATUS><CODE>0<SEVERITY>INFO</STATUS><DTSERVER>20261217<LANGUAGE>POR</SONRS></SIGNONMSGSRSV1>
<BANKMSGSRSV1>
<STMTTRNRS>
<STMTRS>
<CURDEF>BRL
<BANKACCTFROM>
<BANKID>0341
<ACCTID>12345-6
<ACCTTYPE>CHECKING
</BANKACCTFROM>
<BANKTRANLIST>
<DTSTART>20261201
<DTEND>20261216
<STMTTRN>
<TRNTYPE>DEBIT
<DTPOSTED>20261203120000[-3:BRT]
<TRNAMT>-45.90
<FITID>A001
<MEMO>COMPRA CARTÃO DÉB PADARIA SÃO JOÃO
</STMTTRN>
<STMTTRN>
<TRNTYPE>CREDIT
<DTPOSTED>20261205
<TRNAMT>5200,00
<FITID>A002
<NAME>SALARIO
<MEMO>SALARIO EMPRESA EXEMPLO
</STMTTRN>
<STMTTRN>
<TRNTYPE>ATM
<DTPOSTED>20261209
<TRNAMT>-200.00
<FITID>A003
<NAME>SAQUE 24H
<MEMO>AG 1234
</STMTTRN>
<STMTTRN>
<TRNTYPE>OTHER
<DTPOSTED>20261210
<TRNAMT>0.00
<FITID>A004
<MEMO>INFORMATIVO
</STMTTRN>
</BANKTRANLIST>
<LEDGERBAL>
<BALAMT>1234.56
<DTASOF>20261216
</LEDGERBAL>
</STMTRS>
</STMTTRNRS>
</BANKMSGSRSV1>
</OFX>`;

describe("OFX", () => {
  it("lê OFX 1.x de banco brasileiro, em Windows-1252, com tags sem fechamento", () => {
    const statement = parseStatement(cp1252(OFX_SGML), today);
    expect(statement.format).toBe("OFX");
    expect(statement.isCard).toBe(false);
    expect(statement.bankCode).toBe("341");
    expect(statement.accountKey).toMatch(/^[0-9a-f]{32}$/);
    expect(statement.rows).toEqual([
      { date: "2026-12-03", amountCents: -4590, description: "COMPRA CARTÃO DÉB PADARIA SÃO JOÃO", externalId: "ofx:A001", ofxType: "DEBIT" },
      { date: "2026-12-05", amountCents: 520000, description: "SALARIO EMPRESA EXEMPLO", externalId: "ofx:A002", ofxType: "CREDIT" },
      { date: "2026-12-09", amountCents: -20000, description: "SAQUE 24H - AG 1234", externalId: "ofx:A003", ofxType: "ATM" },
    ]);
    expect(statement.skippedRows).toBe(1);
    expect(statement.balance).toEqual({ cents: 123456, date: "2026-12-16" });
  });

  it("a mesma conta gera sempre a mesma impressão digital, sem guardar o número", () => {
    const a = parseStatement(cp1252(OFX_SGML), today);
    const b = parseStatement(utf8(OFX_SGML.replace("CHARSET:1252", "CHARSET:NONE")), today);
    expect(a.accountKey).toBe(b.accountKey);
    expect(a.accountKey).not.toContain("12345");
  });

  it("lê OFX 2.x (XML) de cartão de crédito", () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<?OFX OFXHEADER="200" VERSION="220"?>
<OFX><CREDITCARDMSGSRSV1><CCSTMTTRNRS><CCSTMTRS>
<CURDEF>BRL</CURDEF>
<CCACCTFROM><ACCTID>5555XXXX1234</ACCTID></CCACCTFROM>
<BANKTRANLIST>
<STMTTRN><TRNTYPE>DEBIT</TRNTYPE><DTPOSTED>20261202</DTPOSTED><TRNAMT>-39.90</TRNAMT><FITID>c1</FITID><MEMO>NETFLIX.COM</MEMO></STMTTRN>
<STMTTRN><TRNTYPE>CREDIT</TRNTYPE><DTPOSTED>20261210</DTPOSTED><TRNAMT>1500.00</TRNAMT><FITID>c2</FITID><MEMO>Pagamento recebido &amp; obrigado</MEMO></STMTTRN>
</BANKTRANLIST>
</CCSTMTRS></CCSTMTTRNRS></CREDITCARDMSGSRSV1></OFX>`;
    const statement = parseStatement(utf8(xml), today);
    expect(statement.isCard).toBe(true);
    expect(statement.formatLabel).toBe("OFX de cartão de crédito");
    expect(statement.rows.map((r) => [r.amountCents, r.description])).toEqual([
      [-3990, "NETFLIX.COM"],
      [150000, "Pagamento recebido & obrigado"],
    ]);
  });

  it("não confia em FITID repetido", () => {
    const repeated = OFX_SGML.replace(/<FITID>A00\d/g, "<FITID>0");
    const statement = parseStatement(utf8(repeated), today);
    expect(statement.rows.every((row) => row.externalId === null)).toBe(true);
  });

  it("explica quando o arquivo não serve", () => {
    expect(() => parseStatement(new Uint8Array(), today)).toThrow("vazio");
    expect(() => parseStatement(utf8("%PDF-1.7 ..."), today)).toThrow(/PDF/);
    expect(() => parseStatement(Uint8Array.from([0x50, 0x4b, 0x03, 0x04, 1, 2]), today)).toThrow(/Excel/);
    expect(() => parseStatement(utf8("<OFX><BANKTRANLIST></BANKTRANLIST></OFX>"), today)).toThrow(StatementError);
    expect(() => parseStatement(utf8("só um texto qualquer sem colunas"), today)).toThrow(/colunas/);
  });
});

describe("CSV", () => {
  it("conta digital: vírgula, valores com ponto e identificador", () => {
    const csv = `Data,Valor,Identificador,Descrição
03/12/2026,-45.90,6740a1,Compra no débito - Padaria Pão Quente
05/12/2026,5200.00,6740a2,Transferência recebida - Empresa Exemplo
09/12/2026,-150.00,6740a3,Pix enviado - Maria Souza`;
    const statement = parseStatement(utf8(csv), today);
    expect(statement.formatLabel).toBe("CSV separado por vírgula");
    expect(statement.rows).toEqual([
      { date: "2026-12-03", amountCents: -4590, description: "Compra no débito - Padaria Pão Quente", externalId: "csv:6740a1", ofxType: null },
      { date: "2026-12-05", amountCents: 520000, description: "Transferência recebida - Empresa Exemplo", externalId: "csv:6740a2", ofxType: null },
      { date: "2026-12-09", amountCents: -15000, description: "Pix enviado - Maria Souza", externalId: "csv:6740a3", ofxType: null },
    ]);
  });

  it("fatura de cartão: datas ISO e compras positivas (o sinal é decidido na importação)", () => {
    const csv = `date,title,amount
2026-12-02,Ifood *Restaurante,45.90
2026-12-05,Loja Exemplo - Parcela 2/6,120.00
2026-12-10,Pagamento recebido,-850.00`;
    const statement = parseStatement(utf8(csv), today);
    expect(statement.rows.map((r) => [r.date, r.amountCents, r.description])).toEqual([
      ["2026-12-02", 4590, "Ifood *Restaurante"],
      ["2026-12-05", 12000, "Loja Exemplo - Parcela 2/6"],
      ["2026-12-10", -85000, "Pagamento recebido"],
    ]);
  });

  it("ponto e vírgula, linhas de apresentação antes do cabeçalho, valores no padrão brasileiro e saldo", () => {
    const csv = `Extrato Conta Corrente
Conta ;12345-6
Período ;01/12/2026 a 16/12/2026

Data Lançamento;Histórico;Descrição;Valor;Saldo
16/12/2026;Pix enviado ;Maria Souza;-1.234,56;2.000,00
15/12/2026;Compra no débito;Supermercado Bom Preço;-89,90;3.234,56
14/12/2026;Pix recebido;João P Silva;650,00;3.324,46`;
    const statement = parseStatement(cp1252(csv), today);
    expect(statement.formatLabel).toBe("CSV separado por ponto e vírgula");
    expect(statement.rows.map((r) => [r.date, r.amountCents, r.description])).toEqual([
      ["2026-12-16", -123456, "Pix enviado - Maria Souza"],
      ["2026-12-15", -8990, "Compra no débito - Supermercado Bom Preço"],
      ["2026-12-14", 65000, "Pix recebido - João P Silva"],
    ]);
    // Arquivo do mais novo para o mais velho: o saldo de fechamento é o da primeira linha.
    expect(statement.balance).toEqual({ cents: 200000, date: "2026-12-16" });
  });

  it("colunas separadas de crédito e débito", () => {
    const csv = `Data;Histórico;Docto.;Crédito (R$);Débito (R$);Saldo (R$)
01/12/2026;SALDO ANTERIOR;;;;1.000,00
02/12/2026;PAGTO TITULO ENERGIA;0001;;152,30;847,70
05/12/2026;TED RECEBIDA;0002;300,00;;1.147,70
05/12/2026;SALDO DO DIA;;;;1.147,70`;
    const statement = parseStatement(utf8(csv), today);
    expect(statement.rows.map((r) => [r.date, r.amountCents, r.description])).toEqual([
      ["2026-12-02", -15230, "PAGTO TITULO ENERGIA"],
      ["2026-12-05", 30000, "TED RECEBIDA"],
    ]);
    expect(statement.skippedRows).toBe(2);
    expect(statement.balance).toEqual({ cents: 114770, date: "2026-12-05" });
  });

  it("aspas, saldo em linhas próprias e coluna de tipo", () => {
    const csv = `"Data","Lançamento","Detalhes","N° documento","Valor","Tipo Lançamento"
"30/11/2026","Saldo Anterior","","","500,00","C"
"02/12/2026","Pix - Enviado","02/12 10:31 Carlos Pereira","1","120,00","D"
"03/12/2026","Pix - Recebido","03/12 09:00 Ana, Lima","2","80,00","C"
"03/12/2026","S A L D O","","","460,00","C"`;
    const statement = parseStatement(utf8(csv), today);
    expect(statement.rows.map((r) => [r.amountCents, r.description])).toEqual([
      [-12000, "Pix - Enviado - 02/12 10:31 Carlos Pereira"],
      [8000, "Pix - Recebido - 03/12 09:00 Ana, Lima"],
    ]);
    expect(statement.balance).toEqual({ cents: 46000, date: "2026-12-03" });
  });

  it("sem cabeçalho: descobre as colunas pelo conteúdo", () => {
    const csv = `02/12/2026;SUPERMERCADO BOM PRECO;-150,00
03/12/2026;PIX RECEBIDO ANA;80,00
04/12/2026;FARMACIA SAUDE;-32,50`;
    const statement = parseStatement(utf8(csv), today);
    expect(statement.rows.map((r) => [r.date, r.amountCents, r.description])).toEqual([
      ["2026-12-02", -15000, "SUPERMERCADO BOM PRECO"],
      ["2026-12-03", 8000, "PIX RECEBIDO ANA"],
      ["2026-12-04", -3250, "FARMACIA SAUDE"],
    ]);
  });

  it("valores com D/C no fim e arquivo UTF-16 com tabulação", () => {
    const csv = "Data\tDescrição\tValor\r\n02/12/2026\tCOMPRA LOJA\t50,00 D\r\n03/12/2026\tESTORNO LOJA\t50,00 C\r\n";
    const bytes = new Uint8Array(2 + csv.length * 2);
    bytes.set([0xff, 0xfe]);
    [...csv].forEach((c, i) => {
      bytes[2 + i * 2] = c.charCodeAt(0) & 0xff;
      bytes[3 + i * 2] = c.charCodeAt(0) >> 8;
    });
    const statement = parseStatement(bytes, today);
    expect(statement.formatLabel).toBe("CSV separado por tabulação");
    expect(statement.rows.map((r) => r.amountCents)).toEqual([-5000, 5000]);
  });
});

describe("leitura de datas e valores", () => {
  it("datas em vários formatos", () => {
    expect(parseCsvDate("03/12/2026", "DMY", today)).toBe("2026-12-03");
    expect(parseCsvDate("3/12/26", "DMY", today)).toBe("2026-12-03");
    expect(parseCsvDate("03.12.2026", "DMY", today)).toBe("2026-12-03");
    expect(parseCsvDate("2026-12-03T10:00:00", "DMY", today)).toBe("2026-12-03");
    expect(parseCsvDate("12/03/2026", "MDY", today)).toBe("2026-12-03");
    expect(parseCsvDate("31/02/2026", "DMY", today)).toBeNull();
    expect(parseCsvDate("Total", "DMY", today)).toBeNull();
  });

  it("sem ano: usa o mais recente que não esteja no futuro", () => {
    expect(parseCsvDate("10/12", "DMY", today)).toBe("2026-12-10");
    expect(parseCsvDate("28/12", "DMY", "2027-01-05")).toBe("2026-12-28");
  });

  it("valores", () => {
    expect(parseAmountCell("-1.234,56")).toBe(-123456);
    expect(parseAmountCell("R$ 50,00 D")).toBe(-5000);
    expect(parseAmountCell("50,00C")).toBe(5000);
    expect(parseAmountCell("+12,00")).toBe(1200);
    expect(parseAmountCell("(45,90)")).toBe(-4590);
    expect(parseAmountCell("1,234.56")).toBe(123456);
    expect(parseAmountCell("abc")).toBeNull();
    expect(parseAmountCell("")).toBeNull();
  });

  it("descobre Windows-1252 quando o arquivo não é UTF-8", () => {
    expect(decodeBytes(cp1252("PADARIA SÃO JOÃO"))).toBe("PADARIA SÃO JOÃO");
    expect(decodeBytes(utf8("PADARIA SÃO JOÃO"))).toBe("PADARIA SÃO JOÃO");
  });
});

describe("duplicatas", () => {
  const row = (date: string, amountCents: number, description: string, externalId: string | null = null) => ({
    date,
    amountCents,
    description,
    externalId,
    ofxType: null,
  });

  it("dois cafés iguais no mesmo dia são dois cafés", () => {
    const rows = withDedupeKeys([row("2026-12-03", -600, "CAFE"), row("2026-12-03", -600, "CAFE")]);
    expect(rows[0].dedupeKey).not.toBe(rows[1].dedupeKey);
    expect(findDuplicates(rows, [])).toEqual(["new", "new"]);
  });

  it("reimportar o mesmo arquivo não traz nada novo", () => {
    const first = withDedupeKeys([row("2026-12-03", -600, "CAFE"), row("2026-12-03", -600, "CAFE"), row("2026-12-04", -9000, "MERCADO")]);
    const existing = first.map((r) => ({ dedupeKey: r.dedupeKey, externalId: null, date: r.date, amountCents: r.amountCents }));
    const again = withDedupeKeys([...first.map((r) => row(r.date, r.amountCents, r.description)), row("2026-12-05", -2000, "UBER")]);
    expect(findDuplicates(again, existing)).toEqual(["duplicate", "duplicate", "duplicate", "new"]);
  });

  it("período sobreposto: só o café que faltava entra", () => {
    const old = withDedupeKeys([row("2026-12-03", -600, "CAFE")]);
    const existing = old.map((r) => ({ dedupeKey: r.dedupeKey, externalId: null, date: r.date, amountCents: r.amountCents }));
    const next = withDedupeKeys([row("2026-12-03", -600, "CAFE"), row("2026-12-03", -600, "CAFE")]);
    expect(findDuplicates(next, existing)).toEqual(["duplicate", "new"]);
  });

  it("usa o identificador do banco mesmo se o texto mudou", () => {
    const rows = withDedupeKeys([row("2026-12-03", -4590, "PADARIA PAO QUENTE LTDA", "ofx:A001")]);
    const existing = [{ dedupeKey: "outra", externalId: "ofx:A001", date: "2026-12-03", amountCents: -4590 }];
    expect(findDuplicates(rows, existing)).toEqual(["duplicate"]);
  });

  it("mesma data e valor com outra descrição fica como parecida, uma para uma", () => {
    const existing = [{ dedupeKey: "k-csv", externalId: null, date: "2026-12-03", amountCents: -4590 }];
    const rows = withDedupeKeys([
      row("2026-12-03", -4590, "COMPRA DEB PADARIA"),
      row("2026-12-03", -4590, "COMPRA DEB PADARIA 2"),
    ]);
    expect(findDuplicates(rows, existing)).toEqual(["similar", "new"]);
  });
});
