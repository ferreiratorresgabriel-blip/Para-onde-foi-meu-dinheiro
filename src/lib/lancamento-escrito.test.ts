import { describe, expect, it } from "vitest";
import { parseWrittenEntry, suggestCategory, type EntryKind } from "./lancamento-escrito";

const TODAY = "2026-12-25";
const parse = (text: string) => parseWrittenEntry(text, TODAY);

describe("valor escrito", () => {
  it.each([
    ["mercado 52,30", 5230],
    ["mercado 52.3", 5230],
    ["R$1.234,56 aluguel", 123456],
    ["aluguel 1.500", 150000],
    ["50 reais padaria", 5000],
    ["recebi 2 mil", 200000],
    ["recebi 1,5 mil de venda", 150000],
    ["2 pizzas 80", 8000],
    ["R$ 80 em 2 pizzas", 8000],
    ["tv 1500 em 10x", 150000],
    ["13o salario 3000", 300000],
    ["uber 18.", 1800],
    ["dia 5 mercado 40", 4000],
    ["mercado", null],
    ["mercado 0", null],
    ["", null],
  ])("%s", (text, cents) => expect(parse(text).amountCents).toBe(cents));
});

describe("entrou ou saiu", () => {
  it.each<[string, EntryKind | null]>([
    ["gastei 50 no mercado", "gasto"],
    ["paguei salário da diarista 200", "gasto"],
    ["recebi 100 da Maria", "ganho"],
    ["João me pagou 100", "ganho"],
    ["salário 3200", "ganho"],
    ["+50 bico", "ganho"],
    ["-50 Maria", "gasto"],
    ["mercado 30", null],
  ])("%s", (text, kind) => expect(parse(text).kind).toBe(kind));
});

describe("data escrita", () => {
  it.each([
    ["ontem uber 18", "2026-12-24"],
    ["anteontem uber 18", "2026-12-23"],
    ["uber 18 dia 5", "2026-12-05"],
    ["uber 18 dia 28", "2026-11-28"],
    ["uber 18 dia 31", "2026-10-31"],
    ["uber 18 em 03/12", "2026-12-03"],
    ["uber 18 em 30/12", "2025-12-30"],
    ["uber 18 em 03/12/26", "2026-12-03"],
    ["loja parcela 3/10 50", null],
    ["uber 18", null],
  ])("%s", (text, date) => expect(parse(text).date).toBe(date));
});

describe("forma de pagamento e descrição", () => {
  it.each([
    ["gastei 52,30 no mercado no pix", "PIX", "Mercado"],
    ["padaria 12 no cartão de débito", "DEBIT", "Padaria"],
    ["açaí 20 crédito", "CREDIT", "Açaí"],
    ["feira 30 em dinheiro", "CASH", "Feira"],
    ["recebi 3.200 de salário", null, "Salário"],
    ["pix para João 50", "PIX", "João"],
    ["ontem uber 18", null, "Uber"],
    ["50", null, ""],
    ["recebi 50", null, ""],
  ])("%s", (text, method, description) => {
    expect(parse(text)).toMatchObject({ method, description });
  });
});

describe("categoria sugerida", () => {
  const suggest = (text: string, kind: EntryKind = "gasto") => {
    const entry = parse(text);
    return suggestCategory({ ...entry, kind: entry.kind ?? kind }, [], []);
  };
  it.each([
    ["mercado 52", "mercado"],
    ["almoço 25", "alimentacao-fora"],
    ["uber 18", "transporte"],
    ["remédio 40", "saude"],
    ["salário 3200", "salario"],
    ["pix para João 50", "pix-terceiros"],
    ["recebi pix do João 50", "pix-recebido"],
    ["saque 100", null],
    ["xyz 10", null],
  ])("%s", (text, slug) => expect(suggest(text)).toBe(slug));

  it("lembra da sua última escolha, só na mesma direção", () => {
    const memory = [{ key: "dona cida", kind: "gasto" as const, slug: "moradia" }];
    const input = { description: "Dona Cida", method: null };
    expect(suggestCategory({ ...input, kind: "gasto" }, memory, [])).toBe("moradia");
    expect(suggestCategory({ ...input, kind: "ganho" }, memory, [])).toBeNull();
  });
});
