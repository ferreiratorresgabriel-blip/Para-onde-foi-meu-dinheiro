import "server-only";
// Open Finance: conecta bancos pela Pluggy e traz as movimentações sozinho, a cada poucas horas.
// A senha do banco é digitada na janela da Pluggy, nunca aqui. Nos logs vai só o tipo do erro:
// nada de nomes, valores, descrições ou identificadores.
import type { AccountType, BankConnection } from "@/generated/prisma/client";
import { findRefundOrigin } from "@/lib/categorizacao/classificar";
import { normalizeText } from "@/lib/categorizacao/normalizar";
import { deriveInitialBalance } from "@/lib/calculos/conciliacao";
import { bankSyncIntervalHours, pluggyConfig } from "@/lib/config";
import { addDays, todayISO } from "@/lib/datas";
import { db } from "@/lib/db";
import { connectionSituation, type ConnectionSituation } from "@/lib/openfinance/mapear";
import { createPluggyProvider } from "@/lib/openfinance/pluggy";
import {
  classifyProviderTransaction,
  nextSyncStep,
  planSync,
  stillUpdating,
  syncStart,
  type ClassifiedTransaction,
} from "@/lib/openfinance/sincronizar";
import {
  PROVIDER_ERROR_TEXT,
  ProviderError,
  type BankProvider,
  type ProviderAccount,
  type ProviderItem,
  type ProviderTransaction,
} from "@/lib/openfinance/tipos";
import type { WebhookAction } from "@/lib/openfinance/webhook";
import { categoryMaps, linkTransfers, loadRules, reclassify } from "./classificacao";
import { settleBillsAutomatically } from "./contas";

/** "Atualizar agora": espera o banco mandar os dados por até 25 segundos. */
const REFRESH_WAIT_MS = 25_000;
const REFRESH_POLL_MS = 2_500;
/** Avisos seguidos da Pluggy (um por conta) não disparam várias buscas no mesmo minuto. */
const WEBHOOK_THROTTLE_MS = 60_000;

let provider: BankProvider | null = null;

/** Cliente do agregador, com as chaves do .env. null = Open Finance desligado. */
export function bankProvider(): BankProvider | null {
  const config = pluggyConfig();
  if (!config) return null;
  provider ??= createPluggyProvider(config);
  return provider;
}

export function openFinanceEnabled(): boolean {
  return pluggyConfig() !== null;
}

function requireProvider(): BankProvider {
  const current = bankProvider();
  if (!current) throw new SetupError("A conexão com bancos está desligada: faltam as chaves da Pluggy no .env.");
  return current;
}

/** Erro com mensagem pronta para a tela. */
export class SetupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SetupError";
  }
}

/** Frase para a tela. Nunca mostra detalhes técnicos nem dados. */
export function problemText(error: unknown): string {
  if (error instanceof ProviderError) return PROVIDER_ERROR_TEXT[error.kind];
  if (error instanceof SetupError) return error.message;
  return "Algo deu errado ao buscar os dados do banco. O app tenta de novo sozinho mais tarde.";
}

function logFailure(what: string, error: unknown) {
  const detail =
    error instanceof ProviderError
      ? `${error.kind}${error.status ? ` (HTTP ${error.status})` : ""}`
      : error instanceof Error
        ? error.name
        : "erro";
  console.warn(`[open-finance] ${what} falhou: ${detail}`);
}

const isUpdating = (status: string) => status === "UPDATING" || status === "MERGING";

function itemFields(item: ProviderItem) {
  return {
    institution: item.institution,
    status: item.status,
    executionStatus: item.executionStatus,
    consentExpiresAt: item.consentExpiresAt,
  };
}

function situationNow(connection: Pick<BankConnection, "status" | "executionStatus" | "consentExpiresAt">, now: Date) {
  return connectionSituation({
    status: connection.status,
    executionStatus: connection.executionStatus,
    consentExpiresAt: connection.consentExpiresAt,
    now,
  });
}

function parseIgnored(json: string): string[] {
  try {
    const value: unknown = JSON.parse(json);
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

/** Conta de banco junta com conta de banco; cartão, com cartão. */
function compatible(local: AccountType, remote: ProviderAccount["type"]): boolean {
  if (remote === "CREDIT_CARD") return local === "CREDIT_CARD";
  return local === "CHECKING" || local === "SAVINGS";
}

// ---------------------------------------------------------------------------
// Conectar e escolher as contas

/** Token de curta duração para abrir a janela da Pluggy (ou reconectar uma conexão). */
export async function connectToken(connectionId: number | null): Promise<string> {
  const current = requireProvider();
  if (connectionId === null) return current.connectToken();
  const connection = await db.bankConnection.findUnique({ where: { id: connectionId } });
  if (!connection) throw new SetupError("Conexão não encontrada.");
  return current.connectToken(connection.itemId);
}

/**
 * A janela da Pluggy terminou e devolveu o identificador da conexão. O app confere com a
 * Pluggy (só aceita conexões feitas com as chaves deste app) e guarda.
 */
export async function registerConnection(itemId: string, now = new Date()): Promise<{ id: number; accountsLinked: boolean }> {
  const item = await requireProvider().item(itemId);
  const existing = await db.bankConnection.findUnique({ where: { itemId: item.id } });
  if (existing) {
    // Reconexão (senha nova, autorização renovada): busca dados novos em seguida.
    const updated = await db.bankConnection.update({
      where: { id: existing.id },
      data: { ...itemFields(item), problem: null, awaitingUpdate: existing.accountsLinked, requestedAt: now },
    });
    return { id: updated.id, accountsLinked: updated.accountsLinked };
  }
  const created = await db.bankConnection.create({ data: { itemId: item.id, ...itemFields(item), requestedAt: now } });
  return { id: created.id, accountsLinked: false };
}

/** Escolha para uma conta do banco: criar uma conta nova no app, juntar com uma que já existe ou não acompanhar. */
export type AccountChoice = "nova" | "ignorar" | number;

export type SetupAccount = {
  externalId: string;
  name: string;
  type: ProviderAccount["type"];
  balanceCents: number | null;
  choice: AccountChoice;
};

export type ConnectionSetup = {
  id: number;
  institution: string;
  accountsLinked: boolean;
  /** O banco ainda está mandando os dados (as contas podem demorar a aparecer). */
  updating: boolean;
  accounts: SetupAccount[];
  /** Contas do app que podem receber os dados do banco. */
  localAccounts: { id: number; name: string; bank: string; type: AccountType }[];
};

/** Conta do app com o mesmo tipo e o mesmo banco, quando só existe uma. */
function suggestedLocal(
  remote: ProviderAccount,
  institution: string,
  candidates: { id: number; bank: string; type: AccountType }[],
  taken: Set<number>,
): number | null {
  const bank = normalizeText(institution);
  const matches = candidates.filter((local) => {
    const localBank = normalizeText(local.bank);
    const sameType = remote.type === local.type;
    return sameType && !taken.has(local.id) && localBank.length > 1 && (bank.includes(localBank) || localBank.includes(bank));
  });
  return matches.length === 1 ? matches[0].id : null;
}

export async function connectionSetup(id: number): Promise<ConnectionSetup | null> {
  const connection = await db.bankConnection.findUnique({ where: { id } });
  if (!connection) return null;
  const current = requireProvider();
  const [item, remote] = await Promise.all([current.item(connection.itemId), current.accounts(connection.itemId)]);
  await db.bankConnection.update({ where: { id }, data: itemFields(item) });

  const remoteIds = remote.map((account) => account.id);
  const local = await db.account.findMany({
    where: { archived: false, type: { in: ["CHECKING", "SAVINGS", "CREDIT_CARD"] } },
    orderBy: [{ type: "asc" }, { id: "asc" }],
  });
  // Pode receber: conta sem conexão, ou já ligada a uma conta deste mesmo banco.
  const candidates = local.filter((account) => account.externalId === null || remoteIds.includes(account.externalId));
  const ignored = new Set(parseIgnored(connection.ignoredAccounts));
  const taken = new Set(candidates.filter((account) => account.externalId !== null).map((account) => account.id));

  const accounts: SetupAccount[] = remote.map((account) => {
    const linked = candidates.find((local) => local.externalId === account.id);
    let choice: AccountChoice = "nova";
    if (linked) choice = linked.id;
    else if (connection.accountsLinked && ignored.has(account.id)) choice = "ignorar";
    else {
      const suggestion = suggestedLocal(account, item.institution, candidates, taken);
      if (suggestion !== null) {
        choice = suggestion;
        taken.add(suggestion);
      }
    }
    return { externalId: account.id, name: account.name, type: account.type, balanceCents: account.balanceCents, choice };
  });

  return {
    id,
    institution: item.institution,
    accountsLinked: connection.accountsLinked,
    updating: isUpdating(item.status),
    accounts,
    localAccounts: candidates.map(({ id: localId, name, bank, type }) => ({ id: localId, name, bank, type })),
  };
}

export type SyncOutcome = {
  newCount: number;
  stillUpdating: boolean;
  /** As contas ficaram guardadas, mas a busca falhou (o app tenta de novo depois). */
  problem?: string;
};

/**
 * Guarda o que fazer com cada conta do banco e já traz as movimentações (até um ano).
 * Escolhas inválidas (conta de outro tipo, a mesma conta duas vezes) viram SetupError.
 */
export async function linkAccounts(id: number, choices: Map<string, AccountChoice>, now = new Date()): Promise<SyncOutcome> {
  const connection = await db.bankConnection.findUnique({ where: { id } });
  if (!connection) throw new SetupError("Conexão não encontrada.");
  const remote = await requireProvider().accounts(connection.itemId);
  if (remote.length === 0) throw new SetupError("O banco ainda não mandou as contas. Espere um pouco e tente de novo.");
  const today = todayISO(now);
  const remoteIds = remote.map((account) => account.id);

  await db.$transaction(async (tx) => {
    const before = await tx.account.findMany({ where: { externalId: { in: remoteIds } } });
    const previous = new Map(before.map((account) => [account.externalId!, account]));
    // Começa do zero: desliga tudo deste banco e liga de novo conforme as escolhas.
    await tx.account.updateMany({ where: { externalId: { in: remoteIds } }, data: { externalId: null, connectionId: null } });

    const used = new Set<number>();
    const ignored: string[] = [];
    const link = (accountId: number, externalId: string) =>
      tx.account.update({ where: { id: accountId }, data: { externalId, connectionId: id } });

    // Primeiro as que juntam com uma conta que já existe; depois as novas.
    for (const account of remote) {
      const choice = choices.get(account.id) ?? "nova";
      if (typeof choice !== "number") continue;
      const target = await tx.account.findFirst({ where: { id: choice, archived: false } });
      if (!target || target.externalId !== null) throw new SetupError("Uma das contas escolhidas não está disponível. Escolha de novo.");
      if (!compatible(target.type, account.type)) {
        throw new SetupError(`“${account.name}” só pode juntar com uma conta do mesmo tipo.`);
      }
      if (used.has(target.id)) throw new SetupError(`“${target.name}” foi escolhida para duas contas do banco.`);
      used.add(target.id);
      await link(target.id, account.id);
    }
    for (const account of remote) {
      const choice = choices.get(account.id) ?? "nova";
      if (choice === "ignorar") {
        ignored.push(account.id);
        continue;
      }
      if (choice !== "nova") continue;
      const old = previous.get(account.id);
      if (old && !old.archived && !used.has(old.id)) {
        used.add(old.id);
        await link(old.id, account.id);
        continue;
      }
      await tx.account.create({
        data: {
          name: account.name,
          bank: connection.institution,
          type: account.type,
          initialBalanceCents: account.balanceCents ?? 0,
          initialBalanceDate: today,
          externalId: account.id,
          connectionId: id,
        },
      });
    }
    await tx.bankConnection.update({
      where: { id },
      data: { accountsLinked: true, ignoredAccounts: JSON.stringify(ignored), awaitingUpdate: true, requestedAt: now, problem: null },
    });
  });

  try {
    return await syncNow(id, now);
  } catch (error) {
    logFailure("primeira busca", error);
    await recordProblem(id, error, new Date());
    return { newCount: 0, stillUpdating: false, problem: problemText(error) };
  }
}

// ---------------------------------------------------------------------------
// Trazer as movimentações

type Fetched = {
  remote: ProviderAccount;
  accountId: number;
  accountType: AccountType;
  from: string;
  transactions: ProviderTransaction[];
};

/** Busca no agregador (fora da transação do banco de dados, que precisa ser curta). */
async function fetchConnection(connection: BankConnection, now: Date): Promise<Fetched[]> {
  const current = requireProvider();
  const today = todayISO(now);
  const remote = await current.accounts(connection.itemId);
  const ignored = new Set(parseIgnored(connection.ignoredAccounts));
  const linked = await db.account.findMany({ where: { externalId: { in: remote.map((account) => account.id) } } });
  const byExternal = new Map(linked.map((account) => [account.externalId!, account]));

  const fetched: Fetched[] = [];
  for (const account of remote) {
    if (ignored.has(account.id)) continue;
    let local = byExternal.get(account.id);
    // Conta nova no banco (um cartão novo, por exemplo): entra sozinha.
    local ??= await db.account.create({
      data: {
        name: account.name,
        bank: connection.institution,
        type: account.type,
        initialBalanceCents: account.balanceCents ?? 0,
        initialBalanceDate: today,
        externalId: account.id,
        connectionId: connection.id,
      },
    });
    if (local.archived) continue;
    const alreadySynced = (await db.transaction.count({ where: { accountId: local.id, source: "OPEN_FINANCE" } })) > 0;
    const from = syncStart({ today, lastSyncDay: connection.syncedAt ? todayISO(connection.syncedAt) : null, alreadySynced });
    const transactions = await current.transactions(account.id, from, today);
    fetched.push({ remote: account, accountId: local.id, accountType: local.type, from, transactions });
  }
  return fetched;
}

async function importConnection(id: number, now: Date, keepAwaiting: boolean): Promise<number> {
  const connection = await db.bankConnection.findUnique({ where: { id } });
  if (!connection?.accountsLinked) return 0;
  const fetched = await fetchConnection(connection, now);
  const today = todayISO(now);

  const inserted = await db.$transaction(
    async (tx) => {
      const [rules, maps] = await Promise.all([loadRules(tx), categoryMaps(tx)]);
      let total = 0;
      let firstDate = today;
      for (const { remote, accountId, accountType, from, transactions } of fetched) {
        const [local, covered, count] = await Promise.all([
          tx.transaction.findMany({
            where: { accountId, date: { gte: from, lte: today } },
            select: { externalId: true, date: true, amountCents: true },
          }),
          tx.importBatch.aggregate({ where: { accountId }, _max: { lastDate: true } }),
          tx.transaction.count({ where: { accountId } }),
        ]);
        const plan = planSync({ transactions, local, coveredUntil: covered._max.lastDate ?? null });
        const rows: ClassifiedTransaction[] = plan.toInsert.map((row) => classifyProviderTransaction(row, accountType, rules));

        // Estorno sem loja conhecida: herda a categoria da compra de mesmo valor.
        if (rows.some((row) => row.needsRefundOrigin)) {
          const purchases = await tx.transaction.findMany({
            where: { accountId, amountCents: { lt: 0 }, date: { gte: addDays(from, -120) } },
            select: { date: true, amountCents: true, category: { select: { slug: true } } },
          });
          const candidates = [
            ...purchases.map((p) => ({ accountId, date: p.date, amountCents: p.amountCents, categorySlug: p.category?.slug ?? null })),
            ...rows.map((row) => ({ accountId, date: row.date, amountCents: row.amountCents, categorySlug: row.categorySlug })),
          ];
          for (const row of rows.filter((r) => r.needsRefundOrigin)) {
            row.categorySlug = findRefundOrigin({ accountId, date: row.date, amountCents: row.amountCents }, candidates) ?? row.categorySlug;
          }
        }

        if (rows.length > 0) {
          await tx.transaction.createMany({
            data: rows.map((row) => ({
              date: row.date,
              amountCents: row.amountCents,
              description: row.description,
              accountId,
              paymentMethod: row.paymentMethod,
              categoryId: row.categorySlug ? (maps.idBySlug.get(row.categorySlug) ?? null) : null,
              isTransfer: row.isTransfer,
              installmentNumber: row.installment?.number ?? null,
              installmentTotal: row.installment?.total ?? null,
              source: "OPEN_FINANCE" as const,
              externalId: row.id,
            })),
          });
          total += rows.length;
          if (rows[0].date < firstDate) firstDate = rows[0].date;
        }

        // Saldo de hoje no banco (conta e poupança). Conta que ainda não tinha nada: o saldo
        // inicial sai do saldo de hoje menos o que aconteceu no período trazido.
        if (accountType !== "CREDIT_CARD" && remote.balanceCents !== null) {
          const initial =
            count === 0
              ? (deriveInitialBalance({ cents: remote.balanceCents, date: today }, rows) ?? {
                  initialBalanceCents: remote.balanceCents,
                  initialBalanceDate: today,
                })
              : {};
          await tx.account.update({
            where: { id: accountId },
            data: { ...initial, reportedBalanceCents: remote.balanceCents, reportedBalanceDate: today },
          });
        }
      }
      if (total > 0) await linkTransfers(tx, firstDate, today);
      await tx.bankConnection.update({
        where: { id },
        data: { syncedAt: now, awaitingUpdate: keepAwaiting, lastNewCount: total, problem: null },
      });
      return total;
    },
    { maxWait: 15_000, timeout: 120_000 },
  );

  if (inserted > 0) await settleBillsAutomatically(today);
  return inserted;
}

// Uma busca por conexão de cada vez (o agendador, o webhook e o botão podem coincidir).
const shared = globalThis as { openFinanceImports?: Map<number, Promise<number>> };
const locks = (shared.openFinanceImports ??= new Map<number, Promise<number>>());

function importOnce(id: number, now: Date, keepAwaiting: boolean): Promise<number> {
  const running = locks.get(id);
  if (running) {
    // Já está trazendo: depois dela, marca para o agendador trazer o que chegou nesse meio-tempo.
    return running.then(async (count) => {
      await db.bankConnection.updateMany({ where: { id }, data: { awaitingUpdate: true } });
      return count;
    });
  }
  const job = importConnection(id, now, keepAwaiting).finally(() => locks.delete(id));
  locks.set(id, job);
  return job;
}

/** Confere a situação no agregador e traz o que já estiver lá. */
async function syncNow(id: number, now: Date): Promise<SyncOutcome> {
  const connection = await db.bankConnection.findUnique({ where: { id } });
  if (!connection) return { newCount: 0, stillUpdating: false };
  const item = await requireProvider().item(connection.itemId);
  await db.bankConnection.update({ where: { id }, data: itemFields(item) });
  const updating = isUpdating(item.status);
  return { newCount: await importOnce(id, now, updating), stillUpdating: updating };
}

async function recordProblem(id: number, error: unknown, now: Date) {
  // Tenta de novo na próxima rodada de N horas, sem insistir a cada poucos minutos.
  await db.bankConnection.updateMany({
    where: { id },
    data: { problem: problemText(error), requestedAt: now, awaitingUpdate: false },
  });
}

/** Pede dados novos. Se o agregador recusar (já está atualizando, por exemplo), segue com a situação atual. */
async function requestOrCurrent(current: BankProvider, itemId: string): Promise<ProviderItem> {
  try {
    return await current.requestUpdate(itemId);
  } catch (error) {
    if (error instanceof ProviderError && error.kind === "recusado") return current.item(itemId);
    throw error;
  }
}

export type RefreshOutcome = ({ ok: true } & SyncOutcome) | { ok: false; message: string; needsReconnect: boolean };

/** Botão "Atualizar agora": pede dados novos, espera um pouco e traz o que chegou. */
export async function refreshNow(id: number): Promise<RefreshOutcome> {
  const connection = await db.bankConnection.findUnique({ where: { id } });
  if (!connection) return { ok: false, message: "Conexão não encontrada.", needsReconnect: false };
  if (!connection.accountsLinked) {
    return { ok: false, message: "Escolha antes as contas que o app vai acompanhar.", needsReconnect: false };
  }
  const situation = situationNow(connection, new Date());
  if (situation.blocked) return { ok: false, message: situation.text, needsReconnect: true };

  try {
    const current = requireProvider();
    let item = await requestOrCurrent(current, connection.itemId);
    await db.bankConnection.update({
      where: { id },
      data: { ...itemFields(item), requestedAt: new Date(), awaitingUpdate: true, problem: null },
    });
    const deadline = Date.now() + REFRESH_WAIT_MS;
    while (isUpdating(item.status) && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, REFRESH_POLL_MS));
      item = await current.item(connection.itemId);
    }
    await db.bankConnection.update({ where: { id }, data: itemFields(item) });
    const after = connectionSituation({ ...item, now: new Date() });
    if (after.blocked) return { ok: false, message: after.text, needsReconnect: true };
    const updating = isUpdating(item.status);
    return { ok: true, newCount: await importOnce(id, new Date(), updating), stillUpdating: updating };
  } catch (error) {
    logFailure("atualização pedida na tela", error);
    await recordProblem(id, error, new Date());
    return { ok: false, message: problemText(error), needsReconnect: false };
  }
}

/** Situação da conexão direto do agregador (sem trazer movimentações). */
async function refreshStatus(id: number, itemId: string) {
  try {
    const item = await requireProvider().item(itemId);
    await db.bankConnection.update({ where: { id }, data: itemFields(item) });
  } catch (error) {
    logFailure("consulta da conexão", error);
    await recordProblem(id, error, new Date());
  }
}

/** O banco apagou movimentações (normalmente lançamentos corrigidos): tira do app também. */
async function removeDeletedTransactions(connectionId: number, externalIds: string[]): Promise<number> {
  if (externalIds.length === 0) return 0;
  return db.$transaction(async (tx) => {
    const rows = await tx.transaction.findMany({
      where: { source: "OPEN_FINANCE", externalId: { in: externalIds }, account: { connectionId } },
      select: { id: true, transferPeerId: true },
    });
    if (rows.length === 0) return 0;
    const ids = rows.map((row) => row.id);
    const peers = rows.map((row) => row.transferPeerId).filter((peer): peer is number => peer !== null && !ids.includes(peer));
    await tx.transaction.deleteMany({ where: { id: { in: ids } } });
    await reclassify(tx, peers);
    return ids.length;
  });
}

/** Aviso da Pluggy já com a assinatura conferida. Conexões desconhecidas são ignoradas. */
export async function handleWebhook(action: WebhookAction, now = new Date()): Promise<void> {
  if (!bankProvider()) return;
  const connection = await db.bankConnection.findUnique({ where: { itemId: action.itemId } });
  if (!connection) return;
  try {
    if (action.kind === "apagar") {
      await removeDeletedTransactions(connection.id, action.transactionIds);
      return;
    }
    if (action.kind === "situacao" || !connection.accountsLinked) {
      await refreshStatus(connection.id, connection.itemId);
      return;
    }
    if (connection.syncedAt && now.getTime() - connection.syncedAt.getTime() < WEBHOOK_THROTTLE_MS) {
      // Acabou de trazer: o agendador traz o resto na próxima volta.
      await db.bankConnection.update({ where: { id: connection.id }, data: { awaitingUpdate: true } });
      return;
    }
    await syncNow(connection.id, now);
  } catch (error) {
    logFailure("aviso da Pluggy", error);
    await recordProblem(connection.id, error, now);
  }
}

/**
 * Sincronização automática (chamada pelo agendador a cada poucos minutos). A cada N horas
 * (SINCRONIZAR_A_CADA_HORAS, padrão 3) pede dados novos ao banco; nas voltas seguintes, assim
 * que o banco termina, traz as movimentações.
 */
export async function runOpenFinanceSync(now: Date): Promise<{ imported: number; failures: number }> {
  const current = bankProvider();
  if (!current) return { imported: 0, failures: 0 };
  const connections = await db.bankConnection.findMany({ where: { accountsLinked: true }, orderBy: { id: "asc" } });
  const intervalHours = bankSyncIntervalHours();
  let imported = 0;
  let failures = 0;

  for (const connection of connections) {
    const step = nextSyncStep({
      now,
      intervalHours,
      requestedAt: connection.requestedAt,
      awaitingUpdate: connection.awaitingUpdate,
      blocked: situationNow(connection, now).blocked,
    });
    try {
      if (step === "pedir") {
        const item = await requestOrCurrent(current, connection.itemId);
        await db.bankConnection.update({
          where: { id: connection.id },
          data: { ...itemFields(item), requestedAt: now, awaitingUpdate: true },
        });
      } else if (step === "conferir") {
        // Precisa da pessoa: só confere se ela já resolveu (reconectou pelo app ou no banco).
        const item = await current.item(connection.itemId);
        const fixed = !connectionSituation({ ...item, now }).blocked;
        await db.bankConnection.update({
          where: { id: connection.id },
          data: { ...itemFields(item), requestedAt: now, awaitingUpdate: fixed || connection.awaitingUpdate },
        });
      } else if (step === "acompanhar") {
        const item = await current.item(connection.itemId);
        await db.bankConnection.update({ where: { id: connection.id }, data: itemFields(item) });
        if (connectionSituation({ ...item, now }).blocked) continue;
        if (stillUpdating({ status: item.status, requestedAt: connection.requestedAt, now })) continue;
        imported += await importOnce(connection.id, now, false);
      }
    } catch (error) {
      failures++;
      logFailure("sincronização automática", error);
      await recordProblem(connection.id, error, now);
    }
  }
  return { imported, failures };
}

// ---------------------------------------------------------------------------
// Desconectar e telas

/**
 * Desconecta: apaga a conexão na Pluggy (o que também cancela a autorização no banco) e
 * solta as contas do app. As movimentações que já vieram continuam no app.
 */
export async function disconnect(id: number): Promise<void> {
  const connection = await db.bankConnection.findUnique({ where: { id } });
  if (!connection) return;
  const current = bankProvider();
  if (current) await current.deleteItem(connection.itemId);
  await db.$transaction([
    db.account.updateMany({ where: { connectionId: id }, data: { externalId: null, connectionId: null } }),
    db.bankConnection.delete({ where: { id } }),
  ]);
}

export type ConnectionView = {
  id: number;
  /** Identificador na Pluggy, para a janela de reconexão. */
  itemId: string;
  institution: string;
  situation: ConnectionSituation;
  accountsLinked: boolean;
  syncedAt: Date | null;
  lastNewCount: number;
  accounts: { id: number; name: string; type: AccountType }[];
};

function connectionView(
  connection: BankConnection & { accounts: { id: number; name: string; type: AccountType }[] },
  now: Date,
): ConnectionView {
  let situation = situationNow(connection, now);
  if (!connection.accountsLinked) {
    situation = { tone: "atencao", text: "Falta escolher as contas que o app vai acompanhar.", needsReconnect: false, blocked: true };
  } else if (connection.problem && situation.tone !== "erro") {
    situation = { ...situation, tone: "atencao", text: connection.problem };
  }
  return {
    id: connection.id,
    itemId: connection.itemId,
    institution: connection.institution,
    situation,
    accountsLinked: connection.accountsLinked,
    syncedAt: connection.syncedAt,
    lastNewCount: connection.lastNewCount,
    accounts: connection.accounts,
  };
}

export async function openFinanceOverview(now = new Date()) {
  const connections = await db.bankConnection.findMany({ orderBy: { createdAt: "asc" }, include: VIEW_ACCOUNTS });
  return {
    enabled: openFinanceEnabled(),
    intervalHours: bankSyncIntervalHours(),
    connections: connections.map((connection) => connectionView(connection, now)),
  };
}

const VIEW_ACCOUNTS = {
  accounts: { where: { archived: false }, select: { id: true, name: true, type: true }, orderBy: { id: "asc" } },
} as const;

export async function connectionDetail(id: number, now = new Date()): Promise<ConnectionView | null> {
  const connection = await db.bankConnection.findUnique({ where: { id }, include: VIEW_ACCOUNTS });
  return connection ? connectionView(connection, now) : null;
}

/** Para a tela de uma conta: de qual conexão ela vem. */
export async function accountConnection(accountId: number, now = new Date()): Promise<ConnectionView | null> {
  const account = await db.account.findUnique({
    where: { id: accountId },
    select: { connection: { include: VIEW_ACCOUNTS } },
  });
  return account?.connection ? connectionView(account.connection, now) : null;
}
