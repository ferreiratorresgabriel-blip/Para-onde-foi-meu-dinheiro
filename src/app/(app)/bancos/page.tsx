import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, FileUp, Plus } from "lucide-react";
import { requireUser } from "@/lib/auth/dal";
import { formatBRL } from "@/lib/dinheiro";
import { ACCOUNT_TYPE_LABEL, accountsOverview } from "@/lib/servicos/bancos";
import { plural } from "@/lib/texto";
import { AccountIcon } from "@/components/account-icon";
import { BackButton } from "@/components/back-button";
import { PageHeader } from "@/components/page-header";
import { ReconciliationChip } from "@/components/reconciliation-chip";
import { ScreenSkeleton } from "@/components/skeleton";
import { UrlNotice } from "@/components/url-notice";
import { OpenFinanceSection } from "./open-finance-section";

export const metadata: Metadata = { title: "Bancos e cartões" };

export default function BancosPage({ searchParams }: PageProps<"/bancos">) {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <Bancos searchParams={searchParams} />
    </Suspense>
  );
}

async function Bancos({ searchParams }: { searchParams: PageProps<"/bancos">["searchParams"] }) {
  await requireUser();
  const [overview, query] = await Promise.all([accountsOverview(), searchParams]);

  return (
    <>
      <BackButton fallback="/configuracoes" />
      <PageHeader title="Bancos e cartões" />
      <OpenFinanceSection />

      <h2 className="text-lg font-extrabold">Suas contas</h2>
      <p className="mb-4 mt-1 text-base leading-relaxed text-texto-2">
        Em cada conta, o app confere se <strong className="text-grafite">saldo inicial + entradas − saídas</strong> dá o mesmo
        saldo que o banco mostra. Se não der, falta alguma movimentação.
      </p>

      {overview.length === 0 ? (
        <p className="rounded-3xl bg-nevoa p-5 text-lg">Nenhuma conta ainda. Importe um extrato e a conta é criada junto.</p>
      ) : (
        <ul className="space-y-3">
          {overview.map(({ account, reconciliation, balanceCents, transactionCount }) => {
            const isCard = account.type === "CREDIT_CARD";
            const isCash = account.type === "CASH";
            return (
              <li key={account.id}>
                <Link href={`/bancos/${account.id}`} className="block rounded-3xl bg-nevoa p-4">
                  <span className="flex items-center gap-3">
                    <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-white">
                      <AccountIcon type={account.type} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-base font-bold">{account.name}</span>
                      <span className="block truncate text-sm text-texto-2">
                        {account.bank} · {ACCOUNT_TYPE_LABEL[account.type]}
                      </span>
                    </span>
                    {isCash ? (
                      <span className="text-right text-sm font-semibold text-texto-2">
                        {plural(transactionCount, "lançamento", "lançamentos")}
                      </span>
                    ) : (
                      <span className="text-right">
                        <span className="block text-xs font-semibold text-texto-2">
                          {isCard ? (balanceCents > 0 ? "A seu favor" : "Você deve") : "Saldo"}
                        </span>
                        <span className="tabular block text-base font-extrabold">
                          {formatBRL(isCard ? Math.abs(balanceCents) : balanceCents)}
                        </span>
                      </span>
                    )}
                    <ChevronRight aria-hidden size={20} className="text-texto-2" />
                  </span>
                  <span className="mt-3 block">
                    {reconciliation ? (
                      <ReconciliationChip status={reconciliation.status} differenceCents={reconciliation.differenceCents} />
                    ) : (
                      <span className="text-sm text-texto-2">Dinheiro vivo: o que você lança pelo +</span>
                    )}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      <div className="mt-6 space-y-3">
        <Link href="/importar" className="flex h-14 items-center justify-center gap-2 rounded-2xl bg-grafite text-lg font-bold text-white">
          <FileUp aria-hidden size={22} />
          Importar extrato
        </Link>
        <Link href="/bancos/nova" className="flex h-14 items-center justify-center gap-2 rounded-2xl bg-nevoa text-lg font-bold">
          <Plus aria-hidden size={22} />
          Adicionar conta à mão
        </Link>
      </div>
      {query.aviso === "desconectado" && (
        <UrlNotice message="Banco desconectado. As movimentações que já vieram continuam no app." path="/bancos" />
      )}
    </>
  );
}
