import { describe, expect, it } from "vitest";
import type { AccountType, PaymentMethod } from "@/generated/prisma/enums";
import {
  categorize,
  detectPaymentMethod,
  findRefundOrigin,
  findRule,
  matchKeyword,
  parseInstallment,
  type LearnedRule,
} from "./classificar";
import { containsWords, normalizeText, removeWords, ruleKey } from "./normalizar";

/** Atalho: categoriza como no import (detecta a forma de pagamento antes). */
function guess(description: string, amountCents: number, accountType: AccountType = "CHECKING", rules: LearnedRule[] = []) {
  const paymentMethod = detectPaymentMethod({ description, amountCents, accountType });
  return { paymentMethod, ...categorize({ description, amountCents, accountType, paymentMethod }, rules) };
}

describe("normalização das descrições", () => {
  it("tira acentos, pontuação e maiúsculas", () => {
    expect(normalizeText("Pão de Açúcar*Loja 12")).toBe("pao de acucar loja 12");
    expect(normalizeText("  IFD*RESTAURANTE  SABOR ")).toBe("ifd restaurante sabor");
  });

  it("chave da regra ignora números, códigos e palavras genéricas", () => {
    expect(ruleKey("PIX ENVIADO MARIA SOUZA 123.456.789-00")).toBe("maria souza");
    expect(ruleKey("Pix enviado para Maria Souza")).toBe("maria souza");
    expect(ruleKey("UBER *TRIP 2XKJH")).toBe("uber trip");
    expect(ruleKey("CELULAR NOVO PARC 03/10")).toBe("celular novo");
    expect(ruleKey("PAG*JOSEFINA ME")).toBe("josefina");
    expect(ruleKey("PIX ENVIADO")).toBe("");
    expect(ruleKey("0042 12/03")).toBe("");
  });

  it("procura palavras juntas e na ordem", () => {
    expect(containsWords(["mp", "mercado", "joao"], ["mercado", "joao"])).toBe(true);
    expect(containsWords(["mercado", "do", "joao"], ["mercado", "joao"])).toBe(false);
    expect(containsWords(["barbearia"], ["bar"])).toBe(false);
    expect(containsWords(["netflixcom"], ["netflix"], true)).toBe(true);
    expect(removeWords(["mercado", "pago", "padaria"], ["mercado", "pago"])).toEqual(["padaria"]);
  });
});

describe("forma de pagamento", () => {
  const method = (description: string, amountCents = -1000, accountType: AccountType = "CHECKING", ofxType?: string) =>
    detectPaymentMethod({ description, amountCents, accountType, ofxType });

  it("reconhece pelo texto do extrato", () => {
    expect(method("PIX ENVIADO MARIA SOUZA")).toBe<PaymentMethod>("PIX");
    expect(method("Pix recebido de Ana", 5000)).toBe("PIX");
    expect(method("SAQUE BANCO 24H")).toBe("WITHDRAWAL");
    expect(method("PAGTO TITULO ENERGIA")).toBe("BOLETO");
    expect(method("TED RECEBIDA ANA LIMA", 30000)).toBe("TRANSFER");
    expect(method("COMPRA CARTAO DEB SUPERMERCADO")).toBe("DEBIT");
    expect(method("DEB AUTOM INTERNET")).toBe("DEBIT");
  });

  it("usa o tipo da conta e o TRNTYPE do OFX", () => {
    expect(method("IFOOD *RESTAURANTE", -4500, "CREDIT_CARD")).toBe("CREDIT");
    expect(method("Pagamento recebido", 120000, "CREDIT_CARD")).toBe("TRANSFER");
    expect(method("Estorno de pagamento", 5000, "CREDIT_CARD")).toBe("CREDIT");
    expect(method("FEIRA", -3000, "CASH")).toBe("CASH");
    expect(method("RETIRADA 24H", -10000, "CHECKING", "ATM")).toBe("WITHDRAWAL");
    expect(method("TARIFA PACOTE", -2490, "CHECKING", "FEE")).toBe("OTHER");
  });
});

describe("categoria automática", () => {
  it("usa as palavras conhecidas, a mais específica ganha", () => {
    expect(guess("COMPRA CARTAO DEB SUPERMERCADO BOM PRECO", -15000).categorySlug).toBe("mercado");
    expect(guess("IFD*RESTAURANTE SABOR", -4500, "CREDIT_CARD").categorySlug).toBe("alimentacao-fora");
    expect(guess("UBER *TRIP HELP.UBER.COM", -2300, "CREDIT_CARD").categorySlug).toBe("transporte");
    expect(guess("UBER *EATS PEDIDO", -3900, "CREDIT_CARD").categorySlug).toBe("alimentacao-fora");
    expect(guess("NETFLIX.COM", -3990, "CREDIT_CARD").categorySlug).toBe("assinaturas");
    expect(guess("NETFLIXCOM SAO PAULO", -3990, "CREDIT_CARD").categorySlug).toBe("assinaturas");
    expect(guess("MERCADOLIVRE*LOJA X", -8900, "CREDIT_CARD").categorySlug).toBe("compras");
    expect(guess("Drogasil 0123", -3200).categorySlug).toBe("saude");
    expect(guess("AMAZON PRIME CANAIS", -1490, "CREDIT_CARD").categorySlug).toBe("assinaturas");
    expect(guess("AMAZON MARKETPLACE", -9990, "CREDIT_CARD").categorySlug).toBe("compras");
  });

  it("ignora intermediários de pagamento e olha a loja", () => {
    expect(matchKeyword("MERCADO PAGO*PADARIA PAO QUENTE", "OUT")).toBe("alimentacao-fora");
    expect(matchKeyword("MERCADOPAGO*JOAO", "OUT")).toBeNull();
  });

  it("Pix enviado sem pista vai para Pix para terceiros; recebido vira Pix recebido", () => {
    expect(guess("PIX ENVIADO MARIA SOUZA", -5000)).toMatchObject({ categorySlug: "pix-terceiros", reason: "payment-method" });
    expect(guess("PIX ENVIADO PADARIA DO ZE", -1800).categorySlug).toBe("alimentacao-fora");
    expect(guess("PIX RECEBIDO JOAO P SILVA", 65000).categorySlug).toBe("pix-recebido");
    expect(guess("TED RECEBIDA ANA LIMA", 30000).categorySlug).toBe("transferencia-recebida");
    expect(guess("TRANSF RECEBIDA 0042", 30000).categorySlug).toBe("transferencia-recebida");
  });

  it("reconhece as entradas pela origem", () => {
    expect(guess("SALARIO EMPRESA EXEMPLO LTDA", 520000).categorySlug).toBe("salario");
    expect(guess("RENDIMENTO POUPANCA", 2100).categorySlug).toBe("rendimentos");
    expect(guess("REMUNERACAO APLIC AUTOMATICA", 830).categorySlug).toBe("rendimentos");
    expect(guess("CASHBACK", 1200).categorySlug).toBe("outros-ganhos");
  });

  it("o que não reconhece fica sem categoria", () => {
    expect(guess("PAG*JOSEFINA ME", -4500)).toMatchObject({ categorySlug: null, isTransfer: false, reason: "none" });
    expect(guess("TRANSF ELETRONICA 0042", -8990)).toMatchObject({ categorySlug: null, isTransfer: false });
  });

  it("saque vai para Saques", () => {
    expect(guess("SAQUE BANCO 24H", -20000)).toMatchObject({ paymentMethod: "WITHDRAWAL", categorySlug: "saques" });
  });
});

describe("transferências entre minhas contas", () => {
  it("pagamento da fatura não conta como gasto (as compras já contaram)", () => {
    expect(guess("PAGAMENTO FATURA CARTAO BETA", -185000)).toMatchObject({ isTransfer: true, categorySlug: null });
    expect(guess("PGTO FATURA NUBANK", -90000).isTransfer).toBe(true);
    expect(guess("PAGAMENTO RECEBIDO OBRIGADO", 185000, "CREDIT_CARD")).toMatchObject({
      isTransfer: true,
      reason: "card-payment",
      paymentMethod: "TRANSFER",
    });
  });

  it("aplicação, resgate e poupança são transferências; rendimento não", () => {
    expect(guess("APLICACAO AUTOMATICA", -50000).isTransfer).toBe(true);
    expect(guess("RESGATE CDB", 50000).isTransfer).toBe(true);
    expect(guess("TRANSF PARA POUPANCA", -30000).isTransfer).toBe(true);
    expect(guess("TRANSF DA CONTA CORRENTE", 30000, "SAVINGS").isTransfer).toBe(true);
    expect(guess("RENDIMENTO POUPANCA", 2100, "SAVINGS")).toMatchObject({ isTransfer: false, categorySlug: "rendimentos" });
  });

  it("conta de investimento: tudo é transferência, menos rendimento e impostos", () => {
    expect(guess("APLICACAO TESOURO", 100000, "INVESTMENT").isTransfer).toBe(true);
    expect(guess("JUROS CDB", 1500, "INVESTMENT").categorySlug).toBe("rendimentos");
    expect(guess("IR SOBRE RESGATE", -320, "INVESTMENT").categorySlug).toBe("dividas-juros");
  });

  it("poupança usada como conta do dia a dia continua tendo gastos", () => {
    expect(guess("COMPRA CARTAO DEB SUPERMERCADO", -9000, "SAVINGS").categorySlug).toBe("mercado");
  });
});

describe("estornos diminuem o gasto", () => {
  it("no cartão, herda a categoria pela loja", () => {
    expect(guess("ESTORNO IFOOD PEDIDO", 4500, "CREDIT_CARD")).toMatchObject({ categorySlug: "alimentacao-fora", isTransfer: false });
    expect(guess("ESTORNO ANUIDADE", 3000, "CREDIT_CARD").categorySlug).toBe("dividas-juros");
  });

  it("sem pista da loja, vai para Outros e pede para procurar a compra original", () => {
    expect(guess("CREDITO AJUSTE", 1990, "CREDIT_CARD")).toMatchObject({ categorySlug: "outros", needsRefundOrigin: true });
    expect(guess("DEVOLUCAO COMPRA 9921", 8900)).toMatchObject({ categorySlug: "outros", needsRefundOrigin: true });
  });

  it("acha a compra original pelo valor, na mesma conta, até 120 dias antes", () => {
    const purchases = [
      { accountId: 1, date: "2026-11-02", amountCents: -8900, categorySlug: "compras" },
      { accountId: 1, date: "2026-12-01", amountCents: -8900, categorySlug: "lazer" },
      { accountId: 2, date: "2026-12-05", amountCents: -8900, categorySlug: "saude" },
      { accountId: 1, date: "2026-12-20", amountCents: -8900, categorySlug: "mercado" },
    ];
    expect(findRefundOrigin({ accountId: 1, date: "2026-12-10", amountCents: 8900 }, purchases)).toBe("lazer");
    expect(findRefundOrigin({ accountId: 1, date: "2027-06-01", amountCents: 8900 }, purchases)).toBeNull();
    expect(findRefundOrigin({ accountId: 3, date: "2026-12-10", amountCents: 8900 }, purchases)).toBeNull();
  });
});

describe("regras aprendidas com as suas correções", () => {
  const rules: LearnedRule[] = [
    { pattern: "josefina", direction: "OUT", categorySlug: "mercado", isTransfer: false },
    { pattern: "mercado joao", direction: "OUT", categorySlug: "alimentacao-fora", isTransfer: false },
    { pattern: "mercado joao centro", direction: "OUT", categorySlug: "lazer", isTransfer: false },
    { pattern: "ana lima", direction: "OUT", categorySlug: null, isTransfer: true },
    { pattern: "uber", direction: "OUT", categorySlug: "lazer", isTransfer: false },
  ];

  it("valem mais que a lista de palavras", () => {
    expect(guess("PAG*JOSEFINA ME", -4500, "CHECKING", rules)).toMatchObject({ categorySlug: "mercado", reason: "rule" });
    expect(guess("UBER *TRIP", -2000, "CREDIT_CARD", rules).categorySlug).toBe("lazer");
  });

  it("valem para descrições com pedaços a mais, e a mais específica ganha", () => {
    expect(guess("COMPRA DEB MERCADO DO JOAO 12/03", -3000, "CHECKING", rules).categorySlug).toBe("alimentacao-fora");
    expect(guess("MERCADO DO JOAO CENTRO", -3000, "CHECKING", rules).categorySlug).toBe("lazer");
  });

  it("respeitam a direção: regra de saída não vale para entrada", () => {
    expect(guess("PIX RECEBIDO JOSEFINA", 4500, "CHECKING", rules).categorySlug).toBe("pix-recebido");
    expect(findRule("PIX RECEBIDO JOSEFINA", "IN", rules)).toBeNull();
  });

  it("regra de uma palavra só vale quando a descrição começa por ela", () => {
    const transfer: LearnedRule[] = [{ pattern: "eletronica", direction: "OUT", categorySlug: null, isTransfer: true }];
    expect(findRule("TRANSF ELETRONICA 0099", "OUT", transfer)).not.toBeNull();
    expect(findRule("LOJA ELETRONICA CENTRO", "OUT", transfer)).toBeNull();
    expect(findRule("JOSEFINA DOCES", "OUT", rules)?.categorySlug).toBe("mercado");
  });

  it("podem dizer que é transferência entre minhas contas", () => {
    expect(guess("PIX ENVIADO ANA B LIMA", -100000, "CHECKING", rules)).toMatchObject({ isTransfer: true, categorySlug: null });
  });
});

describe("parcelas", () => {
  it("reconhece os formatos comuns", () => {
    expect(parseInstallment("CELULAR NOVO PARC 03/10", "CREDIT_CARD")).toEqual({ number: 3, total: 10 });
    expect(parseInstallment("Loja X - Parcela 2/6", "CREDIT_CARD")).toEqual({ number: 2, total: 6 });
    expect(parseInstallment("PARCELA 3 DE 12 GELADEIRA", "CHECKING")).toEqual({ number: 3, total: 12 });
    expect(parseInstallment("LOJA DE ROUPAS 04/05", "CREDIT_CARD")).toEqual({ number: 4, total: 5 });
  });

  it("não confunde data com parcela", () => {
    expect(parseInstallment("LOJA DE ROUPAS 04/05", "CHECKING")).toBeNull();
    expect(parseInstallment("RESTAURANTE 25/12", "CREDIT_CARD")).toBeNull();
    expect(parseInstallment("PARC 0/3", "CREDIT_CARD")).toBeNull();
    expect(parseInstallment("PARC 5/3", "CREDIT_CARD")).toBeNull();
    expect(parseInstallment("TENIS CORRIDA", "CREDIT_CARD")).toBeNull();
  });
});
