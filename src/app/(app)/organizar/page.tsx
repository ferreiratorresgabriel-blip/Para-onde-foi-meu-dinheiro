import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { CircleCheck } from "lucide-react";
import { requireUser } from "@/lib/auth/dal";
import { suggestCategories } from "@/lib/categorizacao/sugestoes";
import { allCategories, countUncategorized, frequentCategories, uncategorizedTransactions } from "@/lib/consultas";
import { PAYMENT_METHOD_STYLE } from "@/lib/cores";
import { addMonths, todayISO } from "@/lib/datas";
import { BackButton } from "@/components/back-button";
import { PageHeader } from "@/components/page-header";
import { ScreenSkeleton } from "@/components/skeleton";
import { OrganizeList, type OrganizeItem } from "./organize-list";

export const metadata: Metadata = { title: "Organizar" };

export default function OrganizarPage() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <Organizar />
    </Suspense>
  );
}

async function Organizar() {
  await requireUser();
  const [transactions, total, frequent, categories] = await Promise.all([
    uncategorizedTransactions(60),
    countUncategorized(),
    frequentCategories(addMonths(todayISO(), -3)),
    allCategories(),
  ]);

  const slugById = new Map(categories.map((c) => [c.id, c.slug]));
  const bySlug = new Map(categories.map((c) => [c.slug, { slug: c.slug, name: c.name, icon: c.icon }]));
  const toSlugs = (ids: number[]) => ids.map((id) => slugById.get(id)).filter((slug): slug is string => Boolean(slug));
  const frequentSlugs = { OUT: toSlugs(frequent.OUT), IN: toSlugs(frequent.IN) };

  const items: OrganizeItem[] = transactions.map((tx) => ({
    id: tx.id,
    date: tx.date,
    description: tx.description,
    amountCents: tx.amountCents,
    meta: `${tx.account.name} · ${PAYMENT_METHOD_STYLE[tx.paymentMethod].label}`,
    suggestions: suggestCategories(tx, frequentSlugs, 3)
      .map((slug) => bySlug.get(slug))
      .filter((category) => category !== undefined),
  }));

  return (
    <>
      <BackButton fallback="/gastos" />
      <PageHeader title="Organizar" subtitle="Sem categoria" />
      {items.length === 0 ? (
        <div className="flex flex-col items-center rounded-3xl bg-nevoa px-6 py-10 text-center">
          <CircleCheck aria-hidden size={40} />
          <p className="mt-3 text-xl font-extrabold">Tudo organizado</p>
          <p className="mt-1 text-base text-texto-2">Nenhuma movimentação sem categoria.</p>
          <Link href="/gastos" className="mt-5 flex h-12 items-center rounded-2xl bg-grafite px-5 text-base font-bold text-white">
            Ver para onde foi
          </Link>
        </div>
      ) : (
        <>
          <p className="text-lg leading-snug">
            Toque na categoria certa. O app aprende e, nas próximas vezes, faz sozinho com as parecidas.
          </p>
          {total > items.length && (
            <p className="mt-2 text-sm text-texto-2">
              Mostrando as {items.length} mais recentes de {total}.
            </p>
          )}
          <div className="mt-4">
            <OrganizeList items={items} />
          </div>
        </>
      )}
    </>
  );
}
