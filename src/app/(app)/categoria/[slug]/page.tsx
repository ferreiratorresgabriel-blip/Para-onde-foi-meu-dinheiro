import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { requireUser } from "@/lib/auth/dal";
import { effectiveAmount } from "@/lib/calculos/dinheiro-vivo";
import { cashCoverage, categoryBySlug, transactionsInCategory } from "@/lib/consultas";
import { addMonths, lastDayOfMonth, monthKey, monthName, todayISO } from "@/lib/datas";
import { formatBRL } from "@/lib/dinheiro";
import { plural } from "@/lib/texto";
import { slugSchema } from "@/lib/validacao";
import { BackButton } from "@/components/back-button";
import { PageHeader } from "@/components/page-header";
import { ScreenSkeleton } from "@/components/skeleton";
import { TransactionRow } from "@/components/transaction-row";

export const metadata: Metadata = { title: "Categoria" };

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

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
  const month = typeof query.mes === "string" && MONTH.test(query.mes) && query.mes <= current ? query.mes : current;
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
  const previous = monthKey(addMonths(from, -1));
  const next = monthKey(addMonths(from, 1));

  return (
    <>
      <BackButton fallback={isExpense ? "/gastos" : "/ganhos"} />
      <PageHeader title={category.name} subtitle={`Em ${monthName(month, month.slice(0, 4) !== current.slice(0, 4))}`} />

      <nav aria-label="Mês" className="-mt-2 mb-5 flex gap-2">
        <Link
          href={`/categoria/${category.slug}?mes=${previous}`}
          className="flex h-11 items-center gap-1 rounded-full bg-nevoa pl-2 pr-4 text-base font-bold"
        >
          <ChevronLeft aria-hidden size={20} />
          {monthName(previous)}
        </Link>
        {month < current && (
          <Link
            href={`/categoria/${category.slug}?mes=${next}`}
            className="flex h-11 items-center gap-1 rounded-full bg-nevoa pl-4 pr-2 text-base font-bold"
          >
            {monthName(next)}
            <ChevronRight aria-hidden size={20} />
          </Link>
        )}
      </nav>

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
