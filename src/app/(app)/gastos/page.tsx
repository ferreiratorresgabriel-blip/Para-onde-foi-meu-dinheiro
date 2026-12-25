import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, FileChartColumn, Tags } from "lucide-react";
import { requireUser } from "@/lib/auth/dal";
import { smallFrequentExpenses, subscriptionCharges, SMALL_EXPENSE_CENTS } from "@/lib/calculos/habitos";
import type { AnalysisTx, CategoryLine, MonthAnalysis } from "@/lib/calculos/mes";
import { previousMonth } from "@/lib/calculos/semaforo";
import { allCategories, countUncategorized } from "@/lib/consultas";
import { PAYMENT_METHOD_STYLE, TRAFFIC_LIGHT_STYLE } from "@/lib/cores";
import { formatShortDate, lastDayOfMonth, monthKey, monthName, todayISO, type ISODate } from "@/lib/datas";
import { formatBRL, formatBRLWhole, formatShare } from "@/lib/dinheiro";
import { categoryLightPhrase, comparisonPhrase, monthLightPhrase } from "@/lib/frases";
import { loadMonthAnalysis } from "@/lib/servicos/analise";
import { capitalize, plural } from "@/lib/texto";
import { monthFromQuery } from "@/lib/validacao";
import { TrafficLightBadge } from "@/components/badges";
import { CategoryDonut, type DonutSlice } from "@/components/charts/category-donut";
import { ShareBars } from "@/components/charts/share-bars";
import { CategoryIcon } from "@/components/icons";
import { MonthNav } from "@/components/month-nav";
import { PageHeader } from "@/components/page-header";
import { ScreenSkeleton } from "@/components/skeleton";

export const metadata: Metadata = { title: "Gastos" };

export default function GastosPage({ searchParams }: PageProps<"/gastos">) {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <Gastos searchParams={searchParams} />
    </Suspense>
  );
}

type View = "categoria" | "pagamento";
type CategoryInfo = { id: number; slug: string; name: string; icon: string };

/** Ícone de "Sem categoria" sem cor de semáforo. */
const NEUTRAL_STYLE = { soft: "bg-white", text: "text-grafite" };

/** Quantas categorias aparecem separadas na rosca; o resto vira "Outras". */
const DONUT_SLICES = 6;

async function Gastos({ searchParams }: { searchParams: PageProps<"/gastos">["searchParams"] }) {
  await requireUser();
  const query = await searchParams;
  const today = todayISO();
  const current = monthKey(today);
  const month = monthFromQuery(query.mes, current);
  const view: View = query.ver === "pagamento" ? "pagamento" : "categoria";
  const until = month === current ? today : lastDayOfMonth(`${month}-01`);

  const [{ analysis, transactions }, categories, uncategorized] = await Promise.all([
    loadMonthAnalysis(month, today),
    allCategories(),
    countUncategorized(`${month}-01`, until),
  ]);
  const categoryById = new Map(categories.map((category) => [category.id, category]));
  const showYear = month.slice(0, 4) !== current.slice(0, 4);

  return (
    <>
      <PageHeader subtitle={`Em ${monthName(month, showYear)}`} title="Para onde foi" />
      <MonthNav basePath="/gastos" month={month} current={current} query={view === "pagamento" ? { ver: "pagamento" } : {}} />
      {analysis.transactions.length > 0 && <MonthBalance analysis={analysis} />}
      <ViewToggle view={view} month={month} current={current} />

      {uncategorized > 0 && (
        <Link href="/organizar" className="mb-6 flex items-center gap-3 rounded-3xl bg-nevoa-forte p-4">
          <Tags aria-hidden size={24} className="shrink-0" />
          <span className="flex-1 text-base font-bold">
            {plural(uncategorized, "movimentação sem categoria", "movimentações sem categoria")}
            <span className="block text-sm font-medium text-texto-2">Um toque em cada e o app aprende para as próximas</span>
          </span>
          <ChevronRight aria-hidden size={22} />
        </Link>
      )}

      {analysis.expenseCents <= 0 ? (
        <p className="rounded-3xl bg-nevoa p-5 text-lg">
          {analysis.isCurrent
            ? "Nenhum gasto neste mês ainda. Use o botão + para lançar um gasto."
            : "Nenhum gasto registrado neste mês."}
        </p>
      ) : view === "pagamento" ? (
        <ByPaymentMethod analysis={analysis} />
      ) : (
        <ByCategory analysis={analysis} history={transactions} until={until} categoryById={categoryById} />
      )}

      {month < current && analysis.transactions.length > 0 && (
        <Link href={`/relatorio?mes=${month}`} className="mt-10 flex items-center gap-3 rounded-3xl bg-nevoa p-4">
          <FileChartColumn aria-hidden size={24} className="shrink-0" />
          <span className="flex-1 text-base font-bold">
            Relatório de {monthName(month)}
            <span className="block text-sm font-medium text-texto-2">O mês inteiro em 5 cartões, com onde dá para cortar</span>
          </span>
          <ChevronRight aria-hidden size={22} />
        </Link>
      )}
    </>
  );
}

/** O fechamento do mês numa olhada: entrou, saiu e o saldo, com o sinal e por escrito. */
function MonthBalance({ analysis }: { analysis: MonthAnalysis }) {
  const { incomeCents, expenseCents, balanceCents } = analysis;
  const label = balanceCents > 0 ? "Saldo positivo" : balanceCents < 0 ? "Saldo negativo" : "Saldo zerado";
  return (
    <dl className="mb-6 rounded-3xl bg-nevoa px-5 py-2">
      <div className="flex items-baseline justify-between gap-3 py-2 text-base">
        <dt className="font-semibold text-ganho-tinta">Entrou</dt>
        <dd className="tabular font-bold">{formatBRL(incomeCents)}</dd>
      </div>
      <div className="flex items-baseline justify-between gap-3 py-2 text-base">
        <dt className="font-semibold">Saiu</dt>
        <dd className="tabular font-bold">{formatBRL(expenseCents)}</dd>
      </div>
      <div className="flex items-baseline justify-between gap-3 border-t border-linha py-3">
        <dt className="text-base font-bold">
          {label}
          {analysis.isCurrent && <span className="font-medium text-texto-2"> até hoje</span>}
        </dt>
        <dd className="tabular text-xl font-extrabold">
          {balanceCents > 0 && "+ "}
          {formatBRL(balanceCents)}
        </dd>
      </div>
    </dl>
  );
}

/** Ver gastos por "Categoria" ou por "Forma de pagamento", mantendo o mês escolhido. */
function ViewToggle({ view, month, current }: { view: View; month: string; current: string }) {
  const href = (target: View) => {
    const params = new URLSearchParams();
    if (month !== current) params.set("mes", month);
    if (target === "pagamento") params.set("ver", "pagamento");
    const search = params.toString();
    return search ? `/gastos?${search}` : "/gastos";
  };
  const options: { value: View; label: string }[] = [
    { value: "categoria", label: "Categoria" },
    { value: "pagamento", label: "Forma de pagamento" },
  ];
  return (
    <nav aria-label="Ver gastos por" className="mb-6 flex rounded-full bg-nevoa p-1">
      {options.map((option) => {
        const active = option.value === view;
        return (
          <Link
            key={option.value}
            href={href(option.value)}
            aria-current={active ? "page" : undefined}
            className={`flex h-11 flex-auto items-center justify-center whitespace-nowrap rounded-full px-3 text-[0.9375rem] font-bold ${
              active ? "bg-grafite text-white" : "text-texto-2"
            }`}
          >
            {option.label}
          </Link>
        );
      })}
    </nav>
  );
}

function ByCategory({
  analysis,
  history,
  until,
  categoryById,
}: {
  analysis: MonthAnalysis;
  /** Movimentações do mês e dos anteriores (para achar as assinaturas ativas). */
  history: AnalysisTx[];
  until: ISODate;
  categoryById: Map<number, CategoryInfo>;
}) {
  const previousName = monthName(previousMonth(analysis.month));
  const monthQuery = analysis.isCurrent ? "" : `?mes=${analysis.month}`;
  const info = (line: CategoryLine) => (line.categoryId === null ? null : (categoryById.get(line.categoryId) ?? null));
  const nameOf = (line: CategoryLine) => info(line)?.name ?? "Sem categoria";
  const hrefOf = (line: CategoryLine) => {
    const category = info(line);
    return category ? `/categoria/${category.slug}${monthQuery}` : "/organizar";
  };

  const top = analysis.categories.find((line) => line.categoryId !== null);
  const slices: DonutSlice[] = analysis.categories.slice(0, DONUT_SLICES).map((line) => ({
    key: String(line.categoryId ?? "sem-categoria"),
    name: nameOf(line),
    cents: line.totalCents,
    // "Sem categoria" fica cinza: não dá para comparar com a média o que ainda não se sabe o que é.
    color: line.categoryId === null ? "var(--color-outros)" : TRAFFIC_LIGHT_STYLE[line.light].color,
    href: hrefOf(line),
  }));
  const rest = analysis.categories.slice(DONUT_SLICES);
  if (rest.length > 0) {
    slices.push({
      key: "outras",
      name: `Outras ${plural(rest.length, "categoria", "categorias")}`,
      cents: rest.reduce((sum, line) => sum + line.totalCents, 0),
      color: "var(--color-outros)",
    });
  }

  const subscriptions = [...categoryById.values()].find((category) => category.slug === "assinaturas");
  const charges = subscriptionCharges(history, subscriptions?.id ?? null, until);
  const habits = smallFrequentExpenses(analysis.transactions, {
    excludeCategoryIds: subscriptions ? new Set([subscriptions.id]) : undefined,
  }).slice(0, 4);
  const habitsTotal = habits.reduce((sum, habit) => sum + habit.totalCents, 0);
  const sinceWhen = analysis.isCurrent ? ` até o dia ${analysis.day}` : "";

  return (
    <>
      {top && (
        <p className="mb-6 text-xl leading-snug">
          Seu maior gasto é <strong>{nameOf(top)}</strong>: {formatBRL(top.totalCents)} ({formatShare(top.share)} do total).
        </p>
      )}

      <CategoryDonut slices={slices} totalCents={analysis.expenseCents} totalLabel={`Saiu em ${monthName(analysis.month)}`} />

      <div className="mt-5 flex flex-col items-center gap-2 text-center">
        <TrafficLightBadge
          light={analysis.light}
          text={monthLightPhrase(analysis.light, analysis.expenseCents, analysis.expectedExpenseCents, !analysis.isCurrent)}
        />
        {analysis.previousExpenseCents !== null && (
          <p className="text-balance text-base text-texto-2">
            {capitalize(comparisonPhrase(analysis.expenseCents, analysis.previousExpenseCents, previousName))}
            {sinceWhen}.
          </p>
        )}
      </div>

      <section aria-labelledby="ranking" className="mt-10">
        <h2 id="ranking" className="text-xl font-extrabold">Do maior para o menor</h2>
        <p className="mb-4 mt-1 text-base text-texto-2">
          {analysis.baselineMonths.length > 0
            ? `A cor compara cada categoria com a sua média${analysis.isCurrent ? " até o mesmo dia" : ""}.`
            : "No primeiro mês tudo fica cinza: ainda estou aprendendo seu padrão."}
        </p>
        <ul className="space-y-2">
          {analysis.categories.map((line) => {
            const uncategorized = line.categoryId === null;
            const style = uncategorized ? NEUTRAL_STYLE : TRAFFIC_LIGHT_STYLE[line.light];
            return (
              <li key={line.categoryId ?? "sem-categoria"}>
                <Link href={hrefOf(line)} className="flex items-start gap-3 rounded-3xl bg-nevoa p-4">
                  <span className={`flex size-11 shrink-0 items-center justify-center rounded-full ${style.soft} ${style.text}`}>
                    <CategoryIcon name={info(line)?.icon} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-base font-bold">{nameOf(line)}</span>
                      <span className="tabular shrink-0 text-base font-bold">{formatBRL(line.totalCents)}</span>
                    </span>
                    <span className="mt-1.5 flex items-center justify-between gap-2">
                      {uncategorized ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-xs font-bold">
                          <Tags aria-hidden size={14} strokeWidth={2.5} className="shrink-0" />
                          Falta organizar
                        </span>
                      ) : (
                        <TrafficLightBadge
                          size="sm"
                          light={line.light}
                          text={categoryLightPhrase(line.light, line.totalCents, line.expectedCents)}
                        />
                      )}
                      <span className="tabular shrink-0 text-sm font-semibold text-texto-2">{formatShare(line.share, true)}</span>
                    </span>
                    {line.previousCents !== null && (
                      <span className="mt-1.5 block text-sm text-texto-2">
                        {capitalize(comparisonPhrase(line.totalCents, line.previousCents, previousName))}
                      </span>
                    )}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>

      {charges.items.length > 0 && (
        <section aria-labelledby="assinaturas" className="mt-10">
          <h2 id="assinaturas" className="text-xl font-extrabold">Assinaturas</h2>
          <p className="mb-4 mt-1 text-base text-texto-2">
            {formatBRL(charges.totalCents)} por mês. Em um ano, isso vira <strong className="text-grafite">{formatBRLWhole(charges.yearlyCents)}</strong>.
          </p>
          <ul className="divide-y divide-linha rounded-3xl bg-nevoa px-4">
            {charges.items.map((item, index) => (
              <li key={`${item.description}-${item.date}-${index}`} className="flex items-center justify-between gap-3 py-3.5">
                <span className="min-w-0">
                  <span className="block truncate text-base font-semibold">{item.description}</span>
                  <span className="block text-sm text-texto-2">Cobrada em {formatShortDate(item.date)}</span>
                </span>
                <span className="tabular shrink-0 text-base font-bold">{formatBRL(item.cents)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {habits.length > 0 && (
        <section aria-labelledby="gastinhos" className="mt-10">
          <h2 id="gastinhos" className="text-xl font-extrabold">Gastinhos que somam</h2>
          <p className="mb-4 mt-1 text-base text-texto-2">
            Compras de até {formatBRLWhole(SMALL_EXPENSE_CENTS)} que se repetem. Uma a uma parecem pouco; juntas deram{" "}
            <strong className="text-grafite">{formatBRL(habitsTotal)}</strong>
            {sinceWhen}.
          </p>
          <ul className="divide-y divide-linha rounded-3xl bg-nevoa px-4">
            {habits.map((habit) => (
              <li key={habit.label} className="flex items-center justify-between gap-3 py-3.5">
                <span className="min-w-0">
                  <span className="block truncate text-base font-semibold">{habit.label}</span>
                  <span className="block text-sm text-texto-2">{plural(habit.count, "vez", "vezes")} no mês</span>
                </span>
                <span className="tabular shrink-0 text-base font-bold">{formatBRL(habit.totalCents)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function ByPaymentMethod({ analysis }: { analysis: MonthAnalysis }) {
  const rows = analysis.paymentMethods.map((group) => ({
    key: group.key,
    label: PAYMENT_METHOD_STYLE[group.key].label,
    cents: group.totalCents,
    color: PAYMENT_METHOD_STYLE[group.key].color,
  }));
  const total = rows.reduce((sum, row) => sum + row.cents, 0);
  const top = rows[0];

  return (
    <>
      {top && (
        <p className="mb-8 text-xl leading-snug">
          A forma de pagamento que você mais usou é <strong>{top.label}</strong>:{" "}
          {`${formatBRL(top.cents)} (${formatShare(total > 0 ? top.cents / total : 0)} do total).`}
        </p>
      )}
      <ShareBars rows={rows} totalCents={total} />
      <p className="mt-8 rounded-3xl bg-nevoa p-5 text-base text-texto-2">
        No crédito, cada compra conta no mês em que foi feita. O pagamento da fatura não entra de novo, para não contar duas vezes.
      </p>
    </>
  );
}
