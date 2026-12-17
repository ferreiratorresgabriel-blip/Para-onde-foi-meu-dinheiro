// Gera dados FICTÍCIOS de exemplo: 3 meses completos + o mês atual até hoje.
// Tudo é calculado a partir da data de hoje, então o exemplo funciona em qualquer dia.
// Função pura (não acessa o banco), para poder ser testada.
import type { AccountType, BillKind, PaymentMethod } from "../src/generated/prisma/enums";
import { addDays, addMonths, dayOfMonth, daysInMonth, firstDayOfMonth, makeDate, monthKey, type ISODate } from "../src/lib/datas";

export type DemoAccountKey = "corrente" | "poupanca" | "cartao" | "carteira";

export type DemoAccount = {
  key: DemoAccountKey;
  name: string;
  bank: string;
  type: AccountType;
  initialBalanceCents: number;
  initialBalanceDate: ISODate;
};

export type DemoTransaction = {
  date: ISODate;
  amountCents: number;
  description: string;
  account: DemoAccountKey;
  paymentMethod: PaymentMethod;
  category: string | null;
  isTransfer?: boolean;
  installmentNumber?: number;
  installmentTotal?: number;
};

export type DemoBill = {
  name: string;
  amountCents: number;
  dueDate: ISODate;
  kind: BillKind;
  recurring: boolean;
  paidDate: ISODate | null;
  category: string | null;
  /** Descrição do pagamento no extrato, para ligar a conta paga à movimentação. */
  paymentDescription?: string;
  /** Como o pagamento desta conta aparece no extrato (vira a chave da baixa automática). */
  matchDescription?: string;
};

export type DemoData = { accounts: DemoAccount[]; transactions: DemoTransaction[]; bills: DemoBill[] };

/** Gerador de números pseudoaleatórios com semente fixa: o exemplo sai sempre igual. */
function mulberry32(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Dias de atraso da conta de luz do mês passado (para o relatório ter uma conta paga com atraso). */
const LATE_PAYMENT_DAYS = 3;

/** Contas fixas pagas pela conta corrente. O dia do mês vem do vencimento atual. */
type FixedBill = {
  name: string;
  description: string;
  dueOffset: number; // dias a partir de hoje
  amount: (monthIndex: number) => number;
  paid: boolean;
  category: string;
  method: PaymentMethod;
  kind: BillKind;
};

export function generateDemoData(today: ISODate): DemoData {
  const rand = mulberry32(20261217);
  const between = (min: number, max: number) => Math.round(min + rand() * (max - min));
  const pick = <T>(items: T[]): T => items[Math.floor(rand() * items.length)];

  const currentMonth = firstDayOfMonth(today);
  const months = [-3, -2, -1, 0].map((offset) => addMonths(currentMonth, offset));
  const startDate = months[0];

  const dayIn = (monthStart: ISODate, day: number): ISODate => {
    const [year, month] = monthStart.split("-").map(Number);
    return makeDate(year, month, Math.min(Math.max(day, 1), daysInMonth(year, month)));
  };

  const accounts: DemoAccount[] = [
    { key: "corrente", name: "Conta corrente", bank: "Banco Alfa", type: "CHECKING", initialBalanceCents: 185_000, initialBalanceDate: startDate },
    { key: "poupanca", name: "Poupança", bank: "Banco Alfa", type: "SAVINGS", initialBalanceCents: 420_000, initialBalanceDate: startDate },
    // O cartão começa devendo a fatura anterior, paga no primeiro mês.
    { key: "cartao", name: "Cartão de crédito", bank: "Banco Beta", type: "CREDIT_CARD", initialBalanceCents: -185_000, initialBalanceDate: startDate },
    { key: "carteira", name: "Carteira", bank: "Dinheiro", type: "CASH", initialBalanceCents: 6_000, initialBalanceDate: startDate },
  ];

  const transactions: DemoTransaction[] = [];
  const add = (tx: DemoTransaction) => {
    if (tx.date >= startDate && tx.date <= today) transactions.push(tx);
  };

  // ---- Contas fixas (com vencimentos relativos a hoje, para mostrar todos os status) ----
  const fixedBills: FixedBill[] = [
    { name: "Aluguel", description: "ALUGUEL APTO 302", dueOffset: -7, amount: () => 140_000, paid: true, category: "moradia", method: "BOLETO", kind: "FIXED" },
    { name: "Condomínio", description: "CONDOMINIO EDIF JARDIM", dueOffset: -5, amount: () => 35_000, paid: true, category: "moradia", method: "BOLETO", kind: "FIXED" },
    { name: "Conta de luz", description: "ENERGIA ELETRICA DISTRIB", dueOffset: -2, amount: (i) => [15_230, 16_480, 17_120, 16_840][i], paid: false, category: "moradia", method: "BOLETO", kind: "BOLETO" },
    { name: "Água e esgoto", description: "AGUA E ESGOTO SANEAMENTO", dueOffset: 1, amount: (i) => [7_410, 7_960, 7_520, 7_830][i], paid: false, category: "moradia", method: "BOLETO", kind: "BOLETO" },
    { name: "Internet", description: "INTERNET FIBRA DEB AUTOM", dueOffset: 3, amount: () => 11_990, paid: false, category: "moradia", method: "DEBIT", kind: "FIXED" },
    { name: "Curso de inglês", description: "ESCOLA DE IDIOMAS", dueOffset: 21, amount: () => 28_000, paid: false, category: "educacao", method: "BOLETO", kind: "BOLETO" },
  ];

  const bills: DemoBill[] = [];
  for (const bill of fixedBills) {
    const dueDate = addDays(today, bill.dueOffset);
    const day = dayOfMonth(dueDate);
    months.forEach((month, index) => {
      const date = dayIn(month, day);
      if (date === dueDate && !bill.paid) return; // a conta deste mês ainda não foi paga
      // A conta de luz do mês passado foi paga 3 dias depois do vencimento (aparece no relatório).
      const lateDate = addDays(date, LATE_PAYMENT_DAYS);
      const late = bill.name === "Conta de luz" && index === 2 && monthKey(lateDate) === monthKey(date) && lateDate < today;
      const paidDate = late ? lateDate : date;
      add({ date: paidDate, amountCents: -bill.amount(index), description: bill.description, account: "corrente", paymentMethod: bill.method, category: bill.category });
      // Meses que já passaram: a conta daquele mês fica no histórico, paga.
      if (monthKey(date) < monthKey(today)) {
        bills.push({
          name: bill.name,
          amountCents: bill.amount(index),
          dueDate: date,
          kind: bill.kind,
          recurring: true,
          paidDate,
          category: bill.category,
          paymentDescription: bill.description,
          matchDescription: bill.description,
        });
      }
      // Conta deste mês já paga, que vence de novo só no mês que vem: fica registrada como paga.
      if (date !== dueDate && date <= today && monthKey(date) === monthKey(today)) {
        bills.push({
          name: bill.name,
          amountCents: bill.amount(index),
          dueDate: date,
          kind: bill.kind,
          recurring: true,
          paidDate: date,
          category: bill.category,
          paymentDescription: bill.description,
          matchDescription: bill.description,
        });
      }
    });
    bills.push({
      name: bill.name,
      amountCents: bill.amount(3),
      dueDate,
      kind: bill.kind,
      recurring: true,
      paidDate: bill.paid ? dueDate : null,
      category: bill.category,
      paymentDescription: bill.paid ? bill.description : undefined,
      matchDescription: bill.description,
    });
    if (bill.paid) {
      // A próxima, já gerada porque a conta repete todo mês.
      bills.push({
        name: bill.name,
        amountCents: bill.amount(3),
        dueDate: addMonths(dueDate, 1),
        kind: bill.kind,
        recurring: true,
        paidDate: null,
        category: bill.category,
        matchDescription: bill.description,
      });
    }
  }

  // Plano do celular: sai todo mês por boleto, mas ainda não está nas contas a pagar.
  // O app sugere cadastrar ("Parece conta fixa").
  months.forEach((month) => {
    const date = dayIn(month, 15);
    if (date <= today) add({ date, amountCents: -5_990, description: "OPERADORA CELULAR PLANO", account: "corrente", paymentMethod: "BOLETO", category: "moradia" });
  });

  // ---- Entradas ----
  months.forEach((month, index) => {
    add({ date: dayIn(month, 5), amountCents: 520_000, description: "SALARIO EMPRESA EXEMPLO LTDA", account: "corrente", paymentMethod: "TRANSFER", category: "salario" });
    add({ date: dayIn(month, 1), amountCents: between(1_800, 2_600), description: "RENDIMENTO POUPANCA", account: "poupanca", paymentMethod: "OTHER", category: "rendimentos" });
    const freela = [65_000, 0, 48_000, 35_000][index];
    if (freela) {
      add({ date: dayIn(month, [18, 0, 22, 12][index]), amountCents: freela, description: "PIX RECEBIDO JOAO P SILVA", account: "corrente", paymentMethod: "PIX", category: "pix-recebido" });
    }
  });
  add({ date: dayIn(months[1], 15), amountCents: 30_000, description: "TED RECEBIDA ANA LIMA", account: "corrente", paymentMethod: "TRANSFER", category: "transferencia-recebida" });

  // ---- Gastos do dia a dia ----
  const cardTotals = [0, 0, 0, 0];
  const card = (index: number, tx: Omit<DemoTransaction, "account" | "paymentMethod">) => {
    add({ ...tx, account: "cartao", paymentMethod: "CREDIT" });
    cardTotals[index] += -tx.amountCents;
  };

  months.forEach((month, index) => {
    const isCurrent = index === 3;
    const lastDay = daysInMonth(Number(month.slice(0, 4)), Number(month.slice(5, 7)));
    const randomDay = () => between(1, lastDay);

    // Mercado: uma vez por semana, metade no débito, metade no cartão
    [3, 10, 17, 24].forEach((day, i) => {
      const tx = { date: dayIn(month, day + between(0, 2)), amountCents: -between(16_000, 30_000), description: pick(["SUPERMERCADO BOM PRECO", "MERCADO DA ESQUINA", "ATACADAO DO BAIRRO"]), category: "mercado" };
      if (i % 2 === 0) add({ ...tx, account: "corrente", paymentMethod: "DEBIT" });
      else card(index, tx);
    });

    // Delivery: neste mês o app de comida pesou mais (vai aparecer em vermelho)
    const deliveries = isCurrent ? 16 : 8;
    for (let i = 0; i < deliveries; i++) {
      card(index, {
        date: dayIn(month, randomDay()),
        amountCents: -(isCurrent ? between(4_500, 8_500) : between(3_200, 7_500)),
        description: pick(["DELIVERY LANCHES RAPIDOS", "PIZZARIA FORNO A LENHA", "RESTAURANTE SABOR CASEIRO", "DELIVERY COMIDA JAPONESA"]),
        category: "alimentacao-fora",
      });
    }

    // Cafezinho e padaria: gastos pequenos e frequentes
    for (let i = 0; i < 10; i++) {
      add({ date: dayIn(month, randomDay()), amountCents: -between(600, 1_400), description: pick(["CAFE DA PRACA", "PADARIA PAO QUENTE"]), account: "corrente", paymentMethod: "DEBIT", category: "alimentacao-fora" });
    }

    // Transporte: neste mês, menos corridas e o combustível ainda não foi abastecido
    const rides = isCurrent ? 6 : 8;
    for (let i = 0; i < rides; i++) {
      card(index, { date: dayIn(month, randomDay()), amountCents: -between(1_400, 3_800), description: "APP TRANSPORTE *VIAGEM", category: "transporte" });
    }
    add({ date: dayIn(month, isCurrent ? 25 : 8 + between(0, 4)), amountCents: -between(18_000, 23_000), description: "POSTO COMBUSTIVEL AVENIDA", account: "corrente", paymentMethod: "DEBIT", category: "transporte" });

    // Saúde
    for (let i = 0; i < between(1, 2); i++) {
      add({ date: dayIn(month, randomDay()), amountCents: -between(2_500, 9_000), description: "FARMACIA SAUDE TOTAL", account: "corrente", paymentMethod: "DEBIT", category: "saude" });
    }
    card(index, { date: dayIn(month, 3), amountCents: -9_990, description: "ACADEMIA CORPO EM FORMA", category: "saude" });

    // Assinaturas
    card(index, { date: dayIn(month, 2), amountCents: -3_990, description: "STREAMING DE FILMES", category: "assinaturas" });
    card(index, { date: dayIn(month, 14), amountCents: -2_190, description: "MUSICA STREAMING", category: "assinaturas" });
    card(index, { date: dayIn(month, 25), amountCents: -990, description: "ARMAZENAMENTO NUVEM", category: "assinaturas" });

    // Lazer
    for (let i = 0; i < 3; i++) {
      card(index, { date: dayIn(month, randomDay()), amountCents: -between(4_000, 14_000), description: pick(["CINEMA SHOPPING", "BAR DO ZE", "INGRESSO TEATRO"]), category: "lazer" });
    }

    // Compras (mês passado teve Black Friday)
    for (let i = 0; i < (index === 2 ? 3 : 1); i++) {
      card(index, { date: dayIn(month, index === 2 ? 27 + i : randomDay()), amountCents: -between(6_000, 25_000), description: pick(["LOJA DE ROUPAS MODA", "MAGAZINE CASA E CIA"]), category: "compras" });
    }

    // Compras parceladas: cada parcela conta no mês dela
    card(index, { date: dayIn(month, 5), amountCents: -18_990, description: `CELULAR NOVO PARC ${String(index + 1).padStart(2, "0")}/10`, category: "compras", installmentNumber: index + 1, installmentTotal: 10 });
    if (index >= 1) {
      card(index, { date: dayIn(month, 20), amountCents: -11_990, description: `TENIS CORRIDA PARC ${index}/3`, category: "compras", installmentNumber: index, installmentTotal: 3 });
    }

    // Banco: tarifa todo mês; juros do cheque especial no mês passado
    add({ date: dayIn(month, 1), amountCents: -2_490, description: "TARIFA PACOTE DE SERVICOS", account: "corrente", paymentMethod: "OTHER", category: "dividas-juros" });
    if (index === 2) {
      add({ date: dayIn(month, 28), amountCents: -3_840, description: "JUROS CHEQUE ESPECIAL", account: "corrente", paymentMethod: "OTHER", category: "dividas-juros" });
      add({ date: dayIn(month, 28), amountCents: -412, description: "IOF", account: "corrente", paymentMethod: "OTHER", category: "dividas-juros" });
    }

    // Pix para outras pessoas
    for (let i = 0; i < 2; i++) {
      add({ date: dayIn(month, randomDay()), amountCents: -between(3_000, 15_000), description: pick(["PIX ENVIADO MARIA SOUZA", "PIX ENVIADO CARLOS PEREIRA"]), account: "corrente", paymentMethod: "PIX", category: "pix-terceiros" });
    }

    // Saque
    add({ date: dayIn(month, 9), amountCents: -pick([10_000, 15_000, 20_000]), description: "SAQUE BANCO 24H", account: "corrente", paymentMethod: "WITHDRAWAL", category: "saques" });

    // Gastos em dinheiro lançados pelo "+": explicam parte do saque (o resto continua em "Saques")
    add({ date: dayIn(month, 10), amountCents: -between(3_000, 6_000), description: "Feira", account: "carteira", paymentMethod: "CASH", category: "mercado" });
    add({ date: dayIn(month, 14), amountCents: -between(1_200, 2_500), description: "Padaria", account: "carteira", paymentMethod: "CASH", category: "alimentacao-fora" });
  });

  card(1, { date: dayIn(months[1], 11), amountCents: -8_900, description: "PRESENTE ANIVERSARIO", category: "outros" });

  // Ainda sem categoria: você corrige com um toque (etapa 2)
  add({ date: dayIn(months[3], 6), amountCents: -4_500, description: "PAG*JOSEFINA ME", account: "corrente", paymentMethod: "DEBIT", category: null });
  add({ date: dayIn(months[3], 13), amountCents: -8_990, description: "TRANSF ELETRONICA 0042", account: "corrente", paymentMethod: "TRANSFER", category: null });

  // ---- Transferências entre as minhas contas (não contam como ganho nem gasto) ----
  const transfer = (date: ISODate, cents: number, from: DemoAccountKey, to: DemoAccountKey, outText: string, inText: string) => {
    add({ date, amountCents: -cents, description: outText, account: from, paymentMethod: "TRANSFER", category: null, isTransfer: true });
    add({ date, amountCents: cents, description: inText, account: to, paymentMethod: "TRANSFER", category: null, isTransfer: true });
  };
  transfer(dayIn(months[0], 6), 30_000, "corrente", "poupanca", "TRANSF PARA POUPANCA", "TRANSF DA CONTA CORRENTE");
  transfer(dayIn(months[1], 6), 20_000, "corrente", "poupanca", "TRANSF PARA POUPANCA", "TRANSF DA CONTA CORRENTE");

  // Pagamento da fatura: transferência da conta corrente para o cartão.
  // As compras já contaram como gasto; a fatura não conta de novo.
  const cardBillDay = dayOfMonth(today);
  months.forEach((month, index) => {
    const date = dayIn(month, cardBillDay);
    if (date >= today) return; // a fatura deste mês vence hoje e ainda não foi paga
    const amount = index === 0 ? 185_000 : cardTotals[index - 1];
    transfer(date, amount, "corrente", "cartao", "PAGAMENTO FATURA CARTAO BETA", "PAGAMENTO RECEBIDO OBRIGADO");
    bills.push({
      name: "Fatura do cartão",
      amountCents: amount,
      dueDate: date,
      kind: "CARD_BILL",
      recurring: true,
      paidDate: date,
      category: null,
      paymentDescription: "PAGAMENTO FATURA CARTAO BETA",
      matchDescription: "PAGAMENTO FATURA CARTAO BETA",
    });
  });
  bills.push({
    name: "Fatura do cartão",
    amountCents: cardTotals[2],
    dueDate: today,
    kind: "CARD_BILL",
    recurring: true,
    paidDate: null,
    category: null,
    matchDescription: "PAGAMENTO FATURA CARTAO BETA",
  });

  transactions.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  bills.sort((a, b) => (a.dueDate < b.dueDate ? -1 : 1));
  return { accounts, transactions, bills };
}
