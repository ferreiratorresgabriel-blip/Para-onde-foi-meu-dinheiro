import { describe, expect, it } from "vitest";
import { thresholdsSchema } from "./formularios";
import { monthFromQuery } from "./validacao";

describe("mês vindo do endereço (?mes=)", () => {
  it("aceita um mês válido até o mês atual", () => {
    expect(monthFromQuery("2026-11", "2026-12")).toBe("2026-11");
    expect(monthFromQuery("2026-12", "2026-12")).toBe("2026-12");
  });

  it("volta para o mês atual com valor estranho, futuro ou repetido", () => {
    for (const value of [undefined, "", "2026-13", "2026-1", "2027-01", "'; drop table", ["2026-11", "2026-10"]]) {
      expect(monthFromQuery(value, "2026-12"), String(value)).toBe("2026-12");
    }
  });
});

describe("limites do semáforo", () => {
  it("aceita valores entre os limites e converte texto em número", () => {
    expect(thresholdsSchema.parse({ verdeAbaixo: "85", vermelhoAcima: "120" })).toEqual({ verdeAbaixo: 85, vermelhoAcima: 120 });
    expect(thresholdsSchema.parse({ verdeAbaixo: "95", vermelhoAcima: "100" })).toEqual({ verdeAbaixo: 95, vermelhoAcima: 100 });
  });

  it("recusa números fora da faixa, quebrados ou com o verde acima do vermelho", () => {
    const invalid = [
      { verdeAbaixo: "40", vermelhoAcima: "110" },
      { verdeAbaixo: "90", vermelhoAcima: "250" },
      { verdeAbaixo: "90.5", vermelhoAcima: "110" },
      { verdeAbaixo: "100", vermelhoAcima: "100" },
      { verdeAbaixo: "abc", vermelhoAcima: "110" },
      { verdeAbaixo: "90" },
    ];
    for (const values of invalid) {
      expect(thresholdsSchema.safeParse(values).success, JSON.stringify(values)).toBe(false);
    }
  });
});
