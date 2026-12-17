// Formatação e leitura de valores em reais (pt-BR).
// Todo valor do app é guardado em CENTAVOS (número inteiro).

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

const brlWhole = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

const percent = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 0 });

const plain = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** 123456 -> "R$ 1.234,56" */
export function formatBRL(cents: number): string {
  return brl.format(cents / 100);
}

/** Para números grandes de destaque, sem centavos: 123456 -> "R$ 1.235" */
export function formatBRLWhole(cents: number): string {
  return brlWhole.format(Math.round(cents / 100));
}

/** Para preencher um campo de valor: 123456 -> "1.234,56" (sem "R$") */
export function formatPlainBRL(cents: number): string {
  return plain.format(cents / 100);
}

const compact = new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 });
const wholeNumber = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });

/**
 * Para rótulos curtos de gráfico: 523400 -> "R$ 5,2 mil" (ou "5,2 mil" sem o símbolo).
 * Abaixo de mil, em reais inteiros: 11990 -> "120" (e não "119,9").
 */
export function formatCompactBRL(cents: number, symbol = true): string {
  const reais = Math.abs(cents) < 100_000 ? Math.round(cents / 100) : cents / 100;
  const number = Math.abs(reais) < 1000 ? wholeNumber.format(reais) : compact.format(reais);
  return symbol ? `R$ ${number}` : number;
}

/** 0.35 -> "35%" */
export function formatPercent(ratio: number): string {
  return percent.format(ratio);
}

/** Fatia de um total: como formatPercent, mas um pedacinho maior que zero nunca vira "0%". */
export function formatShare(ratio: number, short = false): string {
  if (ratio > 0 && ratio < 0.005) return short ? "<1%" : "menos de 1%";
  return percent.format(ratio);
}

/**
 * Lê um valor digitado ou vindo de arquivo e devolve centavos.
 * Aceita "1.234,56", "1234,56", "1234.56", "R$ 12", "-45,90".
 * Devolve null se não for um valor válido.
 */
export function parseBRL(input: string): number | null {
  let text = input.trim().replace(/R\$/gi, "").replace(/\s/g, "");
  if (!text) return null;

  let negative = false;
  if (text.startsWith("-") || (text.startsWith("(") && text.endsWith(")"))) {
    negative = true;
    text = text.replace(/^[-(]|\)$/g, "");
  }
  if (text.endsWith("-")) {
    negative = true;
    text = text.slice(0, -1);
  }
  if (!/^[\d.,]+$/.test(text)) return null;

  const lastComma = text.lastIndexOf(",");
  const lastDot = text.lastIndexOf(".");
  let integerPart: string;
  let decimalPart = "";

  if (lastComma >= 0 && lastDot >= 0) {
    // Os dois separadores aparecem: o último é o decimal.
    const decimalIndex = Math.max(lastComma, lastDot);
    integerPart = text.slice(0, decimalIndex).replace(/[.,]/g, "");
    decimalPart = text.slice(decimalIndex + 1);
  } else if (lastComma >= 0) {
    // Só vírgula: padrão brasileiro, vírgula é decimal.
    integerPart = text.slice(0, lastComma).replace(/,/g, "");
    decimalPart = text.slice(lastComma + 1);
  } else if (lastDot >= 0) {
    // Só ponto: "1.234" ou "1.234.567" = milhar; "12.5" ou "12.50" = decimal.
    const groups = text.split(".");
    const looksLikeThousands = groups.length > 1 && groups.slice(1).every((g) => g.length === 3);
    if (looksLikeThousands) {
      integerPart = groups.join("");
    } else {
      integerPart = text.slice(0, lastDot).replace(/\./g, "");
      decimalPart = text.slice(lastDot + 1);
    }
  } else {
    integerPart = text;
  }

  if (!/^\d*$/.test(integerPart) || !/^\d*$/.test(decimalPart)) return null;
  if (decimalPart.length > 2) return null;
  if (!integerPart && !decimalPart) return null;

  const cents = Number(integerPart || "0") * 100 + Number(decimalPart.padEnd(2, "0") || "0");
  if (!Number.isSafeInteger(cents)) return null;
  return negative ? -cents : cents;
}
