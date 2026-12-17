// Arquivos de exemplo para testar a importação sem usar dados de verdade.
// As datas são relativas a hoje, para as movimentações caírem no mês atual.
// Banco, conta e pessoas são inventados.
import { addDays, type ISODate } from "@/lib/datas";

type SampleRow = { daysAgo: number; cents: number; text: string; type: string };

/** Conta corrente do "Banco Gama": salário, contas da casa, Pix, saque, aplicação e dois sem categoria. */
const CHECKING: SampleRow[] = [
  { daysAgo: 33, cents: 480000, text: "CRÉDITO SALÁRIO EMPRESA ALFA", type: "CREDIT" },
  { daysAgo: 32, cents: -65000, text: "PAG BOLETO CONDOMÍNIO RESIDENCIAL", type: "PAYMENT" },
  { daysAgo: 31, cents: -31245, text: "COMPRA CARTÃO DEB SUPERMERCADO BOM PREÇO", type: "POS" },
  { daysAgo: 30, cents: -15000, text: "PIX ENVIADO - MARIA DE SOUZA", type: "DEBIT" },
  { daysAgo: 29, cents: -135000, text: "PAGAMENTO FATURA CARTÃO", type: "PAYMENT" },
  { daysAgo: 27, cents: -20000, text: "SAQUE BANCO24HORAS", type: "ATM" },
  { daysAgo: 25, cents: -1890, text: "PAG*CASA DO PÃO", type: "POS" },
  { daysAgo: 22, cents: -50000, text: "APLICAÇÃO CDB", type: "DEBIT" },
  { daysAgo: 20, cents: -6430, text: "FARMÁCIA BEM ESTAR", type: "POS" },
  { daysAgo: 18, cents: -2350, text: "UBER *TRIP", type: "POS" },
  { daysAgo: 15, cents: 20000, text: "PIX RECEBIDO - JOAO PEREIRA", type: "CREDIT" },
  { daysAgo: 12, cents: -4500, text: "PAG*BAZAR DA ESQUINA", type: "POS" },
  { daysAgo: 10, cents: -18722, text: "DÉB AUTOMÁTICO ENERGIA ELÉTRICA", type: "DIRECTDEBIT" },
  { daysAgo: 8, cents: -3290, text: "TARIFA PACOTE SERVIÇOS", type: "FEE" },
  { daysAgo: 6, cents: 30000, text: "RESGATE CDB", type: "CREDIT" },
  { daysAgo: 4, cents: 312, text: "REND PAGO APLIC AUT", type: "INT" },
  { daysAgo: 2, cents: -5800, text: "COMPRA CARTÃO DEB RESTAURANTE SABOR CASEIRO", type: "POS" },
];

/** Saldo da conta antes da primeira movimentação do exemplo. */
const OPENING_BALANCE = 100000;

/** Fatura de cartão em CSV, com as compras positivas (como vários bancos exportam). */
const CARD: { daysAgo: number; amount: string; title: string }[] = [
  { daysAgo: 28, amount: "-1350.00", title: "Pagamento recebido" },
  { daysAgo: 26, amount: "234.50", title: "Mercado Sao Jorge" },
  { daysAgo: 24, amount: "55.90", title: "Netflix.com" },
  { daysAgo: 21, amount: "180.00", title: "Posto Avenida" },
  { daysAgo: 19, amount: "99.90", title: "Loja de Roupas Estilo - Parcela 2/6" },
  { daysAgo: 17, amount: "75.00", title: "Mp *Artesanato Silva" },
  { daysAgo: 14, amount: "62.40", title: "Ifood *Restaurante" },
  { daysAgo: 11, amount: "-99.90", title: "Estorno - Loja de Roupas Estilo" },
  { daysAgo: 9, amount: "48.00", title: "Cinema Shopping Centro" },
  { daysAgo: 5, amount: "32.80", title: "Farmacia Popular Centro" },
  { daysAgo: 3, amount: "19.70", title: "Uber *Trip" },
];

const ofxDate = (date: ISODate) => `${date.replaceAll("-", "")}120000[-3:BRT]`;
const decimal = (cents: number) => (cents / 100).toFixed(2);

/** Texto em windows-1252 (o que muitos bancos brasileiros usam no OFX). */
function windows1252(text: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(text, (char) => {
    const code = char.charCodeAt(0);
    if (code > 0xff) throw new Error("Caractere fora do windows-1252 no exemplo.");
    return code;
  });
}

export function sampleOfx(today: ISODate): Uint8Array<ArrayBuffer> {
  const rows = CHECKING.map((row, index) => ({ ...row, date: addDays(today, -row.daysAgo), id: `GAMA${index + 1}` }));
  const balance = OPENING_BALANCE + rows.reduce((sum, row) => sum + row.cents, 0);
  const transactions = rows
    .map(
      (row) =>
        `<STMTTRN>\r\n<TRNTYPE>${row.type}\r\n<DTPOSTED>${ofxDate(row.date)}\r\n<TRNAMT>${decimal(row.cents)}\r\n<FITID>${row.id}-${row.date}\r\n<MEMO>${row.text}\r\n</STMTTRN>`,
    )
    .join("\r\n");

  const text = [
    "OFXHEADER:100",
    "DATA:OFXSGML",
    "VERSION:102",
    "SECURITY:NONE",
    "ENCODING:USASCII",
    "CHARSET:1252",
    "COMPRESSION:NONE",
    "OLDFILEUID:NONE",
    "NEWFILEUID:NONE",
    "",
    "<OFX>",
    "<SIGNONMSGSRSV1><SONRS><STATUS><CODE>0<SEVERITY>INFO</STATUS>",
    `<DTSERVER>${ofxDate(today)}<LANGUAGE>POR<FI><ORG>Banco Gama<FID>999</FI></SONRS></SIGNONMSGSRSV1>`,
    "<BANKMSGSRSV1><STMTTRNRS><TRNUID>1<STATUS><CODE>0<SEVERITY>INFO</STATUS>",
    "<STMTRS><CURDEF>BRL",
    "<BANKACCTFROM><BANKID>999<ACCTID>12345-6<ACCTTYPE>CHECKING</BANKACCTFROM>",
    `<BANKTRANLIST><DTSTART>${ofxDate(rows[0].date)}<DTEND>${ofxDate(today)}`,
    transactions,
    "</BANKTRANLIST>",
    `<LEDGERBAL><BALAMT>${decimal(balance)}<DTASOF>${ofxDate(today)}</LEDGERBAL>`,
    "</STMTRS></STMTTRNRS></BANKMSGSRSV1>",
    "</OFX>",
    "",
  ].join("\r\n");
  return windows1252(text);
}

export function sampleCardCsv(today: ISODate): string {
  const lines = [...CARD]
    .sort((a, b) => b.daysAgo - a.daysAgo)
    .map((row) => `${addDays(today, -row.daysAgo)},${row.title},${row.amount}`);
  return ["date,title,amount", ...lines, ""].join("\n");
}
