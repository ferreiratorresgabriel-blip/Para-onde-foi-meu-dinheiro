import { describe, expect, it } from "vitest";
import { findPayment, matchPayments, nameWords, type BillForMatch, type PaymentCandidate } from "./baixa";
import { billCalendar } from "./calendario";
import { weekCoverage } from "./cobertura";
import { billToICS, escapeText, foldLine, googleCalendarUrl, icsFileName, monthlyRule } from "./ics";
import { isReminderDue, nextDueDate, reminderKind, reminderMessage, snoozeNotice, snoozeUntil, type ReminderBill } from "./lembretes";
import { billTotals, dayTitle, groupBillsForList, type ListBillInput } from "./lista";
import { suggestRecurringBills, type SuggestionTx } from "./sugestoes";

// Brasília é UTC-3 o ano todo: 11h UTC = 8h no Brasil.
const at = (isoUtc: string) => new Date(isoUtc);
const plain = (text: string) => text.replace(/\u00a0/g, " ");

const reminderBill = (patch: Partial<ReminderBill>): ReminderBill => ({
  name: "Conta de luz",
  amountCents: 16_840,
  dueDate: "2026-12-18",
  paidDate: null,
  notify: true,
  remindDaysBefore: 1,
  snoozedUntil: null,
  lastRemindedAt: null,
  ...patch,
});

describe("quando lembrar", () => {
  it("lembra 1 dia antes, no dia e todo dia depois de vencida", () => {
    expect(reminderKind(reminderBill({}), "2026-12-17")).toBe("antes");
    expect(reminderKind(reminderBill({}), "2026-12-16")).toBeNull();
    expect(reminderKind(reminderBill({}), "2026-12-18")).toBe("hoje");
    expect(reminderKind(reminderBill({}), "2026-12-19")).toBe("atrasada");
    expect(reminderKind(reminderBill({}), "2027-01-05")).toBe("atrasada");
    expect(reminderKind(reminderBill({ remindDaysBefore: 3 }), "2026-12-15")).toBe("antes");
    expect(reminderKind(reminderBill({ remindDaysBefore: 0 }), "2026-12-17")).toBeNull();
  });

  it("não lembra conta paga nem conta com lembrete desligado", () => {
    expect(reminderKind(reminderBill({ paidDate: "2026-12-17" }), "2026-12-18")).toBeNull();
    expect(reminderKind(reminderBill({ notify: false }), "2026-12-18")).toBeNull();
  });

  it("só a partir da hora escolhida, uma vez por dia e nunca de madrugada", () => {
    const bill = reminderBill({ dueDate: "2026-12-17" });
    expect(isReminderDue(bill, at("2026-12-17T10:59:00Z"), 8)).toBe(false); // 7h59
    expect(isReminderDue(bill, at("2026-12-17T11:00:00Z"), 8)).toBe(true); // 8h
    expect(isReminderDue(bill, at("2026-12-18T01:30:00Z"), 8)).toBe(false); // 22h30
    const remindedToday = reminderBill({ dueDate: "2026-12-17", lastRemindedAt: at("2026-12-17T11:05:00Z") });
    expect(isReminderDue(remindedToday, at("2026-12-17T15:00:00Z"), 8)).toBe(false);
    // No dia seguinte (já atrasada), lembra de novo.
    expect(isReminderDue(remindedToday, at("2026-12-18T11:00:00Z"), 8)).toBe(true);
  });

  it('"Lembrar mais tarde" segura por 3 horas e depois lembra de novo', () => {
    const now = at("2026-12-17T11:10:00Z");
    const snoozed = reminderBill({ dueDate: "2026-12-17", lastRemindedAt: at("2026-12-17T11:00:00Z"), snoozedUntil: snoozeUntil(now) });
    expect(snoozed.snoozedUntil?.toISOString()).toBe("2026-12-17T14:10:00.000Z");
    expect(isReminderDue(snoozed, at("2026-12-17T13:00:00Z"), 8)).toBe(false);
    expect(isReminderDue(snoozed, at("2026-12-17T14:15:00Z"), 8)).toBe(true);
    const remindedAgain = { ...snoozed, lastRemindedAt: at("2026-12-17T14:15:00Z") };
    expect(isReminderDue(remindedAgain, at("2026-12-17T16:00:00Z"), 8)).toBe(false);
  });

  it("escreve a notificação em linguagem simples", () => {
    expect(plain(reminderMessage(reminderBill({}), "antes", "2026-12-17").title)).toBe("Conta de luz vence amanhã");
    expect(plain(reminderMessage(reminderBill({}), "hoje", "2026-12-18").body)).toBe("R$ 168,40. Toque para ver ou marcar como paga.");
    expect(plain(reminderMessage(reminderBill({}), "atrasada", "2026-12-21").body)).toBe(
      "Venceu há 3 dias: R$ 168,40. Pague o quanto antes para evitar juros.",
    );
  });

  it("a conta do mês seguinte mantém o dia, mesmo depois de um mês curto", () => {
    expect(nextDueDate("2026-12-15")).toBe("2027-01-15");
    expect(nextDueDate("2027-01-31", 31)).toBe("2027-02-28");
    expect(nextDueDate("2027-02-28", 31)).toBe("2027-03-31");
    expect(nextDueDate("2027-02-28")).toBe("2027-03-28");
  });
});

describe("agenda do celular (.ics) e Google Agenda", () => {
  const bill = { id: 7, name: "Conta de luz", amountCents: 16_840, dueDate: "2026-12-20", recurring: true, dueDay: 20, remindDaysBefore: 1 };

  it("monta o evento com horário de Brasília, repetição mensal e dois alarmes", () => {
    const ics = billToICS(bill, { reminderHour: 8, appUrl: "https://meu.app", now: at("2026-12-17T12:00:00Z") });
    expect(ics).toContain("\r\n");
    expect(ics.split("\r\n").every((line) => new TextEncoder().encode(line).length <= 75)).toBe(true);
    expect(ics).toContain("DTSTART;TZID=America/Sao_Paulo:20261220T080000");
    expect(ics).toContain("DTEND;TZID=America/Sao_Paulo:20261220T081500");
    expect(ics).toContain("RRULE:FREQ=MONTHLY;BYMONTHDAY=20");
    expect(ics).toContain("TRIGGER:PT0M");
    expect(ics).toContain("TRIGGER:-P1D");
    expect(ics).toContain("SUMMARY:Pagar Conta de luz (R$ 168\\,40)");
    expect(ics).toContain("DTSTAMP:20261217T120000Z");
    expect(ics).toContain("UID:conta-conta-de-luz-dia-20@para-onde-foi");
  });

  it("conta de um dia só não repete e tem identificador próprio", () => {
    const ics = billToICS({ ...bill, recurring: false, remindDaysBefore: 0 }, { reminderHour: 9 });
    expect(ics).not.toContain("RRULE");
    expect(ics).not.toContain("TRIGGER:-P");
    expect(ics).toContain("DTSTART;TZID=America/Sao_Paulo:20261220T090000");
    expect(ics).toContain("UID:conta-7@para-onde-foi");
  });

  it("dias 29 a 31 caem no último dia em meses curtos", () => {
    expect(monthlyRule({ dueDate: "2026-12-15", dueDay: null })).toBe("FREQ=MONTHLY;BYMONTHDAY=15");
    expect(monthlyRule({ dueDate: "2027-02-28", dueDay: 31 })).toBe("FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1");
    expect(monthlyRule({ dueDate: "2026-12-30", dueDay: null })).toBe("FREQ=MONTHLY;BYMONTHDAY=28,29,30;BYSETPOS=-1");
  });

  it("protege caracteres especiais e quebra linhas longas sem cortar acentos", () => {
    expect(escapeText("Luz; água, gás\\ok\nfim")).toBe("Luz\\; água\\, gás\\\\ok\\nfim");
    const long = `DESCRIPTION:${"ação ".repeat(30)}`;
    const folded = foldLine(long);
    expect(folded.split("\r\n ").join("")).toBe(long);
    expect(folded.split("\r\n").every((line) => new TextEncoder().encode(line).length <= 75)).toBe(true);
  });

  it("gera o link do Google Agenda com o evento e a repetição", () => {
    const url = new URL(googleCalendarUrl(bill, { reminderHour: 8 }));
    expect(url.origin + url.pathname).toBe("https://calendar.google.com/calendar/render");
    expect(url.searchParams.get("action")).toBe("TEMPLATE");
    expect(url.searchParams.get("dates")).toBe("20261220T080000/20261220T081500");
    expect(url.searchParams.get("ctz")).toBe("America/Sao_Paulo");
    expect(url.searchParams.get("recur")).toBe("RRULE:FREQ=MONTHLY;BYMONTHDAY=20");
    expect(url.searchParams.get("text")).toBe("Pagar Conta de luz (R$ 168,40)");
  });

  it("nome do arquivo sem acentos nem espaços", () => {
    expect(icsFileName({ name: "Água e esgoto" })).toBe("agua-e-esgoto.ics");
  });
});

describe("baixa automática", () => {
  const MORADIA = 1;
  const bill = (patch: Partial<BillForMatch>): BillForMatch => ({
    kind: "BOLETO",
    name: "Conta de luz",
    amountCents: 16_840,
    dueDate: "2026-12-15",
    paidDate: null,
    matchKey: null,
    categoryId: MORADIA,
    ...patch,
  });
  let nextId = 0;
  const tx = (patch: Partial<PaymentCandidate>): PaymentCandidate => ({
    id: ++nextId,
    date: "2026-12-14",
    amountCents: -16_840,
    description: "ENERGIA ELETRICA DISTRIB",
    categoryId: MORADIA,
    isTransfer: false,
    onCreditCard: false,
    ...patch,
  });

  it("acha o pagamento pela categoria e pelo valor", () => {
    const payment = tx({});
    expect(findPayment(bill({}), [tx({ amountCents: -5_000 }), payment])?.id).toBe(payment.id);
  });

  it("acha pelo nome da conta mesmo com valor um pouco diferente", () => {
    const payment = tx({ description: "INTERNET FIBRA DEB AUTOM", amountCents: -12_990, categoryId: null });
    expect(findPayment(bill({ name: "Internet", amountCents: 11_990, categoryId: null }), [payment])?.id).toBe(payment.id);
  });

  it("depois de aprender as palavras do extrato, aceita valores que variam", () => {
    const payment = tx({ amountCents: -19_900, categoryId: null });
    const learned = bill({ matchKey: "energia eletrica distrib", categoryId: null, dueDate: "2027-01-15" });
    expect(findPayment(learned, [{ ...payment, date: "2027-01-13" }])?.id).toBe(payment.id);
    expect(findPayment(bill({ categoryId: null, dueDate: "2027-01-15" }), [{ ...payment, date: "2027-01-13" }])).toBeNull();
  });

  it("não usa movimentação fora da janela, entrada, transferência ou compra no cartão", () => {
    expect(findPayment(bill({}), [tx({ date: "2026-11-30" })])).toBeNull();
    expect(findPayment(bill({}), [tx({ date: "2027-01-20" })])).toBeNull();
    expect(findPayment(bill({}), [tx({ amountCents: 16_840 })])).toBeNull();
    expect(findPayment(bill({}), [tx({ isTransfer: true })])).toBeNull();
    expect(findPayment(bill({}), [tx({ onCreditCard: true })])).toBeNull();
    expect(findPayment(bill({ kind: "SUBSCRIPTION" }), [tx({ onCreditCard: true })])).not.toBeNull();
  });

  it("fatura do cartão é paga por transferência da conta corrente", () => {
    const card = bill({ kind: "CARD_BILL", name: "Fatura do cartão", amountCents: 229_238, categoryId: null, dueDate: "2026-12-17" });
    const payment = tx({ description: "PAGAMENTO FATURA CARTAO BETA", amountCents: -229_238, isTransfer: true, categoryId: null, date: "2026-12-17" });
    expect(findPayment(card, [tx({}), payment])?.id).toBe(payment.id);
    expect(findPayment(card, [{ ...payment, onCreditCard: true }])).toBeNull();
  });

  it("quando você diz que pagou, basta o valor bater perto da data do pagamento", () => {
    const pix = tx({ description: "PIX ENVIADO JOSE CARLOS", categoryId: null, date: "2026-12-16" });
    const paid = bill({ categoryId: null, paidDate: "2026-12-16" });
    expect(findPayment(paid, [pix])).toBeNull();
    expect(findPayment(paid, [pix], true)?.id).toBe(pix.id);
  });

  it("liga várias contas sem usar o mesmo pagamento duas vezes", () => {
    const first = bill({ name: "Aluguel", amountCents: 140_000, dueDate: "2026-11-10", categoryId: null });
    const second = bill({ name: "Aluguel", amountCents: 140_000, dueDate: "2026-12-10", categoryId: null });
    const paymentNov = tx({ description: "ALUGUEL APTO 302", amountCents: -140_000, date: "2026-11-10", categoryId: null });
    const paymentDec = tx({ description: "ALUGUEL APTO 302", amountCents: -140_000, date: "2026-12-10", categoryId: null });
    const result = matchPayments([{ ...second, id: 2 }, { ...first, id: 1 }], [paymentDec, paymentNov]);
    expect(result.map((r) => [r.bill.id, r.payment.id])).toEqual([
      [1, paymentNov.id],
      [2, paymentDec.id],
    ]);
  });

  it("palavras genéricas do nome não contam", () => {
    expect(nameWords("Conta de luz")).toEqual([]);
    expect(nameWords("Água e esgoto")).toEqual(["agua", "esgoto"]);
  });
});

describe("sugestões de conta fixa", () => {
  const monthly = (description: string, cents: number[], day: number, method: SuggestionTx["paymentMethod"] = "BOLETO"): SuggestionTx[] =>
    cents.map((value, index) => ({
      date: `2026-${String(9 + index).padStart(2, "0")}-${String(day + (index % 2)).padStart(2, "0")}`,
      amountCents: -value,
      description,
      categoryId: 1,
      paymentMethod: method,
      isTransfer: false,
      paysBill: false,
    }));

  it("sugere o que se repete todo mês perto do mesmo dia", () => {
    const suggestions = suggestRecurringBills(monthly("ENERGIA ELETRICA DISTRIB", [15_230, 16_480, 17_120, 16_840], 15), [], new Set());
    expect(suggestions).toEqual([
      { key: "energia eletrica distrib", name: "Energia eletrica", typicalDay: 15, amountCents: 16_840, months: 4, categoryId: 1, kind: "BOLETO" },
    ]);
  });

  it("não sugere compras variadas, cartão, conta já cadastrada ou descartada", () => {
    const market = [3, 9, 14, 22].flatMap((day) => monthly("SUPERMERCADO BOM PRECO", [8_000, 12_000, 25_000], day, "DEBIT"));
    expect(suggestRecurringBills(market, [], new Set())).toEqual([]);
    expect(suggestRecurringBills(monthly("STREAMING FILMES", [3_990, 3_990, 3_990], 2, "CREDIT"), [], new Set())).toEqual([]);
    const luz = monthly("ENERGIA ELETRICA DISTRIB", [15_230, 16_480, 17_120], 15);
    const existing = [{ name: "Conta de luz", amountCents: 16_000, dueDate: "2026-12-16", matchKey: null }];
    expect(suggestRecurringBills(luz, existing, new Set())).toEqual([]);
    expect(suggestRecurringBills(luz, [], new Set(["energia eletrica distrib"]))).toEqual([]);
    expect(suggestRecurringBills(luz.map((t) => ({ ...t, paysBill: true })), [], new Set())).toEqual([]);
  });

  it("precisa aparecer em pelo menos 3 meses", () => {
    expect(suggestRecurringBills(monthly("ACADEMIA FORMA", [9_900, 9_900], 5, "PIX"), [], new Set())).toEqual([]);
  });
});

describe("calendário de 30 dias", () => {
  it("começa no domingo da semana de hoje e soma o que está em aberto por semana", () => {
    // 17/12/2026 é quinta-feira.
    const bills = [
      { id: 1, dueDate: "2026-12-17", paidDate: null, amountCents: 229_238 },
      { id: 2, dueDate: "2026-12-18", paidDate: null, amountCents: 7_830 },
      { id: 3, dueDate: "2026-12-20", paidDate: null, amountCents: 11_990 },
      { id: 4, dueDate: "2026-12-15", paidDate: null, amountCents: 16_840 }, // atrasada: fora do calendário
      { id: 5, dueDate: "2027-01-07", paidDate: "2026-12-20", amountCents: 28_000 }, // paga adiantada
      { id: 6, dueDate: "2027-02-01", paidDate: null, amountCents: 1_000 }, // depois dos 30 dias
    ];
    const { weeks, openCents } = billCalendar("2026-12-17", bills);
    expect(weeks[0].days[0].date).toBe("2026-12-13");
    expect(weeks[0].days[4]).toMatchObject({ date: "2026-12-17", isToday: true, status: "vence-hoje", openCents: 229_238 });
    expect(weeks[0].days[3]).toMatchObject({ inRange: false, status: null });
    expect(weeks[0].openCents).toBe(229_238 + 7_830);
    expect(weeks[1].openCents).toBe(11_990);
    expect(weeks.at(-1)!.days.at(-1)!.date).toBe("2027-01-16");
    expect(weeks.flatMap((w) => w.days).find((d) => d.date === "2027-01-07")).toMatchObject({ status: "paga", openCents: 0 });
    expect(openCents).toBe(229_238 + 7_830 + 11_990);
  });
});

describe("o saldo cobre as contas da semana?", () => {
  const bills = [
    { dueDate: "2026-12-15", amountCents: 16_840, paidDate: null },
    { dueDate: "2026-12-20", amountCents: 11_990, paidDate: null },
    { dueDate: "2026-12-30", amountCents: 50_000, paidDate: null },
  ];

  it("avisa quanto falta quando o saldo previsto não cobre", () => {
    const result = weekCoverage({ today: "2026-12-17", liquidBalanceCents: 40_000, dailyCashPaceCents: 3_000, bills });
    expect(result).toEqual({ billsCents: 28_830, projectedCents: 19_000, shortfallCents: 9_830 });
  });

  it("não avisa quando cobre ou quando não há contas na semana", () => {
    expect(weekCoverage({ today: "2026-12-17", liquidBalanceCents: 100_000, dailyCashPaceCents: 3_000, bills })?.shortfallCents).toBe(0);
    expect(weekCoverage({ today: "2026-12-17", liquidBalanceCents: 0, dailyCashPaceCents: 0, bills: [bills[2]] })).toBeNull();
  });
});

describe("sugestão de conta fixa no débito", () => {
  const debit = (date: string, cents: number, description: string): SuggestionTx => ({
    date,
    amountCents: -cents,
    description,
    categoryId: null,
    paymentMethod: "DEBIT",
    isTransfer: false,
    paysBill: false,
  });
  it("débito automático de valor fixo vira sugestão; posto com valor variável não", () => {
    const txs = [
      debit("2026-09-10", 11_990, "INTERNET FIBRA DEB AUTOM"),
      debit("2026-10-10", 11_990, "INTERNET FIBRA DEB AUTOM"),
      debit("2026-11-10", 11_990, "INTERNET FIBRA DEB AUTOM"),
      debit("2026-09-08", 18_200, "POSTO COMBUSTIVEL AVENIDA"),
      debit("2026-10-11", 21_900, "POSTO COMBUSTIVEL AVENIDA"),
      debit("2026-11-09", 19_500, "POSTO COMBUSTIVEL AVENIDA"),
    ];
    expect(suggestRecurringBills(txs, [], new Set()).map((item) => item.name)).toEqual(["Internet fibra"]);
  });
});

describe("lembrar mais tarde, em palavras", () => {
  it("diz daqui a 3 horas durante o dia", () => {
    expect(snoozeNotice(at("2026-12-17T13:00:00Z"), 8)).toBe("daqui a 3 horas"); // 10h
  });
  it("passa para amanhã quando cairia de noite", () => {
    expect(snoozeNotice(at("2026-12-17T22:30:00Z"), 8)).toBe("amanhã às 8h"); // 19h30 -> 22h30
    expect(snoozeNotice(at("2026-12-18T01:30:00Z"), 9)).toBe("amanhã às 9h"); // 22h30 -> 1h30
  });
  it("espera a hora dos lembretes de madrugada", () => {
    expect(snoozeNotice(at("2026-12-17T06:00:00Z"), 8)).toBe("hoje às 8h"); // 3h -> 6h
  });
});

describe("lista da aba Contas", () => {
  const today = "2026-12-17";
  const bill = (patch: Partial<ListBillInput>): ListBillInput => ({
    id: 1,
    name: "Conta",
    amountCents: 10_000,
    dueDate: today,
    paidDate: null,
    recurring: false,
    kind: "FIXED",
    notify: true,
    ...patch,
  });
  const bills = [
    bill({ id: 1, name: "Luz", dueDate: "2026-12-15", amountCents: 16_840, recurring: true }),
    bill({ id: 2, name: "Fatura do cartão", dueDate: today, amountCents: 250_000, kind: "CARD_BILL", recurring: true }),
    bill({ id: 3, name: "Água", dueDate: "2026-12-18", amountCents: 7_830 }),
    bill({ id: 4, name: "Internet", dueDate: "2026-12-20", amountCents: 11_990, notify: false }),
    bill({ id: 5, name: "Gás", dueDate: "2026-12-20", amountCents: 9_000 }),
    bill({ id: 6, name: "Aluguel", dueDate: "2026-12-10", paidDate: "2026-12-10", amountCents: 140_000 }),
    bill({ id: 7, name: "Curso", dueDate: "2027-01-07", amountCents: 28_000 }),
  ];

  it("põe atrasadas primeiro, um grupo por dia e as pagas no fim", () => {
    const groups = groupBillsForList(bills, today);
    expect(groups.map((group) => group.title)).toEqual([
      "Atrasadas",
      "Hoje",
      "Amanhã",
      "Domingo, 20 de dez.",
      "Quinta, 7 de jan.",
      "Pagas nos últimos 7 dias",
    ]);
    expect(groups[3].anchor).toBe("dia-2026-12-20");
    expect(groups[3].openCents).toBe(20_990);
    expect(groups.at(-1)?.openCents).toBe(0);
  });

  it("escreve o status e os detalhes de cada conta", () => {
    const [overdue, todayGroup, , sunday] = groupBillsForList(bills, today);
    expect(overdue.items[0]).toMatchObject({ status: "atrasada", dueText: "Venceu há 2 dias", details: "Todo mês" });
    expect(todayGroup.items[0]).toMatchObject({ status: "vence-hoje", details: "Fatura do cartão, todo mês" });
    expect(sunday.items[0]).toMatchObject({ name: "Internet", details: "Sem lembrete" });
  });

  it("soma a semana e o mês sempre com as atrasadas", () => {
    expect(billTotals(bills, today, "2026-12-31")).toEqual({
      weekCents: 16_840 + 250_000 + 7_830 + 11_990 + 9_000,
      weekCount: 5,
      monthCents: 16_840 + 250_000 + 7_830 + 11_990 + 9_000,
      monthCount: 5,
      overdueCents: 16_840,
    });
  });

  it("dá nome aos dias", () => {
    expect(dayTitle("2026-12-17", today)).toBe("Hoje");
    expect(dayTitle("2026-12-18", today)).toBe("Amanhã");
    expect(dayTitle("2026-12-19", today)).toBe("Sábado, 19 de dez.");
  });
});

