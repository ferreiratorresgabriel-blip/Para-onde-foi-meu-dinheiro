// Simplifica descrições de extrato para comparar textos de bancos diferentes.

/** "Pão de Açúcar*Loja 12" -> "pao de acucar loja 12" */
export function normalizeText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Palavras da descrição já simplificadas. */
export function tokenize(text: string): string[] {
  const normalized = normalizeText(text);
  return normalized ? normalized.split(" ") : [];
}

/**
 * Palavras que aparecem em qualquer extrato e não dizem quem recebeu o dinheiro
 * (forma de pagamento, preposições, sufixos de empresa). Ficam de fora das regras aprendidas.
 */
const GENERIC_WORDS = new Set([
  "compra", "cartao", "credito", "debito", "deb", "cred", "visa", "master", "mastercard", "elo",
  "electron", "maestro", "hipercard", "amex", "pix", "ted", "doc", "tef", "transf", "transferencia",
  "enviado", "enviada", "recebido", "recebida", "env", "rec", "pagamento", "pagto", "pgto", "pag",
  "parc", "parcela", "de", "da", "do", "das", "dos", "para", "em", "no", "na", "br", "ltda", "me",
  "eireli", "epp", "mei", "sa", "conta", "cc", "ag", "agencia", "online",
]);

/**
 * Chave usada nas regras aprendidas: sem números, códigos e palavras genéricas.
 * "PIX ENVIADO MARIA SOUZA 123.456" -> "maria souza"; "UBER *TRIP 2XKJH" -> "uber trip".
 * Devolve "" quando não sobra nada que identifique o gasto.
 */
export function ruleKey(description: string): string {
  return tokenize(description)
    .filter((word) => !/\d/.test(word) && word.length > 1 && !GENERIC_WORDS.has(word))
    .join(" ");
}

/** As palavras de `needle` aparecem juntas e na mesma ordem dentro de `haystack`? */
export function containsWords(haystack: string[], needle: string[], lastIsPrefix = false): boolean {
  if (needle.length === 0 || needle.length > haystack.length) return false;
  const last = needle.length - 1;
  for (let start = 0; start + needle.length <= haystack.length; start++) {
    let matches = true;
    for (let i = 0; i < needle.length; i++) {
      const word = haystack[start + i];
      const ok = i === last && lastIsPrefix ? word.startsWith(needle[i]) : word === needle[i];
      if (!ok) {
        matches = false;
        break;
      }
    }
    if (matches) return true;
  }
  return false;
}

/**
 * A chave de uma descrição bate com o padrão de uma regra aprendida?
 * Padrão de várias palavras: elas aparecem juntas, em qualquer ponto ("mercado joao").
 * Padrão de uma palavra só: precisa ser a primeira, porque palavra solta engana
 * ("eletronica", de "TRANSF ELETRONICA 0042", não pode pegar "LOJA ELETRONICA").
 */
export function matchesPattern(keyWords: string[], pattern: string[]): boolean {
  if (pattern.length === 1) return keyWords[0] === pattern[0];
  return containsWords(keyWords, pattern);
}

/** Remove uma sequência de palavras (todas as vezes que aparecer). */
export function removeWords(haystack: string[], needle: string[]): string[] {
  if (needle.length === 0) return haystack;
  const result: string[] = [];
  for (let i = 0; i < haystack.length; i++) {
    if (needle.every((word, offset) => haystack[i + offset] === word)) {
      i += needle.length - 1;
      continue;
    }
    result.push(haystack[i]);
  }
  return result;
}
