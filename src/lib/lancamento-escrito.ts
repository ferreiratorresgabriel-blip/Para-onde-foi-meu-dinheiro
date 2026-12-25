// Entende um lançamento escrito do jeito que se fala: "mercado 52,30 pix",
// "recebi 3.200 de salário", "ontem uber 18". Funções puras: servem na tela e nos testes.
import { categorize, findRule, matchKeyword, type LearnedRule } from "@/lib/categorizacao/classificar";
import { containsWords, ruleKey, tokenize } from "@/lib/categorizacao/normalizar";
import { addDays, addMonths, isISODate, makeDate, type ISODate } from "@/lib/datas";
import { parseBRL } from "@/lib/dinheiro";

export type EntryKind = "gasto" | "ganho";
export type EntryMethod = "CASH" | "PIX" | "DEBIT" | "CREDIT" | "TRANSFER";

/** Categoria que você escolheu antes para a mesma descrição. */
export type EntryMemory = { key: string; kind: EntryKind; slug: string };

export type WrittenEntry = {
  /** null = o texto não dá pista; vale o que está marcado na tela. */
  kind: EntryKind | null;
  amountCents: number | null;
  date: ISODate | null;
  method: EntryMethod | null;
  description: string;
};

const INCOME_WORDS = /\b(recebi|recebido|recebimento|ganhei|entrou|entrada|entrando|caiu|vendi|venda|depositaram|me (?:pagou|pagaram|mandou|mandaram|devolveu|deu))\b/;
const EXPENSE_WORDS = /\b(gastei|gasto|paguei|pagamento|comprei|saiu|saida|saindo|perdi|mandei|enviei|dei)\b/;

const METHODS: [RegExp, EntryMethod][] = [
  [/\b(?:(?:no|em|com|de|via|por|pelo) )?pix\b/, "PIX"],
  [/\b(?:(?:no|em|com|de) )?(?:cartao (?:de |no )?)?debito\b/, "DEBIT"],
  [/\b(?:(?:no|em|com|de) )?(?:cartao (?:de |no )?)?credito\b/, "CREDIT"],
  [/\b(?:(?:no|em|com) )?cartao\b/, "CREDIT"],
  [/\b(?:(?:em|com|no) )?(?:dinheiro(?: vivo)?|especie)\b/, "CASH"],
  [/\b(?:(?:por|via|com) )?(?:transferencia|ted)\b/, "TRANSFER"],
];

// Número solto, com "R$", "mil" ou "reais" em volta. Fica de fora o que está colado em
// letra ou barra: "3x", "13o", "2kg", "3/10".
const AMOUNT =
  /(?<![\w.,/])([+-]\s*)?(r\$\s*)?(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)(\s*mil\b)?(?![\w/]|[.,]\d)(\s*(?:reais|real|contos?|pilas?)\b)?/g;

const CONNECTORS = /^(?:(?:de|do|da|dos|das|no|na|nos|nas|em|com|para|pra|pro|por|o|a|e|um|uma)\s+|[\s,.;:+-]+)/;
const TRAILING = /(?:\s+(?:de|do|da|dos|das|no|na|nos|nas|em|com|para|pra|pro|por|o|a|e)|[\s,.;:+-]+)$/;

/** Minúsculas e sem acento, com o MESMO tamanho do original (para recortar os dois juntos). */
function foldSameLength(text: string): string {
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const char = text[i].normalize("NFD")[0].toLowerCase();
    out += char.length === 1 ? char : text[i];
  }
  return out;
}

/** Último dia 5 que já passou (ou hoje), para "dia 5". */
function lastDayNumber(day: number, today: ISODate): ISODate | null {
  for (let back = 0; back <= 2; back++) {
    const month = addMonths(`${today.slice(0, 7)}-01`, -back);
    const date = `${month.slice(0, 7)}-${String(day).padStart(2, "0")}`;
    if (isISODate(date) && date <= today) return date;
  }
  return null;
}

function writtenDate(match: RegExpExecArray, today: ISODate): ISODate | null {
  const day = Number(match[1]);
  const month = Number(match[2]);
  if (match[3]) {
    const year = Number(match[3].length === 2 ? `20${match[3]}` : match[3]);
    const date = makeDate(year, month, day);
    return isISODate(date) && date <= today ? date : null;
  }
  const year = Number(today.slice(0, 4));
  return [makeDate(year, month, day), makeDate(year - 1, month, day)].find((date) => isISODate(date) && date <= today) ?? null;
}

export function parseWrittenEntry(input: string, today: ISODate): WrittenEntry {
  let original = input.normalize("NFC").replace(/\s+/g, " ").trim();
  let plain = foldSameLength(original);
  const cut = (index: number, length: number) => {
    original = `${original.slice(0, index)} ${original.slice(index + length)}`;
    plain = `${plain.slice(0, index)} ${plain.slice(index + length)}`;
  };

  // 1. Data primeiro, para "dia 5" e "05/12" não virarem o valor.
  let date: ISODate | null = null;
  const word = /\b(hoje|ontem|anteontem)\b/.exec(plain);
  const dayOnly = /\b(?:no )?dia (\d{1,2})\b(?![.,/]\d)/.exec(plain);
  const slash = /(?<![\w/])(?<!parc )(?<!parcela )(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?(?![\w/])/.exec(plain);
  if (word) {
    date = addDays(today, { hoje: 0, ontem: -1, anteontem: -2 }[word[1]] ?? 0);
    cut(word.index, word[0].length);
  } else if (dayOnly) {
    date = lastDayNumber(Number(dayOnly[1]), today);
    if (date) cut(dayOnly.index, dayOnly[0].length);
  } else if (slash) {
    date = writtenDate(slash, today);
    if (date) cut(slash.index, slash[0].length);
  }

  // 2. Valor: o que tem cara de dinheiro ganha; senão, o último número ("2 pizzas 80").
  const candidates = [...plain.matchAll(AMOUNT)].map((match) => {
    const cents = parseBRL(match[3]);
    const looksLikeMoney = Boolean(match[2] || match[4] || match[5] || /[.,]/.test(match[3]));
    return { match, looksLikeMoney, cents: cents === null ? null : match[4] ? cents * 1000 : cents };
  });
  const valid = candidates.filter((item) => item.cents !== null && item.cents > 0);
  const chosen = valid.findLast((item) => item.looksLikeMoney) ?? valid.at(-1);
  const sign = chosen?.match[1]?.trim();
  if (chosen) cut(chosen.match.index, chosen.match[0].length);

  // 3. Forma de pagamento.
  let method: EntryMethod | null = null;
  for (const [pattern, value] of METHODS) {
    const match = pattern.exec(plain);
    if (!match) continue;
    method = value;
    cut(match.index, match[0].length);
    break;
  }

  // 4. Entrou ou saiu: quem aparece primeiro na frase manda.
  const income = INCOME_WORDS.exec(plain);
  const expense = EXPENSE_WORDS.exec(plain);
  let kind: EntryKind | null = null;
  if (income && (!expense || income.index < expense.index)) kind = "ganho";
  else if (expense) kind = "gasto";
  else if (sign) kind = sign === "+" ? "ganho" : "gasto";
  else if (matchKeyword(plain, "IN") && !matchKeyword(plain, "OUT")) kind = "ganho";

  const verb = income && kind === "ganho" ? income : expense;
  if (verb && !/^(venda|pagamento)$/.test(verb[1])) cut(verb.index, verb[0].length);

  return { kind, amountCents: chosen?.cents ?? null, date, method, description: tidy(original) };
}

/** Tira espaços e preposições soltas das pontas e começa com maiúscula. */
function tidy(text: string): string {
  let result = text.replace(/\s+/g, " ").trim();
  for (let previous = ""; previous !== result; ) {
    previous = result;
    // As preposições não têm acento nem mudam de tamanho: dá para recortar pelo texto simplificado.
    const start = CONNECTORS.exec(foldSameLength(`${result} `));
    if (start) result = result.slice(Math.min(start[0].length, result.length));
    const end = TRAILING.exec(foldSameLength(` ${result}`));
    if (end) result = result.slice(0, Math.max(0, result.length - end[0].length));
  }
  return (result.charAt(0).toUpperCase() + result.slice(1)).slice(0, 120).trim();
}

// Palavras do dia a dia que não aparecem em extrato (por isso ficam fora de palavras-chave.ts).
const SPOKEN: Record<EntryKind, Record<string, string[]>> = {
  gasto: {
    moradia: ["moradia", "casa", "agua", "gas", "celular", "telefone", "moveis"],
    mercado: ["compras do mes", "compra do mes", "verduras", "frutas", "carne"],
    "alimentacao-fora": [
      "alimentacao", "almoco", "janta", "jantar", "marmita", "salgado", "pao", "hamburguer", "sorvete", "refeicao", "comer",
    ],
    transporte: ["abastecer", "abasteci", "carro", "moto", "corrida"],
    saude: ["saude", "remedio", "remedios", "consulta", "terapeuta"],
    educacao: ["educacao", "estudo", "estudos", "mensalidade"],
    lazer: ["lazer", "passeio", "viagem", "cerveja", "praia", "futebol"],
    compras: ["compras", "roupa", "camisa", "camiseta", "calca", "tenis", "sapato"],
    "dividas-juros": ["divida", "dividas"],
    outros: ["outros", "cabelo", "cabeleireiro", "barbeiro", "manicure", "doacao", "dizimo"],
  },
  ganho: {
    salario: ["vale", "pagamento"],
    "outros-ganhos": ["venda", "vendas", "freela", "freelance", "bico", "extra", "servico", "cliente", "comissao", "outros"],
  },
};

export type SuggestInput = { description: string; kind: EntryKind; method: EntryMethod | null };

/**
 * Categoria provável: 1. o que você escolheu antes para a mesma descrição; 2. as regras
 * aprendidas; 3. palavras conhecidas; 4. Pix e transferência. null = melhor você escolher.
 */
export function suggestCategory({ description, kind, method }: SuggestInput, memory: EntryMemory[], rules: LearnedRule[]): string | null {
  const direction = kind === "gasto" ? "OUT" : "IN";
  const key = ruleKey(description);
  const remembered = key ? memory.find((item) => item.kind === kind && item.key === key) : undefined;
  if (remembered) return remembered.slug;

  const rule = findRule(description, direction, rules);
  if (rule?.categorySlug) return rule.categorySlug;

  const words = tokenize(description);
  const spoken = () =>
    Object.entries(SPOKEN[kind]).find(([, list]) => list.some((text) => containsWords(words, text.split(" "))))?.[0] ?? null;
  const known = matchKeyword(description, direction) ?? spoken();
  // Sacar não é gastar: quem escreve "saque" precisa dizer para onde o dinheiro foi.
  if (known === "saques") return null;
  if (known) return known;

  if (method !== "PIX" && method !== "TRANSFER") return null;
  return categorize({
    description: "",
    amountCents: kind === "gasto" ? -1 : 1,
    accountType: "CHECKING",
    paymentMethod: method,
  }).categorySlug;
}
