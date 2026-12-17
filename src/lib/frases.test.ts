import { describe, expect, it } from "vitest";
import type { CategoryLine } from "@/lib/calculos/mes";
import { categoryLightPhrase, comparisonPhrase, monthLightPhrase, paceLightPhrase, villainPhrase } from "./frases";

// O Intl separa "R$" do número com um espaço que não quebra a linha.
const plain = (text: string) => text.replace(/\u00a0/g, " ");

const line = (patch: Partial<CategoryLine>): CategoryLine => ({
  categoryId: 1,
  totalCents: 30_000,
  count: 3,
  share: 0.25,
  expectedCents: 20_000,
  light: "vermelho",
  previousCents: null,
  ...patch,
});

describe("frases do semáforo", () => {
  it("o total do mês sempre vem com uma frase, nunca só a cor", () => {
    expect(monthLightPhrase("aprendendo", 10_000, null)).toBe("Ainda estou aprendendo seu padrão");
    expect(plain(monthLightPhrase("verde", 80_000, 100_000))).toBe("Gastos R$ 200,00 abaixo da média até hoje");
    expect(plain(monthLightPhrase("amarelo", 100_000, 100_000, true))).toBe("Gastos na média no mês");
    expect(plain(monthLightPhrase("vermelho", 125_000, 100_000, true))).toBe("Gastos R$ 250,00 acima da média no mês");
  });

  it("cada categoria diz quanto passou ou sobrou da média", () => {
    expect(plain(categoryLightPhrase("vermelho", 30_000, 20_000))).toBe("R$ 100,00 acima da média");
    expect(plain(categoryLightPhrase("verde", 15_000, 20_000))).toBe("R$ 50,00 abaixo da média");
    expect(categoryLightPhrase("vermelho", 5_000, 0)).toBe("Fora do seu costume");
    expect(categoryLightPhrase("amarelo", 20_000, 20_000)).toBe("Na média");
    expect(categoryLightPhrase("aprendendo", 20_000, null)).toBe("Aprendendo seu padrão");
  });

  it("o limite do dia compara o ritmo e avisa quando o dinheiro acabou", () => {
    expect(plain(paceLightPhrase("verde", 5_000, 100_000))).toBe("Seu ritmo de R$ 50,00 por dia cabe no limite");
    expect(plain(paceLightPhrase("vermelho", 9_000, 100_000))).toBe("Seu ritmo de R$ 90,00 por dia passa do limite");
    expect(paceLightPhrase("vermelho", 9_000, -500)).toBe("O dinheiro do mês já acabou");
  });

  it("comparação com o mês anterior ignora diferenças de centavos", () => {
    expect(comparisonPhrase(10_050, 10_000, "novembro")).toBe("igual a novembro");
    expect(plain(comparisonPhrase(14_000, 10_000, "novembro"))).toBe("R$ 40,00 a mais que em novembro");
    expect(plain(comparisonPhrase(6_000, 10_000, "novembro"))).toBe("R$ 40,00 a menos que em novembro");
  });

  it("explica por que a categoria é o maior vilão", () => {
    expect(plain(villainPhrase({ line: line({}), reason: "acima-da-media", excessCents: 10_000 }))).toBe(
      "R$ 100,00 acima da sua média até hoje",
    );
    expect(plain(villainPhrase({ line: line({ light: "aprendendo", expectedCents: null }), reason: "maior-gasto" }))).toBe(
      "Onde mais saiu dinheiro: R$ 300,00 (25% do total)",
    );
    expect(plain(villainPhrase({ line: line({ light: "verde" }), reason: "maior-gasto" }))).toBe(
      "Onde mais saiu dinheiro: R$ 300,00 (25% do total), mas dentro da sua média",
    );
  });
});
