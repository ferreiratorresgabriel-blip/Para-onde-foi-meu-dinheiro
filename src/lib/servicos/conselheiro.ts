import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { loadConfig } from "@anthropic-ai/sdk/lib/credentials";
import { previousMonth } from "@/lib/calculos/semaforo";
import { allCategories, hasAnyTransaction } from "@/lib/consultas";
import { addDays, monthKey, type ISODate } from "@/lib/datas";
import { db } from "@/lib/db";
import {
  AdviceSchema,
  FAILURE_TEXT,
  requestAdvice,
  requestAnswer,
  type Advice,
  type AdvisorFailure,
  type AdvisorResult,
} from "@/lib/ia/conselheiro";
import { BILLS_AHEAD_DAYS, buildAdvisorSnapshot, HISTORY_MONTHS, type AdvisorSnapshot } from "@/lib/ia/contexto";
import { lastClosedMonth } from "@/lib/relatorio/aviso";
import { loadAnalysisTransactions, loadDataStart, loadHome } from "@/lib/servicos/analise";
import { loadWeekCoverage } from "@/lib/servicos/contas";
import { loadMonthlyReport } from "@/lib/servicos/relatorio";

/** Análises por dia: cada uma é uma chamada paga à API. */
export const MAX_ADVICE_PER_DAY = 6;
/** Perguntas por dia. */
export const MAX_QUESTIONS_PER_DAY = 30;
/** Depois de uma falha, a tela espera este tempo antes de tentar sozinha de novo. */
const RETRY_AFTER_FAILURE_MS = 2 * 60_000;
/** Análises (e conversas) mais antigas que isso são apagadas. */
const KEEP_ADVICE_DAYS = 60;

let client: Anthropic | null = null;

/** Cliente da Claude: lê a chave do .env ou o login feito com `ant auth login`. */
function advisorClient(): Anthropic {
  client ??= new Anthropic({ maxRetries: 1, timeout: 180_000 });
  return client;
}

/** A Claude está ligada? (ANTHROPIC_API_KEY no .env ou login com `ant auth login`). */
export async function advisorEnabled(): Promise<boolean> {
  if (process.env.ANTHROPIC_API_KEY?.trim() || process.env.ANTHROPIC_AUTH_TOKEN?.trim()) return true;
  try {
    return (await loadConfig()) !== null;
  } catch {
    return false;
  }
}

/** Registro de falhas sem nenhum dado financeiro: só o motivo e o código HTTP. */
function logFailure(what: string, result: { reason: AdvisorFailure; status?: number }) {
  console.error(`[conselheiro] ${what} falhou: ${result.reason}${result.status ? ` (HTTP ${result.status})` : ""}`);
}

/** O resumo dos números de hoje, do jeito que vai para a Claude. */
export async function loadAdvisorSnapshot(today: ISODate): Promise<AdvisorSnapshot> {
  const month = monthKey(today);
  const [home, history, dataStart, categories, bills, coverage, lastReport] = await Promise.all([
    loadHome(today),
    loadAnalysisTransactions(previousMonth(month, HISTORY_MONTHS), today),
    loadDataStart(),
    allCategories(),
    db.bill.findMany({
      where: { paidDate: null, dueDate: { lte: addDays(today, BILLS_AHEAD_DAYS - 1) } },
      orderBy: [{ dueDate: "asc" }, { id: "asc" }],
    }),
    loadWeekCoverage(today),
    loadMonthlyReport(lastClosedMonth(today), today),
  ]);
  return buildAdvisorSnapshot({
    today,
    analysis: home.analysis,
    plan: home.plan,
    pendingSalaryCents: home.pendingSalary?.cents ?? null,
    upcomingBillsCents: home.upcomingBillsCents,
    history,
    dataStart,
    categories,
    bills,
    coverage,
    lastReport,
  });
}

export type AdviceMessageView = { id: number; role: "user" | "assistant"; content: string };

export type AdviceView = {
  id: number;
  day: ISODate;
  createdAt: Date;
  advice: Advice;
  /** O resumo dos números que a Claude recebeu (a tela mostra, para conferir). */
  summary: string;
  messages: AdviceMessageView[];
  /** Algum número mudou desde a análise (lançamento, importação, conta paga). */
  outdated: boolean;
};

export type AdvisorState =
  | { status: "desligado" }
  | { status: "sem-dados" }
  | { status: "pronto"; view: AdviceView; notice: string | null; canRefresh: boolean }
  | { status: "falhou"; message: string; canRetry: boolean };

type StoredAdvice = NonNullable<Awaited<ReturnType<typeof latestAdvice>>>;

function latestAdvice(month: string) {
  return db.advice.findFirst({
    where: { month },
    orderBy: { id: "desc" },
    include: { messages: { orderBy: { id: "asc" } } },
  });
}

function parseStoredAdvice(content: string): Advice | null {
  try {
    const parsed = AdviceSchema.safeParse(JSON.parse(content));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function toView(stored: StoredAdvice, fingerprint: string): AdviceView | null {
  const advice = parseStoredAdvice(stored.content);
  if (!advice) return null;
  return {
    id: stored.id,
    day: stored.day,
    createdAt: stored.createdAt,
    advice,
    summary: stored.summary,
    messages: stored.messages.map((message) => ({
      id: message.id,
      role: message.role === "assistant" ? "assistant" : "user",
      content: message.content,
    })),
    outdated: stored.fingerprint !== fingerprint,
  };
}

/** Última falha ao pedir uma análise (para não tentar de novo a cada vez que a tela abre). */
let lastFailure: { at: number; reason: AdvisorFailure } | null = null;
/** Pedidos em andamento: duas telas abertas ao mesmo tempo esperam a mesma chamada. */
const pending = new Map<string, Promise<AdvisorResult<Advice>>>();

async function createAdvice(snapshot: AdvisorSnapshot, today: ISODate): Promise<AdvisorResult<Advice>> {
  const key = `${today}:${snapshot.fingerprint}`;
  const running = pending.get(key);
  if (running) return running;
  const work = (async () => {
    const result = await requestAdvice(advisorClient(), snapshot.text);
    if (!result.ok) {
      logFailure("análise", result);
      lastFailure = { at: Date.now(), reason: result.reason };
      return result;
    }
    lastFailure = null;
    await db.advice.create({
      data: {
        month: snapshot.month,
        day: today,
        fingerprint: snapshot.fingerprint,
        summary: snapshot.text,
        content: JSON.stringify(result.value),
        model: result.model,
        inputTokens: result.usage.inputTokens,
        outputTokens: result.usage.outputTokens,
      },
    });
    await db.advice.deleteMany({ where: { day: { lt: addDays(today, -KEEP_ADVICE_DAYS) } } });
    return result;
  })();
  pending.set(key, work);
  try {
    return await work;
  } finally {
    pending.delete(key);
  }
}

/**
 * O que a tela do conselheiro mostra. Faz uma análise nova (uma chamada à Claude) quando
 * ainda não há análise de hoje, ou quando `refresh` pede e os números mudaram.
 */
export async function loadAdvisor(today: ISODate, options: { refresh?: boolean } = {}): Promise<AdvisorState> {
  if (!(await advisorEnabled())) return { status: "desligado" };
  if (!(await hasAnyTransaction())) return { status: "sem-dados" };

  const snapshot = await loadAdvisorSnapshot(today);
  const [latest, usedToday] = await Promise.all([
    latestAdvice(snapshot.month),
    db.advice.count({ where: { day: today } }),
  ]);
  const current = latest ? toView(latest, snapshot.fingerprint) : null;
  const fromToday = current !== null && current.day === today;
  const ready = (view: AdviceView, notice: string | null = null, used = usedToday): AdvisorState => ({
    status: "pronto",
    view,
    notice,
    canRefresh: view.outdated && used < MAX_ADVICE_PER_DAY,
  });

  // A análise de hoje já existe: só refaz se pedirem e os números tiverem mudado.
  if (fromToday && (!options.refresh || !current.outdated)) return ready(current);

  if (usedToday >= MAX_ADVICE_PER_DAY) {
    const message = `Você já pediu ${MAX_ADVICE_PER_DAY} análises hoje. Amanhã sai uma nova.`;
    return current ? ready(current, message) : { status: "falhou", message, canRetry: false };
  }
  if (!options.refresh && lastFailure && Date.now() - lastFailure.at < RETRY_AFTER_FAILURE_MS) {
    const message = FAILURE_TEXT[lastFailure.reason];
    return current ? ready(current, message) : { status: "falhou", message, canRetry: true };
  }

  const result = await createAdvice(snapshot, today);
  if (!result.ok) {
    if (result.reason === "desligado") return { status: "desligado" };
    const message = FAILURE_TEXT[result.reason];
    return current ? ready(current, `Não consegui fazer uma análise nova. ${message}`) : { status: "falhou", message, canRetry: true };
  }
  const created = await latestAdvice(snapshot.month);
  const view = created ? toView(created, snapshot.fingerprint) : null;
  if (!view) return { status: "falhou", message: FAILURE_TEXT.erro, canRetry: true };
  return ready(view, null, usedToday + 1);
}

export type AskResult = { ok: true } | { ok: false; message: string };

/** Faz uma pergunta sobre uma análise e guarda a pergunta e a resposta. */
export async function askAdvisor(today: ISODate, adviceId: number, question: string): Promise<AskResult> {
  if (!(await advisorEnabled())) return { ok: false, message: FAILURE_TEXT.desligado };
  const [stored, asked] = await Promise.all([
    db.advice.findUnique({ where: { id: adviceId }, include: { messages: { orderBy: { id: "asc" } } } }),
    db.adviceMessage.count({ where: { day: today, role: "user" } }),
  ]);
  const advice = stored ? parseStoredAdvice(stored.content) : null;
  if (!stored || !advice) return { ok: false, message: "Essa análise não existe mais. Abra o conselheiro de novo." };
  if (asked >= MAX_QUESTIONS_PER_DAY) {
    return { ok: false, message: `Você já fez ${MAX_QUESTIONS_PER_DAY} perguntas hoje. Amanhã dá para perguntar de novo.` };
  }

  const result = await requestAnswer(advisorClient(), {
    snapshotText: stored.summary,
    advice,
    history: stored.messages.map((message) => ({
      role: message.role === "assistant" ? "assistant" : "user",
      content: message.content,
    })),
    question,
  });
  if (!result.ok) {
    logFailure("pergunta", result);
    return { ok: false, message: FAILURE_TEXT[result.reason] };
  }
  await db.$transaction([
    db.adviceMessage.create({ data: { adviceId, role: "user", content: question, day: today } }),
    db.adviceMessage.create({ data: { adviceId, role: "assistant", content: result.value, day: today } }),
  ]);
  return { ok: true };
}

/** Apaga a conversa de uma análise (as perguntas e respostas). */
export async function clearConversation(adviceId: number): Promise<void> {
  await db.adviceMessage.deleteMany({ where: { adviceId } });
}
