import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowDownLeft, ArrowUpRight, ChevronRight, FileChartColumn, FileUp, Plus, Settings, Sparkles, type LucideIcon } from "lucide-react";
import { requireUser } from "@/lib/auth/dal";
import { pickVillain } from "@/lib/calculos/mes";
import { allCategories, billsUntil, hasAnyTransaction } from "@/lib/consultas";
import { billStatus } from "@/lib/contas/status";
import { BILL_STATUS_STYLE, TRAFFIC_LIGHT_STYLE } from "@/lib/cores";
import { monthKey, monthName, todayISO } from "@/lib/datas";
import { formatBRL, formatBRLWhole, formatPercent } from "@/lib/dinheiro";
import { LIGHT_SHORT, monthLightPhrase, paceLightPhrase, villainPhrase } from "@/lib/frases";
import { isReportFresh } from "@/lib/relatorio/aviso";
import { loadHome } from "@/lib/servicos/analise";
import { loadWeekCoverage } from "@/lib/servicos/contas";
import { capitalize, plural } from "@/lib/texto";
import { BILL_STATUS_ICONS, TrafficLightBadge } from "@/components/badges";
import { CoverageAlert } from "@/components/coverage-alert";
import { CategoryIcon, TRAFFIC_LIGHT_ICONS } from "@/components/icons";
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

// O Início mostra no máximo 5 coisas: aviso de conta, o anel do mês, entrou/saiu,
// quanto dá para gastar hoje e o maior vilão. Do dia 1º ao dia 5, o relatório do mês
// passado toma o lugar do vilão (no começo do mês ainda não há vilão para mostrar).
async function Inicio() {
  await requireUser();
  const today = todayISO();
  const [hasData, bills, home, categories, coverage] = await Promise.all([
    hasAnyTransaction(),
    billsUntil(today, today),
    loadHome(today),
    allCategories(),
    loadWeekCoverage(today),
  ]);
  if (!hasData) return <FirstSteps />;

  const { analysis, plan, pendingSalary, upcomingBillsCents, lastMonth } = home;
  const report = isReportFresh(today) ? lastMonth : null;
  const { incomeCents, expenseCents, balanceCents, light } = analysis;
  const overdue = bills.filter((bill) => billStatus(bill, today) === "atrasada").length;
  const dueToday = bills.filter((bill) => billStatus(bill, today) === "vence-hoje").length;
  const spentShare = incomeCents > 0 ? expenseCents / incomeCents : expenseCents > 0 ? 1 : 0;
  const leftOver = balanceCents >= 0;
  const style = TRAFFIC_LIGHT_STYLE[light];
  const villain = pickVillain(analysis.categories);
  const villainCategory = villain ? categories.find((category) => category.id === villain.line.categoryId) : undefined;

  return (
    <>
      <PageHeader
        subtitle="Seu mês de"
        title={capitalize(monthName(monthKey(today)))}
        action={
          <div className="flex shrink-0 gap-2">
            <Link
              href="/conselheiro"
              aria-label="Conselheiro: análise da Claude"
              className="flex size-12 items-center justify-center rounded-full bg-grafite text-white"
            >
              <Sparkles aria-hidden size={22} />
            </Link>
            <Link href="/configuracoes" aria-label="Configurações" className="flex size-12 items-center justify-center rounded-full bg-nevoa">
              <Settings aria-hidden size={22} />
            </Link>
          </div>
        }
      />

      {overdue > 0 || dueToday > 0 ? (
        <BillAlert overdue={overdue} dueToday={dueToday} />
      ) : (
        coverage &&
        coverage.shortfallCents > 0 && (
          <div className="mb-6">
            <CoverageAlert coverage={coverage} href="/contas" />
          </div>
        )
      )}

      <Ring
        value={spentShare}
        strokeClass={style.stroke}
        label={`${leftOver ? "Sobrou" : "Faltou"} ${formatBRL(Math.abs(balanceCents))} neste mês. Você usou ${formatPercent(spentShare)} do que entrou.`}
      >
        <span className="text-lg font-semibold text-texto-2">{leftOver ? "Sobrou" : "Faltou"}</span>
        <span className="tabular text-[2.75rem] font-extrabold leading-none tracking-tight">{formatBRLWhole(Math.abs(balanceCents))}</span>
        <span className="mt-2 text-sm font-medium leading-snug text-texto-2">
          {incomeCents > 0 ? (
            <>
              Você usou {formatPercent(spentShare)}
              <br />
              do que entrou
            </>
          ) : (
            "Ainda não entrou dinheiro"
          )}
        </span>
      </Ring>
      <div className="mt-4 flex justify-center">
        <TrafficLightBadge light={light} text={monthLightPhrase(light, expenseCents, analysis.expectedExpenseCents)} />
      </div>

      <div className="mt-8 grid grid-cols-2 gap-3">
        <StatCard
          label="Entrou"
          value={formatBRL(incomeCents)}
          icon={ArrowDownLeft}
          toneClass="bg-ganho-fundo text-ganho-tinta"
          href="/ganhos"
          note="Ver de onde veio"
        />
        <StatCard
          label="Saiu"
          value={formatBRL(expenseCents)}
          icon={ArrowUpRight}
          toneClass={`${style.soft} ${style.text}`}
          href="/gastos"
          note={LIGHT_SHORT[light]}
          noteIcon={TRAFFIC_LIGHT_ICONS[light]}
        />
      </div>

      <section aria-labelledby="hoje" className="mt-3 rounded-3xl bg-nevoa p-5">
        <h2 id="hoje" className="text-base font-semibold text-texto-2">Hoje você pode gastar</h2>
        <p className="tabular mt-1 text-4xl font-extrabold tracking-tight">{formatBRL(plan.limitCents)}</p>
        <div className="mt-3">
          <TrafficLightBadge light={plan.light} text={paceLightPhrase(plan.light, plan.paceCents, plan.freeCents)} />
        </div>
        <p className="mt-4 text-lg leading-snug">
          {plan.projectionCents >= 0 ? (
            <>
              No ritmo atual, você fecha o mês com <strong className="tabular">{formatBRL(plan.projectionCents)}</strong>.
            </>
          ) : (
            <>
              No ritmo atual, vão faltar <strong className="tabular">{formatBRL(-plan.projectionCents)}</strong> no fim do mês.
            </>
          )}
        </p>
        {(pendingSalary || upcomingBillsCents > 0) && (
          <ul className="mt-3 space-y-1 text-sm text-texto-2">
            {pendingSalary && (
              <li>
                Contei com {formatBRL(pendingSalary.cents)} de salário, que costuma cair até o dia {pendingSalary.usualLastDay}.
              </li>
            )}
            {upcomingBillsCents > 0 && <li>Já separei {formatBRL(upcomingBillsCents)} para as contas que ainda faltam pagar neste mês.</li>}
          </ul>
        )}
      </section>

      {report ? (
        <Link href={`/relatorio?mes=${report.month}`} className="mt-3 flex items-center gap-4 rounded-3xl bg-nevoa p-5">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-grafite text-white">
            <FileChartColumn aria-hidden size={24} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-base font-semibold text-texto-2">Relatório de {monthName(report.month)}</span>
            <span className="block text-xl font-extrabold">
              {report.balanceCents >= 0 ? "Sobrou" : "Faltou"} {formatBRL(Math.abs(report.balanceCents))}
            </span>
            <span className="mt-0.5 block text-sm">Veja para onde foi e onde dá para cortar</span>
          </span>
          <ChevronRight aria-hidden size={22} className="shrink-0" />
        </Link>
      ) : (
        villain && (
          <Link
            href={villainCategory ? `/categoria/${villainCategory.slug}` : "/gastos"}
            className="mt-3 flex items-center gap-4 rounded-3xl bg-nevoa p-5"
          >
            <span
              className={`flex size-12 shrink-0 items-center justify-center rounded-full ${TRAFFIC_LIGHT_STYLE[villain.line.light].soft} ${TRAFFIC_LIGHT_STYLE[villain.line.light].text}`}
            >
              <CategoryIcon name={villainCategory?.icon} size={24} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-base font-semibold text-texto-2">Maior vilão do mês</span>
              <span className="block text-xl font-extrabold">{villainCategory?.name ?? "Sem categoria"}</span>
              <span className="mt-0.5 block text-sm">{villainPhrase(villain)}</span>
            </span>
            <ChevronRight aria-hidden size={22} className="shrink-0" />
          </Link>
        )
      )}
    </>
  );
}

function StatCard({
  label,
  value,
  icon: Icon,
  toneClass,
  href,
  note,
  noteIcon: NoteIcon,
}: {
  label: string;
  value: string;
  icon: LucideIcon;
  toneClass: string;
  href: string;
  note: string;
  noteIcon?: LucideIcon;
}) {
  return (
    <Link href={href} className={`flex flex-col rounded-3xl p-4 ${toneClass}`}>
      <span className="flex items-center gap-1.5 text-base font-semibold">
        <Icon aria-hidden size={18} strokeWidth={2.4} />
        {label}
      </span>
      <span className="tabular mt-2 block text-xl font-extrabold tracking-tight">{value}</span>
      <span className="mt-1 flex items-center gap-1 text-sm font-semibold">
        {NoteIcon && <NoteIcon aria-hidden size={15} strokeWidth={2.5} className="shrink-0" />}
        {note}
      </span>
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
