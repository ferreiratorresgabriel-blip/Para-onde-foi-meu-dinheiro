import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Archive, ChevronRight, FileUp, Plus, Undo2 } from "lucide-react";
import { requireUser } from "@/lib/auth/dal";
import type { Reconciliation } from "@/lib/calculos/conciliacao";
import { recentTransactions } from "@/lib/consultas";
import { formatShortDate, todayISO } from "@/lib/datas";
import { formatBRL } from "@/lib/dinheiro";
import { lastSyncText } from "@/lib/openfinance/mapear";
import { ACCOUNT_TYPE_LABEL, accountDetail } from "@/lib/servicos/bancos";
import { accountConnection } from "@/lib/servicos/openfinance";
import { plural } from "@/lib/texto";
import { idSchema } from "@/lib/validacao";
import { BackButton } from "@/components/back-button";
import { ConfirmSubmit } from "@/components/confirm-submit";
import { ConnectionChip } from "@/components/connection-chip";
import { PageHeader } from "@/components/page-header";
import { ReconciliationChip } from "@/components/reconciliation-chip";
import { ScreenSkeleton } from "@/components/skeleton";
import { TransactionRow } from "@/components/transaction-row";
import { AccountForm, BalanceForm } from "../account-form";
import { arquivarConta, desfazerImportacao } from "../actions";

export const metadata: Metadata = { title: "Conta" };

export default function ContaPage({ params }: PageProps<"/bancos/[id]">) {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <Conta params={params} />
    </Suspense>
  );
}

async function Conta({ params }: { params: PageProps<"/bancos/[id]">["params"] }) {
  await requireUser();
  const id = idSchema.safeParse((await params).id);
  if (!id.success) notFound();
  const [detail, transactions, connection] = await Promise.all([
    accountDetail(id.data),
    recentTransactions(id.data),
    accountConnection(id.data),
  ]);
  if (!detail || detail.account.archived) notFound();

  const { account, reconciliation, balanceCents, batches } = detail;
  const isCard = account.type === "CREDIT_CARD";
  const isCash = account.type === "CASH";
  const today = todayISO();

  return (
    <>
      <BackButton fallback="/bancos" />
      <PageHeader title={account.name} subtitle={`${account.bank} · ${ACCOUNT_TYPE_LABEL[account.type]}`} />

      {isCash ? (
        <div className="rounded-3xl bg-nevoa p-5">
          <p className="text-lg font-extrabold">{plural(detail.transactionCount, "lançamento", "lançamentos")} em dinheiro</p>
          <p className="mt-1 text-base leading-relaxed text-texto-2">
            Saque conta como gasto em &ldquo;Saques&rdquo; no dia em que você tira o dinheiro. Cada gasto em dinheiro que você
            lança aqui sai de &ldquo;Saques&rdquo; e vai para a categoria certa: o mesmo dinheiro nunca conta duas vezes.
          </p>
        </div>
      ) : (
        <div className="rounded-3xl bg-nevoa p-5">
          <p className="text-base font-semibold text-texto-2">
            {isCard ? (balanceCents > 0 ? "Saldo a seu favor no cartão" : "Quanto você deve no cartão") : "Saldo pelo app"}
          </p>
          <p className="tabular mt-1 text-4xl font-extrabold tracking-tight">{formatBRL(isCard ? Math.abs(balanceCents) : balanceCents)}</p>
          <p className="mt-1 text-sm text-texto-2">{plural(detail.transactionCount, "movimentação", "movimentações")} nesta conta</p>
        </div>
      )}

      {reconciliation && (
        <section aria-labelledby="conferencia" className="mt-4 rounded-3xl bg-nevoa p-5">
          <h2 id="conferencia" className="text-lg font-extrabold">
            Conferência com o banco
          </h2>
          <div className="mt-2">
            <ReconciliationChip status={reconciliation.status} differenceCents={reconciliation.differenceCents} />
          </div>
          <Formula reconciliation={reconciliation} initialDate={account.initialBalanceDate} isCard={isCard} />
          <p className="mt-3 text-base leading-relaxed">{explain(reconciliation)}</p>
          {connection && !isCard ? (
            // Conta ligada ao Open Finance: o saldo do banco chega sozinho a cada atualização.
            <p className="mt-3 text-sm text-texto-2">O saldo do banco chega sozinho a cada atualização.</p>
          ) : (
            <div className="mt-5">
              <BalanceForm accountId={account.id} isCard={isCard} />
            </div>
          )}
        </section>
      )}

      <div className="mt-4">
        {connection ? (
          <Link href={`/bancos/conexao/${connection.id}`} className="block rounded-3xl border-2 border-linha p-4">
            <span className="flex items-center gap-3">
              <span className="min-w-0 flex-1">
                <span className="block text-base font-bold">Atualiza sozinha pelo Open Finance</span>
                <span className="block text-sm text-texto-2">{lastSyncText(connection.syncedAt, new Date())}</span>
              </span>
              <ChevronRight aria-hidden size={20} className="text-texto-2" />
            </span>
            {connection.situation.tone !== "ok" && (
              <span className="mt-3 block">
                <ConnectionChip situation={connection.situation} />
              </span>
            )}
          </Link>
        ) : isCash ? (
          <Link href="/novo" className="flex h-14 items-center justify-center gap-2 rounded-2xl bg-grafite text-lg font-bold text-white">
            <Plus aria-hidden size={22} />
            Lançar gasto em dinheiro
          </Link>
        ) : (
          <Link
            href={`/importar?conta=${account.id}`}
            className="flex h-14 items-center justify-center gap-2 rounded-2xl bg-grafite text-lg font-bold text-white"
          >
            <FileUp aria-hidden size={22} />
            Importar extrato desta conta
          </Link>
        )}
      </div>

      <section aria-labelledby="ultimas" className="mt-8">
        <h2 id="ultimas" className="text-lg font-extrabold">
          Últimas movimentações
        </h2>
        {transactions.length === 0 ? (
          <p className="mt-2 text-base text-texto-2">Nenhuma movimentação ainda.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {transactions.map((tx) => (
              <TransactionRow key={tx.id} tx={tx} />
            ))}
          </ul>
        )}
      </section>

      {batches.length > 0 && (
        <section aria-labelledby="importacoes" className="mt-8">
          <h2 id="importacoes" className="text-lg font-extrabold">
            Arquivos importados
          </h2>
          <p className="mt-1 text-sm text-texto-2">Importou o arquivo errado? Desfaça e as movimentações dele saem do app.</p>
          <ul className="mt-3 space-y-2">
            {batches.map((batch) => (
              <li key={batch.id} className="rounded-2xl bg-nevoa p-4">
                <p className="truncate text-base font-bold">{batch.fileName}</p>
                <p className="text-sm text-texto-2">
                  {plural(batch.importedCount, "movimentação", "movimentações")}
                  {batch.firstDate && batch.lastDate
                    ? `, de ${formatShortDate(batch.firstDate)} a ${formatShortDate(batch.lastDate)}`
                    : "."}
                </p>
                <p className="text-sm text-texto-2">Importado em {formatShortDate(todayISO(batch.createdAt))}</p>
                <form action={desfazerImportacao} className="mt-3">
                  <input type="hidden" name="id" value={batch.id} />
                  <ConfirmSubmit
                    label="Desfazer importação"
                    question={`Apagar as ${plural(batch.importedCount, "movimentação", "movimentações")} deste arquivo?`}
                    confirmLabel="Sim, desfazer"
                    icon={<Undo2 aria-hidden size={20} />}
                  />
                </form>
              </li>
            ))}
          </ul>
        </section>
      )}

      <details className="mt-8 rounded-3xl border-2 border-linha p-5">
        <summary className="cursor-pointer text-lg font-extrabold">Editar conta</summary>
        <div className="mt-5">
          <AccountForm
            today={today}
            account={{
              id: account.id,
              name: account.name,
              bank: account.bank,
              type: account.type,
              initialBalanceCents: account.initialBalanceCents,
              initialBalanceDate: account.initialBalanceDate,
            }}
          />
        </div>
      </details>

      <form action={arquivarConta} className="mt-4">
        <input type="hidden" name="id" value={account.id} />
        <ConfirmSubmit
          label="Arquivar conta"
          question="Arquivar esta conta? Ela some das listas, mas as movimentações continuam valendo nos totais."
          confirmLabel="Arquivar"
          icon={<Archive aria-hidden size={20} />}
        />
      </form>
    </>
  );
}

/** A conta da conferência, linha a linha. No cartão, fala em dívida, que é como a fatura mostra. */
function Formula({ reconciliation: r, initialDate, isCard }: { reconciliation: Reconciliation; initialDate: string; isCard: boolean }) {
  const rows = isCard
    ? [
        { label: `Devia no início (${formatShortDate(initialDate)})`, value: -r.initialCents },
        { label: "+ Compras e tarifas", value: r.outflowCents },
        { label: "− Pagamentos e estornos", value: r.inflowCents },
        { label: r.asOf ? `= Deve em ${formatShortDate(r.asOf)}, pelo app` : "= Deve hoje, pelo app", value: -r.computedCents, strong: true },
      ]
    : [
        { label: `Saldo inicial (${formatShortDate(initialDate)})`, value: r.initialCents },
        { label: "+ Entradas", value: r.inflowCents },
        { label: "− Saídas", value: r.outflowCents },
        { label: r.asOf ? `= Saldo em ${formatShortDate(r.asOf)}, pelo app` : "= Saldo hoje, pelo app", value: r.computedCents, strong: true },
      ];
  const reported = r.reportedCents === null ? null : isCard ? -r.reportedCents : r.reportedCents;

  return (
    <dl className="mt-4 space-y-2 text-base">
      {rows.map((row) => (
        <div key={row.label} className={`flex justify-between gap-3 ${row.strong ? "border-t border-linha pt-2 font-extrabold" : ""}`}>
          <dt>{row.label}</dt>
          <dd className="tabular">{formatBRL(row.value)}</dd>
        </div>
      ))}
      <div className="flex justify-between gap-3 font-extrabold">
        <dt>{isCard ? "O cartão mostra" : "O banco mostra"}</dt>
        <dd className="tabular">{reported === null ? "não informado" : formatBRL(reported)}</dd>
      </div>
    </dl>
  );
}

function explain(r: Reconciliation): string {
  if (r.status === "confere") return "Tudo certo: as contas batem com o banco.";
  if (r.status === "sem-saldo") return "Para conferir, informe abaixo o saldo que aparece hoje no app do banco.";
  return `Diferença de ${formatBRL(Math.abs(r.differenceCents))}. Pode faltar importar algum período, ter algo repetido ou o saldo inicial estar diferente (dá para corrigir em "Editar conta").`;
}
