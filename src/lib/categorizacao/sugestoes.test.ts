import { describe, expect, it } from "vitest";
import { suggestCategories } from "./sugestoes";

const frequent = { OUT: ["saques", "mercado", "pix-terceiros", "lazer", "moradia"], IN: ["salario", "pix-recebido"] };

describe("suggestCategories", () => {
  it("Pix enviado sugere primeiro 'Pix para terceiros'", () => {
    expect(suggestCategories({ amountCents: -5000, paymentMethod: "PIX" }, frequent)).toEqual([
      "pix-terceiros",
      "mercado",
      "lazer",
      "moradia",
    ]);
  });

  it("compra no débito não sugere saque nem Pix, mesmo sendo frequentes", () => {
    expect(suggestCategories({ amountCents: -5000, paymentMethod: "DEBIT" }, frequent)).toEqual([
      "mercado",
      "lazer",
      "moradia",
      "alimentacao-fora",
    ]);
  });

  it("entrada por Pix sugere 'Pix recebido' e nunca categorias de gasto", () => {
    const result = suggestCategories({ amountCents: 5000, paymentMethod: "PIX" }, frequent);
    expect(result[0]).toBe("pix-recebido");
    expect(result).toEqual(["pix-recebido", "salario", "outros-ganhos", "rendimentos"]);
  });

  it("sem histórico, usa as mais comuns e não repete", () => {
    expect(suggestCategories({ amountCents: -100, paymentMethod: "CREDIT" }, { OUT: [], IN: [] })).toEqual(FALLBACK);
    expect(suggestCategories({ amountCents: 100, paymentMethod: "TRANSFER" }, { OUT: [], IN: [] })).toEqual([
      "transferencia-recebida",
      "outros-ganhos",
      "salario",
      "rendimentos",
    ]);
  });
});

const FALLBACK = ["mercado", "alimentacao-fora", "compras", "outros"];
