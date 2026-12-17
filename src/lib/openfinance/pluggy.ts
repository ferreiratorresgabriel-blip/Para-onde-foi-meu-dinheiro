// Cliente da Pluggy (agregador de Open Finance), só com fetch. Recebe as chaves prontas
// e o fetch pode ser trocado nos testes. Tudo que chega da API passa por validação (zod)
// antes de virar dado do app. Nada aqui escreve em log: os erros só dizem o tipo e o HTTP.
import { z } from "zod";
import { addDays, type ISODate } from "@/lib/datas";
import { cleanDescription } from "@/lib/importacao/tipos";
import { localDateOf, paymentMethodOf } from "./mapear";
import {
  ProviderError,
  type BankProvider,
  type ItemStatus,
  type ProviderAccount,
  type ProviderItem,
  type ProviderTransaction,
} from "./tipos";

export type PluggyOptions = {
  clientId: string;
  clientSecret: string;
  apiUrl: string;
  fetch?: typeof fetch;
  now?: () => number;
};

/** A chave de acesso da Pluggy vale 2 horas: o app renova um pouco antes. */
const API_KEY_TTL_MS = 100 * 60_000;
const TIMEOUT_MS = 30_000;
/** Limite de páginas por conta numa busca (cada página traz centenas de movimentações). */
const MAX_PAGES = 50;
/** Identifica a pessoa do app para a Pluggy (o app tem uma pessoa só). */
const CLIENT_USER_ID = "para-onde-foi-meu-dinheiro";

const ITEM_STATUSES = new Set<ItemStatus>([
  "UPDATED",
  "UPDATING",
  "WAITING_USER_INPUT",
  "WAITING_USER_ACTION",
  "MERGING",
  "LOGIN_ERROR",
  "OUTDATED",
]);

const AuthSchema = z.object({ apiKey: z.string().min(1) });
const ConnectTokenSchema = z.object({ accessToken: z.string().min(1) });

const ItemSchema = z.object({
  id: z.string().min(1),
  status: z.string(),
  executionStatus: z.string().nullish(),
  lastUpdatedAt: z.string().nullish(),
  consentExpiresAt: z.string().nullish(),
  connector: z.object({ name: z.string() }).nullish(),
});

const AccountSchema = z.object({
  id: z.string().min(1),
  type: z.string(),
  subtype: z.string().nullish(),
  name: z.string().nullish(),
  marketingName: z.string().nullish(),
  balance: z.number().nullish(),
});
const AccountsPageSchema = z.object({ results: z.array(z.unknown()) });

const TransactionSchema = z.object({
  id: z.string().min(1),
  date: z.string(),
  description: z.string().nullish(),
  descriptionRaw: z.string().nullish(),
  type: z.enum(["DEBIT", "CREDIT"]),
  amount: z.number().finite(),
  status: z.string().nullish(),
  category: z.string().nullish(),
  operationType: z.string().nullish(),
  paymentData: z.object({ paymentMethod: z.string().nullish() }).nullish(),
  creditCardMetadata: z
    .object({ installmentNumber: z.number().nullish(), totalInstallments: z.number().nullish() })
    .nullish(),
});
const TransactionsPageSchema = z.object({ results: z.array(z.unknown()), next: z.string().nullish() });

type PluggyTransaction = z.infer<typeof TransactionSchema>;

function dateOrNull(value: string | null | undefined): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function toProviderItem(raw: unknown): ProviderItem {
  const parsed = ItemSchema.safeParse(raw);
  if (!parsed.success) throw new ProviderError("resposta-invalida");
  const item = parsed.data;
  return {
    id: item.id,
    institution: item.connector?.name.trim() || "Banco",
    // Situação desconhecida conta como "desatualizada": o app tenta de novo depois.
    status: ITEM_STATUSES.has(item.status as ItemStatus) ? (item.status as ItemStatus) : "OUTDATED",
    executionStatus: item.executionStatus ?? null,
    lastUpdatedAt: dateOrNull(item.lastUpdatedAt),
    consentExpiresAt: dateOrNull(item.consentExpiresAt),
  };
}

const DEFAULT_ACCOUNT_NAME: Record<ProviderAccount["type"], string> = {
  CHECKING: "Conta corrente",
  SAVINGS: "Poupança",
  CREDIT_CARD: "Cartão de crédito",
};

/** Conta do agregador no formato do app. Números de conta nunca entram no nome. */
export function toProviderAccount(raw: unknown): ProviderAccount | null {
  const parsed = AccountSchema.safeParse(raw);
  if (!parsed.success) return null;
  const account = parsed.data;
  const type: ProviderAccount["type"] =
    account.type === "CREDIT" || account.subtype === "CREDIT_CARD"
      ? "CREDIT_CARD"
      : account.subtype === "SAVINGS_ACCOUNT"
        ? "SAVINGS"
        : "CHECKING";
  const name = (account.marketingName || account.name || "")
    .replace(/\d[\d.\-/ ]{3,}\d/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
  return {
    id: account.id,
    name: name || DEFAULT_ACCOUNT_NAME[type],
    type,
    balanceCents:
      type !== "CREDIT_CARD" && typeof account.balance === "number" ? Math.round(account.balance * 100) : null,
  };
}

/**
 * Movimentação do agregador no formato do app. O sinal vem do tipo (DEBIT = saiu,
 * CREDIT = entrou), que vale igual para conta e cartão. null = linha sem data ou valor.
 */
export function toProviderTransaction(raw: unknown): ProviderTransaction | null {
  const parsed = TransactionSchema.safeParse(raw);
  if (!parsed.success) return null;
  const tx: PluggyTransaction = parsed.data;
  const date = localDateOf(tx.date);
  const cents = Math.round(Math.abs(tx.amount) * 100);
  if (!date || cents === 0) return null;
  const number = tx.creditCardMetadata?.installmentNumber;
  const total = tx.creditCardMetadata?.totalInstallments;
  const installment =
    Number.isInteger(number) && Number.isInteger(total) && number! >= 1 && total! >= 2 && number! <= total!
      ? { number: number!, total: total! }
      : null;
  return {
    id: tx.id,
    date,
    amountCents: tx.type === "CREDIT" ? cents : -cents,
    description: cleanDescription(tx.description || tx.descriptionRaw || "") || "Sem descrição",
    pending: tx.status === "PENDING",
    paymentMethod: paymentMethodOf([tx.paymentData?.paymentMethod, tx.operationType]),
    categoryHint: tx.category?.trim() || null,
    installment,
  };
}

function errorFor(status: number, isAuth: boolean): ProviderError {
  if (isAuth && status >= 400 && status < 500) return new ProviderError("credenciais", status);
  if (status === 401) return new ProviderError("credenciais", status);
  if (status === 404) return new ProviderError("nao-encontrado", status);
  if (status === 429) return new ProviderError("limite", status);
  if (status >= 500) return new ProviderError("fora-do-ar", status);
  return new ProviderError("recusado", status);
}

type SendOptions = {
  query?: Record<string, string | undefined>;
  body?: unknown;
  auth?: boolean;
  retried?: boolean;
};

export function createPluggyProvider(options: PluggyOptions): BankProvider {
  const doFetch = options.fetch ?? fetch;
  const now = options.now ?? Date.now;
  let apiKey: { value: string; expiresAt: number } | null = null;

  async function authenticate(): Promise<string> {
    if (apiKey && apiKey.expiresAt > now()) return apiKey.value;
    const response = await send("POST", "/auth", {
      body: { clientId: options.clientId, clientSecret: options.clientSecret },
      auth: false,
    });
    const parsed = AuthSchema.safeParse(response);
    if (!parsed.success) throw new ProviderError("resposta-invalida");
    apiKey = { value: parsed.data.apiKey, expiresAt: now() + API_KEY_TTL_MS };
    return apiKey.value;
  }

  async function send(method: string, path: string, request: SendOptions = {}): Promise<unknown> {
    const { query, body, auth = true, retried = false } = request;
    const url = new URL(`${options.apiUrl}${path}`);
    for (const [key, value] of Object.entries(query ?? {})) {
      if (value !== undefined) url.searchParams.set(key, value);
    }
    const headers: Record<string, string> = { accept: "application/json" };
    if (body !== undefined) headers["content-type"] = "application/json";
    if (auth) headers["X-API-KEY"] = await authenticate();

    let response: Response;
    try {
      response = await doFetch(url, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
        cache: "no-store",
      });
    } catch {
      throw new ProviderError("sem-conexao");
    }
    // Chave vencida antes da hora: pede outra e tenta uma vez de novo.
    if (response.status === 401 && auth && !retried) {
      apiKey = null;
      return send(method, path, { ...request, retried: true });
    }
    if (!response.ok) throw errorFor(response.status, !auth);
    if (response.status === 204) return null;
    const text = await response.text();
    if (!text) return null;
    try {
      return JSON.parse(text);
    } catch {
      throw new ProviderError("resposta-invalida");
    }
  }

  const itemPath = (itemId: string) => `/items/${encodeURIComponent(itemId)}`;

  return {
    async connectToken(itemId?: string) {
      const response = await send("POST", "/connect_token", {
        body: { ...(itemId ? { itemId } : {}), options: { clientUserId: CLIENT_USER_ID, avoidDuplicates: true } },
      });
      const parsed = ConnectTokenSchema.safeParse(response);
      if (!parsed.success) throw new ProviderError("resposta-invalida");
      return parsed.data.accessToken;
    },

    async item(itemId: string) {
      return toProviderItem(await send("GET", itemPath(itemId)));
    },

    async requestUpdate(itemId: string) {
      return toProviderItem(await send("PATCH", itemPath(itemId), { body: { id: itemId } }));
    },

    async deleteItem(itemId: string) {
      try {
        await send("DELETE", itemPath(itemId));
      } catch (error) {
        // Já não existia: para o app, dá no mesmo.
        if (!(error instanceof ProviderError && error.kind === "nao-encontrado")) throw error;
      }
    },

    async accounts(itemId: string) {
      const parsed = AccountsPageSchema.safeParse(await send("GET", "/accounts", { query: { itemId } }));
      if (!parsed.success) throw new ProviderError("resposta-invalida");
      return parsed.data.results.map(toProviderAccount).filter((account): account is ProviderAccount => account !== null);
    },

    async transactions(accountId: string, from: ISODate, to: ISODate) {
      const result: ProviderTransaction[] = [];
      let after: string | undefined;
      for (let page = 0; page < MAX_PAGES; page++) {
        const response = await send("GET", "/v2/transactions", {
          // Um dia a mais no fim: datas com horário podem cair no dia seguinte em UTC.
          query: { accountId, dateFrom: from, dateTo: addDays(to, 1), after },
        });
        const parsed = TransactionsPageSchema.safeParse(response);
        if (!parsed.success) throw new ProviderError("resposta-invalida");
        for (const raw of parsed.data.results) {
          const tx = toProviderTransaction(raw);
          if (tx && tx.date >= from && tx.date <= to) result.push(tx);
        }
        const next = parsed.data.next;
        if (!next) break;
        after = new URL(next, options.apiUrl).searchParams.get("after") ?? undefined;
        if (!after) break;
      }
      return result;
    },
  };
}
