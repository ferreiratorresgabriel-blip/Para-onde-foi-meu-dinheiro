import { describe, expect, it } from "vitest";
import { formatBRL, formatBRLWhole, formatCompactBRL, formatPercent, formatPlainBRL, formatShare, parseBRL } from "./dinheiro";

// O Intl usa espaço não separável entre "R$" e o número.
const nb = (text: string) => text.replace(/\u00a0/g, " ");

describe("formatBRL", () => {
  it("formata centavos em reais no padrão brasileiro", () => {
    expect(nb(formatBRL(123456))).toBe("R$ 1.234,56");
    expect(nb(formatBRL(5))).toBe("R$ 0,05");
    expect(nb(formatBRL(0))).toBe("R$ 0,00");
    expect(nb(formatBRL(-4590))).toBe("-R$ 45,90");
  });

  it("arredonda sem centavos para números de destaque", () => {
    expect(nb(formatBRLWhole(147277))).toBe("R$ 1.473");
    expect(nb(formatBRLWhole(49))).toBe("R$ 0");
  });

  it("formata porcentagem", () => {
    expect(nb(formatPercent(0.35))).toBe("35%");
    expect(nb(formatPercent(1.2))).toBe("120%");
  });
});

describe("parseBRL", () => {
  it.each([
    ["1.234,56", 123456],
    ["1234,56", 123456],
    ["1234.56", 123456],
    ["R$ 12", 1200],
    ["12,5", 1250],
    ["0,99", 99],
    ["1.234", 123400],
    ["1.234.567,89", 123456789],
    ["1,234.56", 123456],
    ["-45,90", -4590],
    ["45,90-", -4590],
    ["(45,90)", -4590],
    ["  R$ -1.000,00 ", -100000],
  ])("lê %s", (input, expected) => {
    expect(parseBRL(input)).toBe(expected);
  });

  it.each(["", "abc", "12,345", "1,2,3x", "R$", "--5"])("recusa %s", (input) => {
    expect(parseBRL(input)).toBeNull();
  });
});

describe("formatPlainBRL", () => {
  it("preenche campos de valor sem o símbolo, e o resultado volta igual pelo parseBRL", () => {
    expect(formatPlainBRL(123456)).toBe("1.234,56");
    expect(formatPlainBRL(-5000)).toBe("-50,00");
    for (const cents of [0, 5, 123456, -5000, 99999999]) expect(parseBRL(formatPlainBRL(cents))).toBe(cents);
  });
});

describe("valores curtos e fatias", () => {
  const plain = (text: string) => text.replace(/\u00a0/g, " ");
  it("encurta valores grandes para rótulos de gráfico", () => {
    expect(plain(formatCompactBRL(523_400))).toBe("R$ 5,2 mil");
    expect(plain(formatCompactBRL(523_400, false))).toBe("5,2 mil");
    expect(plain(formatCompactBRL(85_000, false))).toBe("850");
    expect(plain(formatCompactBRL(11_990, false))).toBe("120");
    expect(plain(formatCompactBRL(99_990, false))).toBe("1 mil");
  });
  it("uma fatia pequena, mas maior que zero, nunca aparece como 0%", () => {
    expect(formatShare(0.0035)).toBe("menos de 1%");
    expect(formatShare(0.0035, true)).toBe("<1%");
    expect(plain(formatShare(0))).toBe("0%");
    expect(plain(formatShare(0.42))).toBe("42%");
  });
});
