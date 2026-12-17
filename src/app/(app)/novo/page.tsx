import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { FileUp } from "lucide-react";
import { requireUser } from "@/lib/auth/dal";
import { allCategories } from "@/lib/consultas";
import { todayISO } from "@/lib/datas";
import { ScreenSkeleton } from "@/components/skeleton";
import { EntryForm, type EntryCategory } from "./entry-form";

export const metadata: Metadata = { title: "Lançar em dinheiro" };

// Em dinheiro vivo não existe saque nem Pix: essas categorias não aparecem aqui.
const NOT_FOR_CASH = new Set(["saques", "pix-terceiros"]);
const CASH_INCOME = new Set(["salario", "outros-ganhos"]);

export default function NovoPage() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <Novo />
    </Suspense>
  );
}

async function Novo() {
  await requireUser();
  const categories = await allCategories();
  const simple = (c: (typeof categories)[number]): EntryCategory => ({ slug: c.slug, name: c.name, icon: c.icon });

  return (
    <>
      <h1 className="mb-5 text-[1.75rem] font-extrabold leading-tight tracking-tight">Lançar em dinheiro</h1>
      <EntryForm
        today={todayISO()}
        expense={categories.filter((c) => c.kind === "EXPENSE" && !NOT_FOR_CASH.has(c.slug)).map(simple)}
        income={categories.filter((c) => CASH_INCOME.has(c.slug)).map(simple)}
      />
      <Link href="/importar" className="mt-8 flex items-center gap-3 rounded-3xl bg-nevoa p-4">
        <FileUp aria-hidden size={24} className="shrink-0" />
        <span className="flex-1">
          <span className="block text-base font-bold">Pagou no cartão, Pix ou débito?</span>
          <span className="block text-sm text-texto-2">Não precisa lançar: importe o extrato do banco</span>
        </span>
      </Link>
    </>
  );
}
