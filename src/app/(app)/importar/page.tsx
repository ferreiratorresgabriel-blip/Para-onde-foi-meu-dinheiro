import { Suspense } from "react";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth/dal";
import { ACCOUNT_TYPE_LABEL, activeAccounts } from "@/lib/servicos/bancos";
import { idSchema } from "@/lib/validacao";
import { BackButton } from "@/components/back-button";
import { PageHeader } from "@/components/page-header";
import { ScreenSkeleton } from "@/components/skeleton";
import { ImportFlow } from "./import-flow";

export const metadata: Metadata = { title: "Importar extrato" };

export default function ImportarPage({ searchParams }: PageProps<"/importar">) {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <Importar searchParams={searchParams} />
    </Suspense>
  );
}

async function Importar({ searchParams }: { searchParams: PageProps<"/importar">["searchParams"] }) {
  await requireUser();
  const [accounts, params] = await Promise.all([activeAccounts(), searchParams]);
  // Extrato não entra na carteira de dinheiro vivo: ela é só do "+".
  const importable = accounts.filter((account) => account.type !== "CASH");
  const requested = idSchema.safeParse(params.conta);
  const preselectedId = requested.success && importable.some((a) => a.id === requested.data) ? requested.data : null;

  return (
    <>
      <BackButton fallback="/configuracoes" />
      <PageHeader title="Importar extrato" subtitle="Do banco ou do cartão" />
      <ImportFlow
        accounts={importable.map((a) => ({ id: a.id, name: a.name, bank: a.bank, typeLabel: ACCOUNT_TYPE_LABEL[a.type] }))}
        preselectedId={preselectedId}
        showExamples={process.env.NODE_ENV === "development"}
      />
    </>
  );
}
