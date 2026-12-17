import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth/dal";
import { effectiveAmount } from "@/lib/calculos/dinheiro-vivo";
import { cashCoverage, categoryBySlug, transactionsInCategory } from "@/lib/consultas";
import { lastDayOfMonth, monthKey, monthName, todayISO } from "@/lib/datas";
import { formatBRL } from "@/lib/dinheiro";
import { plural } from "@/lib/texto";
import { monthFromQuery, slugSchema } from "@/lib/validacao";
import { BackButton } from "@/components/back-button";
import { MonthNav } from "@/components/month-nav";
import { PageHeader } from "@/components/page-header";
import { ScreenSkeleton } from "@/components/skeleton";
import { TransactionRow } from "@/components/transaction-row";

export const metadata: Metadata = { title: "Categoria" };

export default function CategoriaPage({ params, searchParams }: PageProps<"/categoria/[slug]">) {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <Categoria params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Categoria({
  params,
  searchParams,
}: {
  params: PageProps<"/categoria/[slug]">["params"];
  searchParams: PageProps<"/categoria/[slug]">["searchParams"];
}) {
  await requireUser();
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const parsed = slugSchema.safeParse(slug);
  if (!parsed.success) notFound();
  const category = await categoryBySlug(parsed.data);
  if (!category) notFound();

  const today = todayISO();
  const current = monthKey(today);
  const month = monthFromQuery(query.mes, current);
  const from = `${month}-01`;
  const to = month === current ? today : lastDayOfMonth(from);

  const [transactions, coverage] = await Promise.all([
    transactionsInCategory(category.id, from, to),
    category.slug === "saques" ? cashCoverage() : Promise.resolve(new Map<number, number>()),
  ]);

  // Valor no lado da categoria: gasto positivo (estorno negativo), ganho positivo.
  const isExpense = category.kind === "EXPENSE";
  const rows = transactions
    .map((tx) => {
      const amount = effectiveAmount(tx, coverage);
      return { tx, amount, value: isExpense ? -amount : amount, covered: amount - tx.amountCents };
    })
    .sort((a, b) => b.value - a.value);
  const total = rows.reduce((sum, row) => sum + row.value, 0);

  return (
    <>
      <BackButton fallback={isExpense ? "/gastos" : "/ganhos"} />
      <PageHeader title={category.name} subtitle={`Em ${monthName(month, month.slice(0, 4) !== current.slice(0, 4))}`} />

      <MonthNav basePath={`/categoria/${category.slug}`} month={month} current={current} />

      {rows.length === 0 ? (
        <p className="rounded-3xl bg-nevoa p-5 text-lg">Nada em {category.name} neste mês.</p>
      ) : (
        <>
          <p className="mb-5 text-xl leading-snug">
            {isExpense ? "Você gastou" : "Entrou"} <strong className={isExpense ? "" : "text-ganho-tinta"}>{formatBRL(total)}</strong> em{" "}
            {plural(rows.length, "movimentação", "movimentações")}. Do maior valor para o menor:
          </p>
          <ul className="space-y-2">
            {rows.map(({ tx, amount, covered }) => (
              <TransactionRow
                key={tx.id}
                tx={tx}
                amountCents={amount}
                note={covered > 0 ? `${formatBRL(covered)} já lançados em dinheiro` : undefined}
              />
            ))}
          </ul>
        </>
      )}
    </>
  );
}
