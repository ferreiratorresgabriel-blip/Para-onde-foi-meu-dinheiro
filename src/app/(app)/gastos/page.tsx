import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, Tags } from "lucide-react";
import { requireUser } from "@/lib/auth/dal";
import { totalsBy } from "@/lib/calculos/resumo";
import { cashCoverage, countUncategorized, toSummary, transactionsBetween } from "@/lib/consultas";
import { firstDayOfMonth, monthKey, monthName, todayISO } from "@/lib/datas";
import { formatBRL, formatPercent } from "@/lib/dinheiro";
import { plural } from "@/lib/texto";
import { CategoryIcon } from "@/components/icons";
import { PageHeader } from "@/components/page-header";
import { ScreenSkeleton } from "@/components/skeleton";

export const metadata: Metadata = { title: "Gastos" };

export default function GastosPage() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <Gastos />
    </Suspense>
  );
}

async function Gastos() {
  await requireUser();
  const today = todayISO();
  const from = firstDayOfMonth(today);
  const [transactions, coverage, uncategorized] = await Promise.all([
    transactionsBetween(from, today),
    cashCoverage(),
    countUncategorized(from, today),
  ]);
  const rows = transactions.map((tx) => ({ ...toSummary(tx, coverage), category: tx.category }));
  const groups = totalsBy(rows, "expense", (tx) => tx.category?.id ?? null);
  const total = groups.reduce((sum, g) => sum + g.totalCents, 0);
  const categoryById = new Map(rows.filter((r) => r.category).map((r) => [r.category!.id, r.category!]));

  return (
    <>
      <PageHeader subtitle={`Em ${monthName(monthKey(today))}`} title="Para onde foi" />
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
      {groups.length === 0 ? (
        <p className="rounded-3xl bg-nevoa p-5 text-lg">Nenhum gasto neste mês ainda. Use o botão + para lançar um gasto em dinheiro.</p>
      ) : (
        <>
          <p className="mb-6 text-xl leading-snug">
            Seu maior gasto é <strong>{categoryById.get(groups[0].key as number)?.name ?? "Sem categoria"}</strong>:{" "}
            {formatBRL(groups[0].totalCents)} ({formatPercent(groups[0].totalCents / total)} do total).
          </p>
          <ul className="space-y-2">
            {groups.map((group) => {
              const category = group.key === null ? null : categoryById.get(group.key);
              return (
                <li key={group.key ?? "sem-categoria"}>
                  <Link
                    href={category ? `/categoria/${category.slug}` : "/organizar"}
                    className="flex items-center gap-3 rounded-2xl bg-nevoa px-4 py-3"
                  >
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-white">
                      <CategoryIcon name={category?.icon} />
                    </span>
                    <span className="flex-1">
                      <span className="block text-base font-bold">{category?.name ?? "Sem categoria"}</span>
                      <span className="text-sm text-texto-2">{formatPercent(group.totalCents / total)} do total</span>
                    </span>
                    <span className="tabular text-base font-bold">{formatBRL(group.totalCents)}</span>
                    <ChevronRight aria-hidden size={18} className="text-texto-2" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </>
  );
}
