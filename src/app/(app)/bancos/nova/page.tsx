import { Suspense } from "react";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth/dal";
import { todayISO } from "@/lib/datas";
import { BackButton } from "@/components/back-button";
import { PageHeader } from "@/components/page-header";
import { ScreenSkeleton } from "@/components/skeleton";
import { AccountForm } from "../account-form";

export const metadata: Metadata = { title: "Nova conta" };

export default function NovaContaPage() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <NovaConta />
    </Suspense>
  );
}

async function NovaConta() {
  await requireUser();
  return (
    <>
      <BackButton fallback="/bancos" />
      <PageHeader title="Nova conta" />
      <p className="mb-6 text-base text-texto-2">
        Normalmente não precisa: ao importar um extrato, a conta é criada junto. Use aqui para começar antes.
      </p>
      <AccountForm today={todayISO()} />
    </>
  );
}
