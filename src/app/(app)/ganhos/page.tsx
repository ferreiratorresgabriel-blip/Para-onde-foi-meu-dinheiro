import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { requireUser } from "@/lib/auth/dal";
import { summarize, totalsBy } from "@/lib/calculos/resumo";
import { cashCoverage, toSummary, transactionsBetween } from "@/lib/consultas";
import { firstDayOfMonth, monthKey, monthName, todayISO } from "@/lib/datas";
import { formatBRL } from "@/lib/dinheiro";
import { CategoryIcon } from "@/components/icons";
import { PageHeader } from "@/components/page-header";
import { ScreenSkeleton } from "@/components/skeleton";

export const metadata: Metadata = { title: "Ganhos" };

export default function GanhosPage() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <Ganhos />
    </Suspense>
  );
}

async function Ganhos() {
  await requireUser();
  const today = todayISO();
  const [transactions, coverage] = await Promise.all([transactionsBetween(firstDayOfMonth(today), today), cashCoverage()]);
  const rows = transactions.map((tx) => ({ ...toSummary(tx, coverage), category: tx.category }));
  const { incomeCents } = summarize(rows);
  const groups = totalsBy(rows, "income", (tx) => tx.category?.id ?? null);
  const categoryById = new Map(rows.filter((r) => r.category).map((r) => [r.category!.id, r.category!]));

  return (
    <>
      <PageHeader subtitle={`Em ${monthName(monthKey(today))}`} title="O que entrou" />
      <div className="rounded-3xl bg-ganho-fundo p-5 text-ganho-tinta">
        <p className="text-base font-semibold">Total que entrou</p>
        <p className="tabular mt-1 text-4xl font-extrabold tracking-tight">{formatBRL(incomeCents)}</p>
      </div>
      <ul className="mt-6 space-y-2">
        {groups.map((group) => {
          const category = group.key === null ? null : categoryById.get(group.key);
          return (
            <li key={group.key ?? "sem-categoria"}>
              <Link
                href={category ? `/categoria/${category.slug}` : "/organizar"}
                className="flex items-center gap-3 rounded-2xl bg-nevoa px-4 py-3"
              >
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-white text-ganho-tinta">
                  <CategoryIcon name={category?.icon} />
                </span>
                <span className="flex-1 text-base font-bold">{category?.name ?? "Sem categoria"}</span>
                <span className="tabular text-base font-bold text-ganho-tinta">{formatBRL(group.totalCents)}</span>
                <ChevronRight aria-hidden size={18} className="text-texto-2" />
              </Link>
            </li>
          );
        })}
      </ul>
    </>
  );
}
