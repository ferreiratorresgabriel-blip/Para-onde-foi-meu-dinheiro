// Códigos COMPE dos bancos mais comuns, para sugerir o nome do banco ao criar a conta.
const BANKS: Record<string, string> = {
  "001": "Banco do Brasil",
  "033": "Santander",
  "041": "Banrisul",
  "077": "Inter",
  "102": "XP",
  "104": "Caixa",
  "197": "Stone",
  "208": "BTG Pactual",
  "212": "Banco Original",
  "237": "Bradesco",
  "260": "Nubank",
  "290": "PagBank",
  "323": "Mercado Pago",
  "336": "C6 Bank",
  "341": "Itaú",
  "380": "PicPay",
  "403": "Cora",
  "422": "Safra",
  "655": "Neon",
  "748": "Sicredi",
  "756": "Sicoob",
};

/** "0341" ou "341" -> "Itaú". Devolve null para códigos desconhecidos. */
export function bankName(code: string | null | undefined): string | null {
  if (!code || !/^\d{1,4}$/.test(code)) return null;
  return BANKS[String(Number(code)).padStart(3, "0")] ?? null;
}

/** Normaliza o código para 3 dígitos ("0341" -> "341"). */
export function normalizeBankCode(code: string | null | undefined): string | null {
  if (!code) return null;
  const digits = code.replace(/\D/g, "");
  if (!digits || digits.length > 4) return null;
  return String(Number(digits)).padStart(3, "0");
}
