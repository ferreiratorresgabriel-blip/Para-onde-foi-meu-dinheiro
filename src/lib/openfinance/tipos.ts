// Open Finance: o que o app precisa de um agregador de bancos (hoje a Pluggy). As telas e a
// sincronização só conhecem estes tipos, nunca o formato de um agregador específico.
//
// Segurança: a pessoa digita a senha do banco (ou autoriza no app do banco) dentro da janela
// do agregador. O app nunca vê nem guarda senhas: só o identificador da conexão e das contas.
import type { PaymentMethod } from "@/generated/prisma/enums";
import type { ISODate } from "@/lib/datas";

/** Situação de uma conexão, como o agregador informa. */
export type ItemStatus =
  | "UPDATED"
  | "UPDATING"
  | "WAITING_USER_INPUT"
  | "WAITING_USER_ACTION"
  | "MERGING"
  | "LOGIN_ERROR"
  | "OUTDATED";

export type ProviderItem = {
  id: string;
  /** Nome da instituição, como "Banco Alfa". */
  institution: string;
  status: ItemStatus;
  /** Detalhe da última execução: "SUCCESS", "SITE_NOT_AVAILABLE", "TRANSACTIONS_IN_PROGRESS"... */
  executionStatus: string | null;
  /** Quando o agregador terminou de buscar dados no banco pela última vez. */
  lastUpdatedAt: Date | null;
  /** Até quando vale a autorização dada no banco (Open Finance). */
  consentExpiresAt: Date | null;
};

export type ProviderAccountType = "CHECKING" | "SAVINGS" | "CREDIT_CARD";

export type ProviderAccount = {
  id: string;
  /** Nome curto, sem número de conta: "Conta corrente", "Cartão Gold". */
  name: string;
  type: ProviderAccountType;
  /** Saldo de hoje (conta corrente e poupança). No cartão, null: cada banco informa de um jeito. */
  balanceCents: number | null;
};

export type ProviderTransaction = {
  id: string;
  /** Data no horário de Brasília. */
  date: ISODate;
  /** Negativo = saiu. */
  amountCents: number;
  description: string;
  /** Ainda não confirmada pelo banco (fica de fora até confirmar). */
  pending: boolean;
  /** Forma de pagamento informada pelo banco, quando informa. */
  paymentMethod: PaymentMethod | null;
  /** Categoria que o agregador sugere (texto livre, em inglês ou português). */
  categoryHint: string | null;
  installment: { number: number; total: number } | null;
};

export interface BankProvider {
  /** Token de curta duração para abrir a janela de conexão (ou de reconexão de um item). */
  connectToken(itemId?: string): Promise<string>;
  item(itemId: string): Promise<ProviderItem>;
  /** Pede para o agregador buscar dados novos no banco. A busca termina depois, sozinha. */
  requestUpdate(itemId: string): Promise<ProviderItem>;
  deleteItem(itemId: string): Promise<void>;
  accounts(itemId: string): Promise<ProviderAccount[]>;
  /** Movimentações de uma conta entre duas datas (inclusive). */
  transactions(accountId: string, from: ISODate, to: ISODate): Promise<ProviderTransaction[]>;
}

export type ProviderErrorKind =
  | "credenciais"
  | "nao-encontrado"
  | "recusado"
  | "limite"
  | "fora-do-ar"
  | "sem-conexao"
  | "resposta-invalida";

/** Erro do agregador, já classificado. Nunca carrega dados da pessoa nem as chaves. */
export class ProviderError extends Error {
  constructor(
    readonly kind: ProviderErrorKind,
    readonly status?: number,
  ) {
    super(`Open Finance: ${kind}${status ? ` (HTTP ${status})` : ""}`);
    this.name = "ProviderError";
  }
}

/** Frase para a tela, sem detalhes técnicos. */
export const PROVIDER_ERROR_TEXT: Record<ProviderErrorKind, string> = {
  credenciais: "A Pluggy não aceitou as chaves do app. Confira PLUGGY_CLIENT_ID e PLUGGY_CLIENT_SECRET no .env.",
  "nao-encontrado": "Essa conexão não existe mais na Pluggy. Desconecte e conecte o banco de novo.",
  recusado: "A Pluggy recusou o pedido agora. Tente de novo mais tarde.",
  limite: "A Pluggy recebeu pedidos demais. O app tenta de novo sozinho mais tarde.",
  "fora-do-ar": "A Pluggy está fora do ar. O app tenta de novo sozinho mais tarde.",
  "sem-conexao": "Não consegui falar com a Pluggy. Confira a internet do computador onde o app roda.",
  "resposta-invalida": "A resposta da Pluggy veio num formato inesperado. O app tenta de novo mais tarde.",
};
