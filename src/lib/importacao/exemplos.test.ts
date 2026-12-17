import { describe, expect, it } from "vitest";
import type { AccountType } from "@/generated/prisma/enums";
import { categorize, detectPaymentMethod, parseInstallment } from "@/lib/categorizacao/classificar";
import { deriveInitialBalance, reconcile } from "@/lib/calculos/conciliacao";
import { findTransferPairs } from "@/lib/calculos/transferencias";
import { addDays } from "@/lib/datas";
import { sampleCardCsv, sampleOfx } from "./exemplos";
import { parseStatement } from "./extrato";
import type { StatementRow } from "./tipos";

const today = "2026-12-17";

function classify(rows: StatementRow[], accountType: AccountType) {
  return rows.map((row) => {
    const paymentMethod = detectPaymentMethod({ ...row, accountType });
    return { ...row, paymentMethod, ...categorize({ ...row, accountType, paymentMethod }) };
  });
}

describe("extrato OFX de exemplo", () => {
  const statement = parseStatement(sampleOfx(today), today);

  it("é lido como OFX em windows-1252, com acentos e datas dos últimos 35 dias", () => {
    expect(statement.format).toBe("OFX");
    expect(statement.rows).toHaveLength(17);
    expect(statement.rows.map((r) => r.description)).toContain("CRÉDITO SALÁRIO EMPRESA ALFA");
    expect(statement.rows.every((r) => r.date <= today && r.date >= addDays(today, -35))).toBe(true);
    expect(new Set(statement.rows.map((r) => r.externalId)).size).toBe(17);
  });

  it("o saldo do arquivo fecha a conta: a conferência dá certo na primeira importação", () => {
    const initial = deriveInitialBalance(statement.balance!, statement.rows)!;
    expect(initial.initialBalanceCents).toBe(100000);
    const result = reconcile({
      ...initial,
      reportedBalanceCents: statement.balance!.cents,
      reportedBalanceDate: statement.balance!.date,
      transactions: statement.rows,
    });
    expect(result.status).toBe("confere");
  });

  it("categoriza quase tudo sozinho e deixa duas para você organizar", () => {
    const rows = classify(statement.rows, "CHECKING");
    const by = (text: string) => rows.find((r) => r.description.includes(text))!;
    expect(rows.filter((r) => !r.categorySlug && !r.isTransfer).map((r) => r.description)).toEqual([
      "PAG*CASA DO PÃO",
      "PAG*BAZAR DA ESQUINA",
    ]);
    expect(rows.filter((r) => r.isTransfer).map((r) => r.description)).toEqual([
      "PAGAMENTO FATURA CARTÃO",
      "APLICAÇÃO CDB",
      "RESGATE CDB",
    ]);
    expect(by("SALÁRIO").categorySlug).toBe("salario");
    expect(by("CONDOMÍNIO").categorySlug).toBe("moradia");
    expect(by("SUPERMERCADO").categorySlug).toBe("mercado");
    expect(by("PIX ENVIADO").categorySlug).toBe("pix-terceiros");
    expect(by("SAQUE").categorySlug).toBe("saques");
    expect(by("SAQUE").paymentMethod).toBe("WITHDRAWAL");
    expect(by("FARMÁCIA").categorySlug).toBe("saude");
    expect(by("UBER").categorySlug).toBe("transporte");
    expect(by("PIX RECEBIDO").categorySlug).toBe("pix-recebido");
    expect(by("ENERGIA").categorySlug).toBe("moradia");
    expect(by("TARIFA").categorySlug).toBe("dividas-juros");
    expect(by("REND PAGO").categorySlug).toBe("rendimentos");
    expect(by("RESTAURANTE").categorySlug).toBe("alimentacao-fora");
  });
});

describe("fatura CSV de exemplo", () => {
  const statement = parseStatement(new TextEncoder().encode(sampleCardCsv(today)), today);
  // No cartão, com a maioria dos valores positivos, a importação inverte os sinais.
  const inverted = statement.rows.map((row) => ({ ...row, amountCents: -row.amountCents }));

  it("é lida como CSV com as compras positivas", () => {
    expect(statement.format).toBe("CSV");
    expect(statement.rows).toHaveLength(11);
    expect(statement.rows.filter((r) => r.amountCents > 0).length / statement.rows.length).toBeGreaterThan(0.6);
  });

  it("depois de inverter: pagamento é transferência, estorno diminui compras e uma fica sem categoria", () => {
    const rows = classify(inverted, "CREDIT_CARD");
    const by = (text: string) => rows.find((r) => r.description.includes(text))!;
    expect(by("Pagamento recebido").isTransfer).toBe(true);
    expect(by("Estorno").amountCents).toBe(9990);
    expect(by("Estorno").categorySlug).toBe("compras");
    expect(rows.filter((r) => !r.categorySlug && !r.isTransfer).map((r) => r.description)).toEqual(["Mp *Artesanato Silva"]);
    expect(parseInstallment(by("Parcela").description, "CREDIT_CARD")).toEqual({ number: 2, total: 6 });
  });

  it("o pagamento da fatura forma par com o pagamento no extrato da conta", () => {
    const checking = classify(parseStatement(sampleOfx(today), today).rows, "CHECKING");
    const card = classify(inverted, "CREDIT_CARD");
    const candidates = [
      ...checking.map((r, i) => ({ ...r, id: i + 1, accountId: 1, categoryLocked: false, transferPeerId: null })),
      ...card.map((r, i) => ({ ...r, id: 100 + i, accountId: 2, categoryLocked: false, transferPeerId: null })),
    ];
    const pairs = findTransferPairs(candidates);
    expect(pairs).toHaveLength(1);
    const out = candidates.find((c) => c.id === pairs[0].outId)!;
    const into = candidates.find((c) => c.id === pairs[0].inId)!;
    expect(out.description).toBe("PAGAMENTO FATURA CARTÃO");
    expect(into.description).toBe("Pagamento recebido");
  });
});
