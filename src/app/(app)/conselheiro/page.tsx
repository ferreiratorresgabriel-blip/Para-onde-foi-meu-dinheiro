import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, Lightbulb, Sparkles, Target, ThumbsUp, Trash2, TriangleAlert, type LucideIcon } from "lucide-react";
import { requireUser } from "@/lib/auth/dal";
import { hasAnyTransaction } from "@/lib/consultas";
import { formatTime, monthKey, monthName, todayISO } from "@/lib/datas";
import { answerBlocks, type Advice } from "@/lib/ia/conselheiro";
import { loadAdvisor, loadAdvisorSnapshot, MAX_QUESTIONS_PER_DAY, type AdviceView } from "@/lib/servicos/conselheiro";
import { BackButton } from "@/components/back-button";
import { ConfirmSubmit } from "@/components/confirm-submit";
import { PageHeader } from "@/components/page-header";
import { ScreenSkeleton } from "@/components/skeleton";
import { apagarConversa } from "./actions";
import { AskForm } from "./ask-form";
import { RefreshButton } from "./refresh-button";

export const metadata: Metadata = { title: "Conselheiro" };

export default function ConselheiroPage() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <Conselheiro />
    </Suspense>
  );
}

async function Conselheiro() {
  await requireUser();
  return (
    <>
      <BackButton fallback="/inicio" />
      <PageHeader subtitle="Análise da Claude" title="Conselheiro" />
      <Suspense fallback={<AdvisorSkeleton />}>
        <AdvisorContent />
      </Suspense>
    </>
  );
}

/** Enquanto a Claude lê os números (a primeira análise do dia leva de alguns segundos a dois minutos). */
function AdvisorSkeleton() {
  return (
    <div aria-busy="true" className="space-y-3">
      <div className="rounded-3xl bg-nevoa p-5">
        <p className="flex items-center gap-2 text-lg font-bold">
          <Sparkles aria-hidden size={22} className="shrink-0" />
          Lendo seus números…
        </p>
        <p className="mt-1 text-base text-texto-2">A primeira análise do dia pode levar até dois minutos.</p>
        <div className="mt-5 h-7 w-11/12 rounded-xl bg-white motion-safe:animate-pulse" />
        <div className="mt-2 h-7 w-3/5 rounded-xl bg-white motion-safe:animate-pulse" />
      </div>
      <div className="h-28 rounded-3xl bg-nevoa motion-safe:animate-pulse" />
      <div className="h-28 rounded-3xl bg-nevoa motion-safe:animate-pulse" />
    </div>
  );
}

async function AdvisorContent() {
  const today = todayISO();
  const state = await loadAdvisor(today);
  switch (state.status) {
    case "desligado":
      return <TurnOn today={today} />;
    case "sem-dados":
      return <NoData />;
    case "falhou":
      return (
        <section className="rounded-3xl bg-nevoa p-5">
          <h2 className="text-2xl font-extrabold leading-tight">A análise não saiu</h2>
          <p className="mt-2 text-lg leading-snug">{state.message}</p>
          {state.canRetry && <RefreshButton label="Tentar de novo" />}
        </section>
      );
    case "pronto":
      return <Ready view={state.view} notice={state.notice} canRefresh={state.canRefresh} />;
  }
}

const OBSERVATION_STYLE: Record<Advice["observations"][number]["kind"], { icon: LucideIcon; label: string }> = {
  bom: { icon: ThumbsUp, label: "Indo bem" },
  atencao: { icon: TriangleAlert, label: "Atenção" },
  dica: { icon: Lightbulb, label: "Dica" },
};

function Ready({ view, notice, canRefresh }: { view: AdviceView; notice: string | null; canRefresh: boolean }) {
  const { advice } = view;
  const asked = new Set(view.messages.filter((message) => message.role === "user").map((message) => message.content));
  const suggestions = advice.questions.filter((question) => !asked.has(question));
  return (
    <>
      <section aria-labelledby="manchete" className="rounded-3xl bg-nevoa p-5">
        <p className="flex items-center gap-2 text-base font-semibold text-texto-2">
          <Sparkles aria-hidden size={18} className="shrink-0" />
          Análise de hoje, às {formatTime(view.createdAt)}
        </p>
        <h2 id="manchete" className="mt-2 text-2xl font-extrabold leading-snug tracking-tight">
          {advice.headline}
        </h2>
        {view.outdated && (
          <p className="mt-4 text-base leading-snug">
            Seus números mudaram depois desta análise.
            {!canRefresh && " Amanhã sai uma análise nova."}
          </p>
        )}
        {notice && <p className="mt-3 text-base font-semibold leading-snug">{notice}</p>}
        {canRefresh && <RefreshButton label="Analisar de novo" />}
      </section>

      {advice.observations.length > 0 && (
        <section aria-labelledby="o-que-vi" className="mt-8">
          <h2 id="o-que-vi" className="text-xl font-bold">
            O que eu vi
          </h2>
          <ul className="mt-3 space-y-3">
            {advice.observations.map((item, index) => {
              const style = OBSERVATION_STYLE[item.kind];
              return (
                <li key={index} className="flex gap-4 rounded-3xl bg-nevoa p-5">
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-white">
                    <style.icon aria-hidden size={22} />
                  </span>
                  <div className="min-w-0">
                    <p className="text-lg font-bold leading-snug">
                      <span className="sr-only">{style.label}: </span>
                      {item.title}
                    </p>
                    <p className="mt-1 text-base leading-relaxed">{item.text}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {advice.actions.length > 0 && (
        <section aria-labelledby="proximos-dias" className="mt-8">
          <h2 id="proximos-dias" className="text-xl font-bold">
            Para os próximos 7 dias
          </h2>
          <ul className="mt-3 space-y-3">
            {advice.actions.map((item, index) => (
              <li key={index} className="flex gap-4 rounded-3xl bg-nevoa p-5">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-grafite text-white">
                  <Target aria-hidden size={22} />
                </span>
                <div className="min-w-0">
                  <p className="text-lg font-bold leading-snug">{item.title}</p>
                  <p className="mt-1 text-base leading-relaxed">{item.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="perguntas" className="mt-8">
        <h2 id="perguntas" className="text-xl font-bold">
          Pergunte sobre o seu dinheiro
        </h2>
        <p className="mt-1 text-base leading-snug text-texto-2">
          A Claude responde com os números desta análise. Até {MAX_QUESTIONS_PER_DAY} perguntas por dia.
        </p>
        {view.messages.length > 0 && (
          <ol aria-label="Conversa" className="mt-4 space-y-3">
            {view.messages.map((message) =>
              message.role === "user" ? (
                <li key={message.id} className="ml-auto w-fit max-w-[85%] rounded-3xl rounded-br-lg bg-grafite px-4 py-3 text-base leading-snug text-white">
                  <span className="sr-only">Você: </span>
                  {message.content}
                </li>
              ) : (
                <li key={message.id} className="w-fit max-w-[92%] space-y-2 rounded-3xl rounded-bl-lg bg-nevoa px-4 py-3 text-base leading-relaxed">
                  <span className="sr-only">Claude: </span>
                  <Answer text={message.content} />
                </li>
              ),
            )}
          </ol>
        )}
        <AskForm adviceId={view.id} suggestions={suggestions} />
        {view.messages.length > 0 && (
          <form action={apagarConversa} className="mt-4">
            <input type="hidden" name="adviceId" value={view.id} />
            <ConfirmSubmit
              label="Apagar a conversa"
              question="Apagar as perguntas e respostas desta análise?"
              confirmLabel="Apagar"
              icon={<Trash2 aria-hidden size={20} />}
            />
          </form>
        )}
      </section>

      <WhatIsSent summary={view.summary} />
    </>
  );
}

/** Resposta em parágrafos e listas curtas, sempre como texto (nada de HTML vindo da IA). */
function Answer({ text }: { text: string }) {
  return answerBlocks(text).map((block, index) =>
    block.type === "paragraph" ? (
      <p key={index}>{block.text}</p>
    ) : (
      <ul key={index} className="list-disc space-y-1 pl-5">
        {block.items.map((item, itemIndex) => (
          <li key={itemIndex}>{item}</li>
        ))}
      </ul>
    ),
  );
}

/** O que vai para a Claude, com o resumo exato para conferir. */
function WhatIsSent({ summary }: { summary: string | null }) {
  return (
    <details className="mt-8 rounded-3xl bg-nevoa p-5">
      <summary className="cursor-pointer text-lg font-bold">O que a Claude recebe</summary>
      <p className="mt-3 text-base leading-relaxed">
        Só um resumo dos totais: quanto entrou e saiu, os gastos por categoria comparados com a sua média, as
        formas de pagamento, os últimos meses, as assinaturas e os gastinhos que se repetem (só o nome curto do
        lugar, como “Padaria”) e as contas a pagar (nome, valor e vencimento).
      </p>
      <p className="mt-2 text-base leading-relaxed">
        Nunca vão as descrições das movimentações, nomes de quem recebeu ou mandou Pix, bancos, números de conta,
        saldos ou a sua senha.
      </p>
      {summary && (
        <pre className="mt-4 max-h-96 overflow-auto whitespace-pre-wrap rounded-2xl bg-white p-4 font-sans text-sm leading-relaxed">
          {summary}
        </pre>
      )}
    </details>
  );
}

async function TurnOn({ today }: { today: string }) {
  const summary = (await hasAnyTransaction()) ? (await loadAdvisorSnapshot(today)).text : null;
  return (
    <>
      <section className="rounded-3xl bg-nevoa p-5">
        <h2 className="text-2xl font-extrabold leading-tight">Ligue o conselheiro</h2>
        <p className="mt-2 text-lg leading-snug">
          Com a Claude ligada, o app analisa o seu mês todo dia e responde perguntas como “Dá para pagar as contas e
          ainda sair no sábado?”.
        </p>
        <ol className="mt-5 space-y-4 text-base leading-snug">
          <Step number={1}>No computador onde o app roda, abra o terminal na pasta do projeto.</Step>
          <Step number={2}>
            Entre na sua conta do Console da Claude com <code className="rounded bg-white px-1.5 py-0.5 font-semibold">ant auth login</code>.
            Ou crie uma chave da API e coloque em <code className="rounded bg-white px-1.5 py-0.5 font-semibold">ANTHROPIC_API_KEY</code>, no arquivo .env.
          </Step>
          <Step number={3}>Reinicie o app e abra esta tela de novo.</Step>
        </ol>
        <p className="mt-5 text-sm leading-snug text-texto-2">
          O uso da API é cobrado pela conta do Console da Claude. O README explica cada passo.
        </p>
      </section>
      <WhatIsSent summary={summary} />
    </>
  );
}

function Step({ number, children }: { number: number; children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-full bg-grafite text-sm font-bold text-white">
        {number}
      </span>
      <span className="pt-1">{children}</span>
    </li>
  );
}

function NoData() {
  const month = monthName(monthKey(todayISO()));
  return (
    <section className="rounded-3xl bg-nevoa p-5">
      <h2 className="text-2xl font-extrabold leading-tight">Primeiro, os seus números</h2>
      <p className="mt-2 text-lg leading-snug">
        Para a Claude analisar {month}, o app precisa das suas movimentações. Importe o extrato do banco ou a fatura do
        cartão.
      </p>
      <Link href="/importar" className="mt-5 flex items-center gap-3 rounded-2xl bg-grafite p-4 text-white">
        <span className="flex-1 text-lg font-bold">Importar extrato</span>
        <ChevronRight aria-hidden size={22} />
      </Link>
    </section>
  );
}
