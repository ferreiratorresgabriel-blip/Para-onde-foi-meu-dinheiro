import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { requireUser } from "@/lib/auth/dal";
import { incomeByMonth } from "@/lib/calculos/mes";
import { isMonthCovered, previousMonth } from "@/lib/calculos/semaforo";
import { allCategories } from "@/lib/consultas";
import { monthKey, monthName, monthShortName, todayISO } from "@/lib/datas";
import { formatBRL, formatShare } from "@/lib/dinheiro";
import { loadMonthAnalysis } from "@/lib/servicos/analise";
import { capitalize } from "@/lib/texto";
import { monthFromQuery } from "@/lib/validacao";
import { MonthBars, type MonthBar } from "@/components/charts/month-bars";
import { CategoryIcon } from "@/components/icons";
import { MonthNav } from "@/components/month-nav";
import { PageHeader } from "@/components/page-header";
import { ScreenSkeleton } from "@/components/skeleton";

export const metadata: Metadata = { title: "Ganhos" };

export default function GanhosPage({ searchParams }: PageProps<"/ganhos">) {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <Ganhos searchParams={searchParams} />
    </Suspense>
  );
}

/** Quantos meses aparecem no gráfico (o mês escolhido e os 5 anteriores). */
const CHART_MONTHS = 6;

async function Ganhos({ searchParams }: { searchParams: PageProps<"/ganhos">["searchParams"] }) {
  await requireUser();
  const query = await searchParams;
  const today = todayISO();
  const current = monthKey(today);
  const month = monthFromQuery(query.mes, current);

  const [{ analysis, transactions, dataStart }, categories] = await Promise.all([
    loadMonthAnalysis(month, today, CHART_MONTHS - 1),
    allCategories(),
  ]);
  const categoryById = new Map(categories.map((category) => [category.id, category]));
  const showYear = month.slice(0, 4) !== current.slice(0, 4);
  const monthQuery = month === current ? "" : `?mes=${month}`;

  // Só entram no gráfico os meses desde a primeira movimentação do app.
  const firstMonth = dataStart ? monthKey(dataStart) : month;
  const months = Array.from({ length: CHART_MONTHS }, (_, index) => previousMonth(month, CHART_MONTHS - 1 - index)).filter(
    (key) => key >= firstMonth,
  );
  const bars: MonthBar[] = incomeByMonth(transactions, months).map(({ month: key, totalCents }) => ({
    month: key,
    label: monthShortName(key),
    cents: totalCents,
    partial: key === current || !isMonthCovered(key, dataStart),
  }));
  const complete = bars.filter((bar) => !bar.partial);
  const average = complete.length > 0 ? Math.round(complete.reduce((sum, bar) => sum + bar.cents, 0) / complete.length) : null;
  const partialNames = bars.filter((bar) => bar.partial).map((bar) => monthName(bar.month));

  return (
    <>
      <PageHeader subtitle={`Em ${monthName(month, showYear)}`} title="O que entrou" />
      <MonthNav basePath="/ganhos" month={month} current={current} />

      <div className="rounded-3xl bg-ganho-fundo p-5 text-ganho-tinta">
        <p className="text-base font-semibold">{analysis.isCurrent ? "Entrou até hoje" : `Entrou em ${monthName(month)}`}</p>
        <p className="tabular mt-1 text-4xl font-extrabold tracking-tight">{formatBRL(analysis.incomeCents)}</p>
        {average !== null && analysis.incomeCents > 0 && (
          <p className="mt-2 text-base font-medium">{incomeVersusAverage(analysis.incomeCents, average, analysis.isCurrent)}</p>
        )}
      </div>

      {analysis.incomeByCategory.length === 0 ? (
        <p className="mt-6 rounded-3xl bg-nevoa p-5 text-lg">
          {analysis.isCurrent ? "Nenhum ganho registrado neste mês ainda." : "Nenhum ganho registrado neste mês."}
        </p>
      ) : (
        <section aria-labelledby="fontes" className="mt-8">
          <h2 id="fontes" className="mb-3 text-xl font-extrabold">De onde veio</h2>
          <ul className="space-y-2">
            {analysis.incomeByCategory.map((group) => {
              const category = group.key === null ? null : categoryById.get(group.key);
              const share = analysis.incomeCents > 0 ? group.totalCents / analysis.incomeCents : 0;
              return (
                <li key={group.key ?? "sem-categoria"}>
                  <Link
                    href={category ? `/categoria/${category.slug}${monthQuery}` : "/organizar"}
                    className="flex items-center gap-3 rounded-3xl bg-nevoa p-4"
                  >
                    <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-ganho-fundo text-ganho-tinta">
                      <CategoryIcon name={category?.icon} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-base font-bold">{category?.name ?? "Sem categoria"}</span>
                      <span className="text-sm text-texto-2">{formatShare(share)} do que entrou</span>
                    </span>
                    <span className="tabular shrink-0 text-base font-bold text-ganho-tinta">{formatBRL(group.totalCents)}</span>
                    <ChevronRight aria-hidden size={18} className="shrink-0 text-texto-2" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {bars.length > 1 && (
        <section aria-labelledby="meses" className="mt-10">
          <h2 id="meses" className="text-xl font-extrabold">Mês a mês</h2>
          <p className="mb-4 mt-1 text-base text-texto-2">
            {average !== null
              ? `Quanto entrou em cada mês, em reais. Em média, ${formatBRL(average)} por mês.`
              : "Quanto entrou em cada mês, em reais. Ainda não há um mês inteiro para calcular a média."}
            {partialNames.length > 0 && ` ${capitalize(listNames(partialNames))} ${partialNames.length === 1 ? "aparece" : "aparecem"} mais claro: ainda não ${partialNames.length === 1 ? "está completo" : "estão completos"}.`}
          </p>
          <MonthBars
            data={bars}
            color="var(--color-ganho)"
            description={bars.map((bar) => `${monthName(bar.month)}: ${formatBRL(bar.cents)}`).join("; ")}
          />
        </section>
      )}
    </>
  );
}

/** "R$ 300,00 acima da sua média mensal" (num mês em andamento, o quanto falta para a média). */
function incomeVersusAverage(incomeCents: number, averageCents: number, isCurrent: boolean): string {
  const diff = incomeCents - averageCents;
  if (Math.abs(diff) < 100) return "Igual à sua média mensal.";
  if (diff > 0) return `${formatBRL(diff)} acima da sua média mensal.`;
  return isCurrent
    ? `Faltam ${formatBRL(-diff)} para chegar na sua média mensal.`
    : `${formatBRL(-diff)} abaixo da sua média mensal.`;
}

/** ["outubro", "dezembro"] -> "outubro e dezembro" */
function listNames(names: string[]): string {
  return names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} e ${names.at(-1)}`;
}
