import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowDownLeft, ArrowUpRight, Check, ChevronRight, FileDown, TrendingDown, TrendingUp, type LucideIcon } from "lucide-react";
import { requireUser } from "@/lib/auth/dal";
import { TRAFFIC_LIGHT_STYLE } from "@/lib/cores";
import { addMonths, formatShortDate, monthKey, monthName, todayISO } from "@/lib/datas";
import { formatBRL, formatShare } from "@/lib/dinheiro";
import { categoryLightPhrase, comparisonPhrase, LIGHT_SHORT, monthLightPhrase } from "@/lib/frases";
import { lastClosedMonth } from "@/lib/relatorio/aviso";
import {
  balanceHeadline,
  billPhrase,
  billsSentence,
  comparisonSentence,
  lightGroups,
  lightsSentence,
  perHundredPhrase,
  previousBalancePhrase,
  savingsLabel,
  topPhrase,
  type MonthlyReport,
} from "@/lib/relatorio/relatorio";
import { loadDataStart } from "@/lib/servicos/analise";
import { loadMonthlyReport } from "@/lib/servicos/relatorio";
import { capitalize, plural } from "@/lib/texto";
import { monthFromQuery } from "@/lib/validacao";
import { BackButton } from "@/components/back-button";
import { BILL_STATUS_ICONS, TrafficLightBadge } from "@/components/badges";
import { CategoryIcon, TRAFFIC_LIGHT_ICONS } from "@/components/icons";
import { MonthNav } from "@/components/month-nav";
import { PageHeader } from "@/components/page-header";
import { ScreenSkeleton } from "@/components/skeleton";
import { ReportCards, type ReportSlide } from "./report-cards";

export const metadata: Metadata = { title: "Relatório do mês" };

export default function RelatorioPage({ searchParams }: PageProps<"/relatorio">) {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <Relatorio searchParams={searchParams} />
    </Suspense>
  );
}

async function Relatorio({ searchParams }: { searchParams: PageProps<"/relatorio">["searchParams"] }) {
  await requireUser();
  const query = await searchParams;
  const today = todayISO();
  const lastClosed = lastClosedMonth(today);
  const month = monthFromQuery(query.mes, lastClosed);
  const [report, dataStart] = await Promise.all([loadMonthlyReport(month, today), loadDataStart()]);
  const firstMonth = dataStart ? monthKey(dataStart) : null;
  const showYear = month.slice(0, 4) !== today.slice(0, 4);

  // Sem nenhum mês fechado com dados: o primeiro relatório ainda vai sair.
  if (!firstMonth || firstMonth > lastClosed) {
    return (
      <>
        <BackButton fallback="/inicio" />
        <PageHeader subtitle="Relatório do mês" title="Em breve" />
        <p className="text-xl leading-snug">
          {firstMonth
            ? `Seu primeiro relatório sai em 1º de ${monthName(monthKey(addMonths(`${firstMonth}-01`, 1)))}, com tudo o que aconteceu em ${monthName(firstMonth)}.`
            : "O relatório sai todo dia 1º, com o mês que passou. Para isso, o app precisa das suas movimentações."}
        </p>
        {!firstMonth && (
          <Link href="/importar" className="mt-6 flex items-center gap-3 rounded-3xl bg-grafite p-5 text-white">
            <span className="flex-1 text-lg font-bold">Importar extrato</span>
            <ChevronRight aria-hidden size={22} />
          </Link>
        )}
      </>
    );
  }

  return (
    <>
      <BackButton fallback="/inicio" />
      <PageHeader
        subtitle="Relatório de"
        title={capitalize(monthName(month, showYear))}
        action={
          report && (
            <a
              href={`/relatorio/pdf?mes=${month}`}
              target="_blank"
              rel="noopener"
              aria-label={`Baixar o relatório de ${monthName(month)} em PDF`}
              className="flex h-12 shrink-0 items-center gap-2 rounded-full bg-nevoa px-4 text-base font-bold"
            >
              <FileDown aria-hidden size={20} />
              PDF
            </a>
          )
        }
      />
      <MonthNav basePath="/relatorio" month={month} current={lastClosed} min={firstMonth} />

      {!report ? (
        <p className="rounded-3xl bg-nevoa p-5 text-lg">Nenhuma movimentação em {monthName(month)}.</p>
      ) : (
        <>
          {report.partialSince && (
            <p className="mb-4 rounded-3xl bg-nevoa p-4 text-base text-texto-2">
              Seus dados começam em {formatShortDate(report.partialSince)} Este relatório não tem o mês inteiro.
            </p>
          )}
          <ReportCards label={`Relatório de ${monthName(month)}`} slides={slides(report)} />
          <Advice report={report} />
        </>
      )}
    </>
  );
}

function slides(report: MonthlyReport): ReportSlide[] {
  const previousName = monthName(report.previousMonth);
  return [
    { id: "resumo", title: "Em resumo", content: <SummaryCard report={report} /> },
    { id: "para-onde", title: "Para onde mais foi", content: <TopCard report={report} /> },
    { id: "comparacao", title: `Comparado com ${previousName}`, content: <ComparisonCard report={report} /> },
    { id: "semaforo", title: "Semáforo do mês", content: <LightsCard report={report} /> },
    { id: "contas", title: "Contas do mês", content: <BillsCard report={report} /> },
  ];
}

function CardTitle({ children }: { children: React.ReactNode }) {
  return <h2 className="text-base font-semibold text-texto-2">{children}</h2>;
}

function SummaryCard({ report }: { report: MonthlyReport }) {
  const style = TRAFFIC_LIGHT_STYLE[report.light];
  const largest = Math.max(report.incomeCents, report.expenseCents, 1);
  const perHundred = perHundredPhrase(report.incomeCents, report.expenseCents);
  return (
    <>
      <CardTitle>Em resumo</CardTitle>
      <p className="tabular mt-1 text-[2.5rem] font-extrabold leading-tight tracking-tight">{balanceHeadline(report.balanceCents)}</p>
      <div className="mt-2">
        <TrafficLightBadge light={report.light} text={monthLightPhrase(report.light, report.expenseCents, report.expectedExpenseCents, true)} />
      </div>
      <ul className="mt-6 space-y-4">
        <AmountBar label="Entrou" icon={ArrowDownLeft} cents={report.incomeCents} largest={largest} toneClass="text-ganho-tinta" barClass="bg-ganho" />
        <AmountBar label="Saiu" icon={ArrowUpRight} cents={report.expenseCents} largest={largest} toneClass={style.text} barClass={style.fill} />
      </ul>
      {perHundred && <p className="mt-5 text-lg leading-snug">{perHundred}</p>}
    </>
  );
}

/** Valor com uma barra do tamanho dele: entrou (azul) e saiu (cor do semáforo) lado a lado. */
function AmountBar(props: { label: string; icon: LucideIcon; cents: number; largest: number; toneClass: string; barClass: string }) {
  const { label, icon: Icon, cents, largest, toneClass, barClass } = props;
  const width = cents > 0 ? Math.max(3, Math.round((cents / largest) * 100)) : 0;
  return (
    <li>
      <span className="flex items-baseline justify-between gap-3">
        <span className={`flex items-center gap-1.5 text-base font-semibold ${toneClass}`}>
          <Icon aria-hidden size={18} strokeWidth={2.4} />
          {label}
        </span>
        <span className="tabular text-lg font-extrabold">{formatBRL(cents)}</span>
      </span>
      <span aria-hidden className="mt-2 block h-3 rounded-full bg-white">
        <span className={`block h-3 rounded-full ${barClass}`} style={{ width: `${width}%` }} />
      </span>
    </li>
  );
}

function TopCard({ report }: { report: MonthlyReport }) {
  const previousName = monthName(report.previousMonth);
  return (
    <>
      <CardTitle>Para onde mais foi</CardTitle>
      <p className="mt-1 text-lg leading-snug">{topPhrase(report.top)}</p>
      <ul className="mt-4 space-y-2">
        {report.top.map((line) => {
          const style = TRAFFIC_LIGHT_STYLE[line.light];
          return (
            <li key={line.categoryId} className="flex items-start gap-3 rounded-2xl bg-white p-3">
              <span className={`flex size-10 shrink-0 items-center justify-center rounded-full ${style.soft} ${style.text}`}>
                <CategoryIcon name={line.icon} size={20} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-base font-bold">{line.name}</span>
                  <span className="tabular shrink-0 text-base font-bold">{formatBRL(line.totalCents)}</span>
                </span>
                <span className="mt-1 flex items-center justify-between gap-2">
                  <TrafficLightBadge size="sm" light={line.light} text={categoryLightPhrase(line.light, line.totalCents, line.expectedCents)} />
                  <span className="tabular shrink-0 text-sm font-semibold text-texto-2">{formatShare(line.share, true)}</span>
                </span>
                {line.previousCents !== null && (
                  <span className="mt-1 block text-sm text-texto-2">
                    {capitalize(comparisonPhrase(line.totalCents, line.previousCents, previousName))}
                  </span>
                )}
              </span>
            </li>
          );
        })}
      </ul>
      {report.uncategorizedCents > 0 && (
        <p className="mt-3 text-sm text-texto-2">Mais {formatBRL(report.uncategorizedCents)} sem categoria.</p>
      )}
      <Link href={`/gastos?mes=${report.month}`} className="mt-4 inline-flex h-11 items-center gap-1 text-base font-bold">
        Ver todas as categorias
        <ChevronRight aria-hidden size={20} />
      </Link>
    </>
  );
}

function ComparisonCard({ report }: { report: MonthlyReport }) {
  const comparison = report.comparison;
  const previousName = monthName(report.previousMonth);
  if (!comparison) {
    return (
      <>
        <CardTitle>Comparado com {previousName}</CardTitle>
        <p className="mt-1 text-lg leading-snug">Ainda não tenho {previousName} completo para comparar.</p>
      </>
    );
  }
  const balance = comparison.balance.currentCents;
  return (
    <>
      <CardTitle>Comparado com {previousName}</CardTitle>
      <p className="mt-1 text-lg leading-snug">{comparisonSentence(comparison)}</p>
      <ul className="mt-4 divide-y divide-linha rounded-2xl bg-white px-4">
        <CompareRow
          label="Entrou"
          icon={ArrowDownLeft}
          toneClass="text-ganho-tinta"
          cents={comparison.income.currentCents}
          note={capitalize(comparisonPhrase(comparison.income.currentCents, comparison.income.previousCents, previousName))}
        />
        <CompareRow
          label="Saiu"
          icon={ArrowUpRight}
          toneClass={TRAFFIC_LIGHT_STYLE[report.light].text}
          cents={comparison.expense.currentCents}
          note={capitalize(comparisonPhrase(comparison.expense.currentCents, comparison.expense.previousCents, previousName))}
        />
        <CompareRow label={balance >= 0 ? "Sobrou" : "Faltou"} cents={Math.abs(balance)} note={previousBalancePhrase(comparison)} />
      </ul>
      {(comparison.rise || comparison.drop) && (
        <ul className="mt-4 space-y-2 text-base">
          {comparison.rise && (
            <li className="flex items-start gap-2">
              <TrendingUp aria-hidden size={20} className="mt-0.5 shrink-0" />
              <span>
                O que mais subiu: <strong>{comparison.rise.name}</strong>, {formatBRL(comparison.rise.diffCents)} a mais.
              </span>
            </li>
          )}
          {comparison.drop && (
            <li className="flex items-start gap-2">
              <TrendingDown aria-hidden size={20} className="mt-0.5 shrink-0" />
              <span>
                O que mais caiu: <strong>{comparison.drop.name}</strong>, {formatBRL(-comparison.drop.diffCents)} a menos.
              </span>
            </li>
          )}
        </ul>
      )}
    </>
  );
}

function CompareRow(props: { label: string; icon?: LucideIcon; toneClass?: string; cents: number; note: string }) {
  const { label, icon: Icon, toneClass = "", cents, note } = props;
  return (
    <li className="py-3">
      <span className="flex items-baseline justify-between gap-3">
        <span className={`flex items-center gap-1.5 text-base font-bold ${toneClass}`}>
          {Icon && <Icon aria-hidden size={18} strokeWidth={2.4} />}
          {label}
        </span>
        <span className="tabular text-base font-bold">{formatBRL(cents)}</span>
      </span>
      <span className="mt-0.5 block text-sm text-texto-2">{note}</span>
    </li>
  );
}

function LightsCard({ report }: { report: MonthlyReport }) {
  const groups = lightGroups(report.categories);
  const reds = groups[0].items.length;
  return (
    <>
      <CardTitle>Semáforo do mês</CardTitle>
      <p className="mt-1 text-lg leading-snug">{lightsSentence(report.categories, report.learning)}</p>
      {report.learning ? (
        <div className="mt-4">
          <TrafficLightBadge light="aprendendo" />
        </div>
      ) : (
        <ul className="mt-4 space-y-2">
          {groups.map((group) => {
            const style = TRAFFIC_LIGHT_STYLE[group.light];
            const Icon = TRAFFIC_LIGHT_ICONS[group.light];
            return (
              <li key={group.light} className={`rounded-2xl p-3 ${style.soft}`}>
                <span className={`flex items-center gap-2 text-base font-bold ${style.text}`}>
                  <Icon aria-hidden size={18} strokeWidth={2.5} className="shrink-0" />
                  {LIGHT_SHORT[group.light]}
                  <span className="tabular ml-auto text-2xl font-extrabold leading-none">{group.items.length}</span>
                </span>
                {group.items.length > 0 && (
                  <span className="mt-1 block text-sm text-grafite">{group.items.map((line) => line.name).join(", ")}</span>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {reds > 0 && <p className="mt-4 text-base text-texto-2">Comece pelas vermelhas: é onde cortar faz mais diferença.</p>}
    </>
  );
}

function BillsCard({ report }: { report: MonthlyReport }) {
  const bills = report.bills;
  const onTime = bills.filter((bill) => bill.status === "em-dia").length;
  const LateIcon = BILL_STATUS_ICONS.atrasada;
  return (
    <>
      <CardTitle>Contas do mês</CardTitle>
      <p className="mt-1 text-lg leading-snug">{billsSentence(bills, report.month)}</p>
      {bills.length === 0 ? (
        <>
          <p className="mt-3 text-base text-texto-2">
            Cadastre suas contas e eu aviso antes de vencer. No próximo relatório, conto quais foram pagas em dia.
          </p>
          <Link href="/contas/nova" className="mt-4 inline-flex h-11 items-center gap-1 text-base font-bold">
            Cadastrar uma conta
            <ChevronRight aria-hidden size={20} />
          </Link>
        </>
      ) : (
        <>
          {/* Um pedaço por conta: azul = paga em dia, roxo = atrasou. A frase acima diz o mesmo. */}
          <div aria-hidden className="mt-4 flex gap-0.5">
            {bills.map((bill) => (
              <span key={bill.id} className={`h-3 flex-1 rounded-full ${bill.status === "em-dia" ? "bg-ganho" : "bg-atrasada"}`} />
            ))}
          </div>
          <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm font-semibold">
            <span className="inline-flex items-center gap-1.5 text-ganho-tinta">
              <Check aria-hidden size={15} strokeWidth={2.6} />
              {plural(onTime, "em dia", "em dia")}
            </span>
            {onTime < bills.length && (
              <span className="inline-flex items-center gap-1.5 text-atrasada-tinta">
                <LateIcon aria-hidden size={15} strokeWidth={2.6} />
                {plural(bills.length - onTime, "com atraso", "com atraso")}
              </span>
            )}
          </p>
          {onTime === bills.length ? (
            <p className="mt-4 text-base">Nenhum atraso no mês. Bom trabalho!</p>
          ) : (
            <ul className="mt-4 space-y-2">
              {bills
                .filter((bill) => bill.status !== "em-dia")
                .map((bill) => (
                  <li key={bill.id} className="flex items-start gap-3 rounded-2xl bg-white p-3">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-atrasada-fundo text-atrasada-tinta">
                      <LateIcon aria-hidden size={18} strokeWidth={2.4} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-2">
                        <span className="truncate text-base font-bold">{bill.name}</span>
                        <span className="tabular shrink-0 text-base font-bold">{formatBRL(bill.amountCents)}</span>
                      </span>
                      <span className="block text-sm text-texto-2">{billPhrase(bill)}</span>
                    </span>
                  </li>
                ))}
            </ul>
          )}
        </>
      )}
    </>
  );
}

/** Por que não sobrou dinheiro: o motivo e até três cortes, do que mais deixa dinheiro ao que menos deixa. */
function Advice({ report }: { report: MonthlyReport }) {
  const advice = report.advice;
  return (
    <section aria-labelledby="por-que" className="mt-10">
      <h2 id="por-que" className="text-2xl font-extrabold leading-tight tracking-tight">
        {advice.title}
      </h2>
      <p className="mt-2 text-xl leading-snug">{advice.lead}</p>
      {advice.drivers.map((driver) => (
        <p key={driver} className="mt-2 text-base text-texto-2">
          {driver}
        </p>
      ))}
      {advice.suggestions.length > 0 && (
        <>
          <h3 className="mt-6 text-lg font-bold">Onde dá para cortar</h3>
          <ol className="mt-3 space-y-2">
            {advice.suggestions.map((suggestion, index) => (
              <li key={suggestion.key} className="flex gap-3 rounded-3xl bg-nevoa p-4">
                <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-full bg-grafite text-sm font-extrabold text-white">
                  {index + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-base font-bold">{suggestion.title}</p>
                  <p className="mt-1 text-sm text-texto-2">{suggestion.text}</p>
                  <p className="tabular mt-2 inline-flex rounded-full bg-white px-3 py-1 text-sm font-bold">
                    {savingsLabel(suggestion.savingsCents)}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </>
      )}
      {advice.closing && <p className="mt-4 text-lg font-bold leading-snug">{advice.closing}</p>}
    </section>
  );
}
