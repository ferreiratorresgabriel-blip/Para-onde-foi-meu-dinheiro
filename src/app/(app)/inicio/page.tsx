import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowDownLeft, ArrowUpRight, ChevronRight, FileUp, Plus, Settings, type LucideIcon } from "lucide-react";
import { requireUser } from "@/lib/auth/dal";
import { summarize } from "@/lib/calculos/resumo";
import { billsUntil, cashCoverage, hasAnyTransaction, toSummary, transactionsBetween } from "@/lib/consultas";
import { billStatus } from "@/lib/contas/status";
import { BILL_STATUS_STYLE } from "@/lib/cores";
import { firstDayOfMonth, monthKey, monthName, todayISO } from "@/lib/datas";
import { formatBRL, formatBRLWhole, formatPercent } from "@/lib/dinheiro";
import { capitalize, plural } from "@/lib/texto";
import { BILL_STATUS_ICONS } from "@/components/badges";
import { PageHeader } from "@/components/page-header";
import { Ring } from "@/components/ring";
import { ScreenSkeleton } from "@/components/skeleton";

export const metadata: Metadata = { title: "Início" };

export default function InicioPage() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <Inicio />
    </Suspense>
  );
}

async function Inicio() {
  await requireUser();
  const today = todayISO();
  const [transactions, bills, coverage, hasData] = await Promise.all([
    transactionsBetween(firstDayOfMonth(today), today),
    billsUntil(today, today),
    cashCoverage(),
    hasAnyTransaction(),
  ]);
  if (!hasData) return <FirstSteps />;

  const { incomeCents, expenseCents, balanceCents } = summarize(transactions.map((tx) => toSummary(tx, coverage)));
  const overdue = bills.filter((bill) => billStatus(bill, today) === "atrasada").length;
  const dueToday = bills.filter((bill) => billStatus(bill, today) === "vence-hoje").length;
  const spentShare = incomeCents > 0 ? expenseCents / incomeCents : expenseCents > 0 ? 1 : 0;
  const leftOver = balanceCents >= 0;

  return (
    <>
      <PageHeader
        subtitle="Seu mês de"
        title={capitalize(monthName(monthKey(today)))}
        action={
          <Link href="/configuracoes" aria-label="Configurações" className="flex size-12 items-center justify-center rounded-full bg-nevoa">
            <Settings aria-hidden size={22} />
          </Link>
        }
      />

      <BillAlert overdue={overdue} dueToday={dueToday} />

      <Ring
        value={spentShare}
        strokeClass="stroke-grafite"
        label={`${leftOver ? "Sobrou" : "Faltou"} ${formatBRL(Math.abs(balanceCents))} neste mês. Você usou ${formatPercent(spentShare)} do que entrou.`}
      >
        <span className="text-lg font-semibold text-texto-2">{leftOver ? "Sobrou" : "Faltou"}</span>
        <span className="tabular text-[2.75rem] font-extrabold leading-none tracking-tight">
          {formatBRLWhole(Math.abs(balanceCents))}
        </span>
      </Ring>
      <p className="mt-4 text-center text-base font-medium text-texto-2">
        {incomeCents > 0 ? `Você já usou ${formatPercent(spentShare)} do que entrou.` : "Ainda não entrou dinheiro neste mês."}
      </p>

      <div className="mt-8 grid grid-cols-2 gap-3">
        <StatCard label="Entrou" value={formatBRL(incomeCents)} icon={ArrowDownLeft} tone="ganho" href="/ganhos" />
        <StatCard label="Saiu" value={formatBRL(expenseCents)} icon={ArrowUpRight} tone="neutro" href="/gastos" />
      </div>
    </>
  );
}

function StatCard({ label, value, icon: Icon, tone, href }: { label: string; value: string; icon: LucideIcon; tone: "ganho" | "neutro"; href: string }) {
  const toneClass = tone === "ganho" ? "bg-ganho-fundo text-ganho-tinta" : "bg-nevoa text-grafite";
  return (
    <Link href={href} className={`rounded-3xl p-4 ${toneClass}`}>
      <span className="flex items-center gap-1.5 text-base font-semibold">
        <Icon aria-hidden size={18} strokeWidth={2.4} />
        {label}
      </span>
      <span className="tabular mt-2 block text-xl font-extrabold tracking-tight">{value}</span>
    </Link>
  );
}

/** Aviso em destaque quando há conta atrasada ou vencendo hoje. */
function BillAlert({ overdue, dueToday }: { overdue: number; dueToday: number }) {
  if (overdue === 0 && dueToday === 0) return null;
  const status = overdue > 0 ? "atrasada" : "vence-hoje";
  const style = BILL_STATUS_STYLE[status];
  const Icon = BILL_STATUS_ICONS[status];
  const parts = [
    overdue > 0 ? `${plural(overdue, "conta atrasada", "contas atrasadas")}` : null,
    dueToday > 0 ? `${plural(dueToday, "conta vence hoje", "contas vencem hoje")}` : null,
  ].filter(Boolean);

  return (
    <Link href="/contas" className={`mb-6 flex items-center gap-3 rounded-3xl p-4 ${style.soft} ${style.text}`}>
      <Icon aria-hidden size={26} strokeWidth={2.4} className="shrink-0" />
      <span className="flex-1 text-base font-bold">
        {capitalize(parts.join(" e "))}
        <span className="block text-sm font-medium">Toque para ver e marcar como paga</span>
      </span>
      <ChevronRight aria-hidden size={22} />
    </Link>
  );
}

/** Primeiro acesso: ainda não há nenhuma movimentação. */
function FirstSteps() {
  return (
    <>
      <PageHeader subtitle="Boas-vindas" title="Vamos começar" />
      <p className="text-xl leading-snug">
        Para mostrar para onde vai o seu dinheiro, o app precisa das suas movimentações.
      </p>
      <div className="mt-8 space-y-3">
        <Link href="/importar" className="flex items-center gap-4 rounded-3xl bg-grafite p-5 text-white">
          <FileUp aria-hidden size={28} className="shrink-0" />
          <span className="flex-1">
            <span className="block text-lg font-bold">Importar extrato</span>
            <span className="block text-base text-white/80">Arquivo OFX ou CSV do app do banco</span>
          </span>
          <ChevronRight aria-hidden size={22} />
        </Link>
        <Link href="/novo" className="flex items-center gap-4 rounded-3xl bg-nevoa p-5">
          <Plus aria-hidden size={28} className="shrink-0" />
          <span className="flex-1">
            <span className="block text-lg font-bold">Lançar um gasto em dinheiro</span>
            <span className="block text-base text-texto-2">Para o que você paga em espécie</span>
          </span>
          <ChevronRight aria-hidden size={22} />
        </Link>
      </div>
    </>
  );
}
