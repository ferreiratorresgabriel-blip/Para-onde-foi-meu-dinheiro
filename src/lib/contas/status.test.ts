import { describe, expect, it } from "vitest";
import { billStatus, dueText } from "./status";

const today = "2026-12-17";

describe("status das contas a pagar", () => {
  it("classifica pelo vencimento e pagamento", () => {
    expect(billStatus({ dueDate: "2026-12-20", paidDate: null }, today)).toBe("a-vencer");
    expect(billStatus({ dueDate: "2026-12-17", paidDate: null }, today)).toBe("vence-hoje");
    expect(billStatus({ dueDate: "2026-12-15", paidDate: null }, today)).toBe("atrasada");
    expect(billStatus({ dueDate: "2026-12-15", paidDate: "2026-12-16" }, today)).toBe("paga");
  });

  it("descreve o vencimento em linguagem do dia a dia", () => {
    expect(dueText({ dueDate: "2026-12-17", paidDate: null }, today)).toBe("vence hoje");
    expect(dueText({ dueDate: "2026-12-18", paidDate: null }, today)).toBe("vence amanhã");
    expect(dueText({ dueDate: "2026-12-20", paidDate: null }, today)).toBe("vence em 3 dias");
    expect(dueText({ dueDate: "2026-12-16", paidDate: null }, today)).toBe("venceu ontem");
    expect(dueText({ dueDate: "2026-12-15", paidDate: null }, today)).toBe("venceu há 2 dias");
    expect(dueText({ dueDate: "2026-12-15", paidDate: "2026-12-15" }, today)).toBe("paga em dia");
    expect(dueText({ dueDate: "2026-12-15", paidDate: "2026-12-16" }, today)).toBe("paga com atraso");
  });
});
