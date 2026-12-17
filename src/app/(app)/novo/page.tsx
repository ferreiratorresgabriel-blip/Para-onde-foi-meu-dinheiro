import { Suspense } from "react";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth/dal";
import { PageHeader } from "@/components/page-header";
import { ScreenSkeleton } from "@/components/skeleton";

export const metadata: Metadata = { title: "Lançar gasto" };

export default function NovoPage() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <Novo />
    </Suspense>
  );
}

async function Novo() {
  await requireUser();
  return (
    <>
      <PageHeader title="Lançar um gasto" />
      <p className="rounded-3xl bg-nevoa p-5 text-lg">
        Aqui você vai lançar gastos em dinheiro em até 3 toques: valor, categoria e pronto. Chega na próxima etapa.
      </p>
    </>
  );
}
