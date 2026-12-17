import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LoaderCircle } from "lucide-react";
import { requireUser } from "@/lib/auth/dal";
import { connectionSetup, openFinanceEnabled, problemText, type ConnectionSetup } from "@/lib/servicos/openfinance";
import { idSchema } from "@/lib/validacao";
import { AutoRefresh } from "@/components/auto-refresh";
import { BackButton } from "@/components/back-button";
import { ErrorNote } from "@/components/form-parts";
import { PageHeader } from "@/components/page-header";
import { ScreenSkeleton } from "@/components/skeleton";
import { LinkForm } from "./link-form";

export const metadata: Metadata = { title: "Escolher contas" };

export default function EscolherContasPage({ params }: PageProps<"/bancos/conexao/[id]/contas">) {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <EscolherContas params={params} />
    </Suspense>
  );
}

async function EscolherContas({ params }: { params: PageProps<"/bancos/conexao/[id]/contas">["params"] }) {
  await requireUser();
  const id = idSchema.safeParse((await params).id);
  if (!id.success) notFound();
  if (!openFinanceEnabled()) {
    return (
      <>
        <BackButton fallback="/bancos" />
        <PageHeader title="Escolher contas" />
        <ErrorNote message="A conexão com bancos está desligada: faltam as chaves da Pluggy no .env (veja o README)." />
      </>
    );
  }

  let setup: ConnectionSetup | null;
  try {
    setup = await connectionSetup(id.data);
  } catch (error) {
    return (
      <>
        <BackButton fallback="/bancos" />
        <PageHeader title="Escolher contas" />
        <ErrorNote message={problemText(error)} />
      </>
    );
  }
  if (!setup) notFound();

  return (
    <>
      <BackButton fallback={setup.accountsLinked ? `/bancos/conexao/${setup.id}` : "/bancos"} />
      <PageHeader title="Escolher contas" subtitle={setup.institution} />
      {setup.accounts.length === 0 ? (
        <div role="status" className="flex items-start gap-3 rounded-3xl bg-nevoa p-5">
          <LoaderCircle aria-hidden size={24} className="mt-0.5 shrink-0 animate-spin" />
          <p className="text-lg leading-snug">
            {setup.updating
              ? "O banco está mandando as contas. Isso costuma levar alguns segundos: esta tela se atualiza sozinha."
              : "O banco ainda não mandou nenhuma conta. Esta tela tenta de novo sozinha."}
          </p>
          <AutoRefresh seconds={4} times={45} />
        </div>
      ) : (
        <>
          <p className="mb-5 text-lg leading-relaxed">
            O {setup.institution} mandou {setup.accounts.length === 1 ? "esta conta" : "estas contas"}. Escolha o que o app
            faz com cada uma.
          </p>
          <LinkForm
            connectionId={setup.id}
            institution={setup.institution}
            accounts={setup.accounts}
            localAccounts={setup.localAccounts}
          />
        </>
      )}
    </>
  );
}
