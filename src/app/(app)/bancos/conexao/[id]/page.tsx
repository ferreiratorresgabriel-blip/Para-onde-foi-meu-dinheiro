import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ChevronRight, ListChecks, Unplug } from "lucide-react";
import { requireUser } from "@/lib/auth/dal";
import { bankSyncIntervalHours, pluggySandbox } from "@/lib/config";
import { lastSyncText } from "@/lib/openfinance/mapear";
import { ACCOUNT_TYPE_LABEL } from "@/lib/servicos/bancos";
import { connectionDetail, openFinanceEnabled } from "@/lib/servicos/openfinance";
import { plural } from "@/lib/texto";
import { idSchema } from "@/lib/validacao";
import { AccountIcon } from "@/components/account-icon";
import { AutoRefresh } from "@/components/auto-refresh";
import { BackButton } from "@/components/back-button";
import { ConfirmSubmit } from "@/components/confirm-submit";
import { ConnectionChip } from "@/components/connection-chip";
import { PageHeader } from "@/components/page-header";
import { ScreenSkeleton } from "@/components/skeleton";
import { UrlNotice } from "@/components/url-notice";
import { desconectarBanco } from "../actions";
import { ConnectButton } from "../connect-button";
import { RefreshForm } from "./refresh-form";

export const metadata: Metadata = { title: "Banco conectado" };

export default function ConexaoPage({ params, searchParams }: PageProps<"/bancos/conexao/[id]">) {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <Conexao params={params} searchParams={searchParams} />
    </Suspense>
  );
}

function noticeFrom(query: Record<string, string | string[] | undefined>): string | null {
  if (query.aviso === "reconectado") return "Conexão renovada. As movimentações novas chegam em alguns minutos.";
  if (typeof query.novas === "string" && /^\d{1,6}$/.test(query.novas)) {
    const count = Number(query.novas);
    const what =
      count === 0 ? "Banco conectado." : `Banco conectado: ${plural(count, "movimentação trazida", "movimentações trazidas")}.`;
    return query.atualizando ? `${what} O banco ainda está mandando dados; o resto chega sozinho.` : what;
  }
  return null;
}

async function Conexao({
  params,
  searchParams,
}: {
  params: PageProps<"/bancos/conexao/[id]">["params"];
  searchParams: PageProps<"/bancos/conexao/[id]">["searchParams"];
}) {
  await requireUser();
  const id = idSchema.safeParse((await params).id);
  if (!id.success) notFound();
  const [view, query] = await Promise.all([connectionDetail(id.data), searchParams]);
  if (!view) notFound();
  if (!view.accountsLinked) redirect(`/bancos/conexao/${view.id}/contas`);

  const now = new Date();
  const { situation } = view;
  const enabled = openFinanceEnabled();
  const notice = noticeFrom(query);

  return (
    <>
      <BackButton fallback="/bancos" />
      <PageHeader title={view.institution} subtitle="Banco conectado" />

      <div className="rounded-3xl bg-nevoa p-5">
        <ConnectionChip situation={situation} />
        {situation.tone !== "ok" && <p className="mt-3 text-lg font-semibold leading-snug">{situation.text}</p>}
        <p className="mt-3 text-base text-texto-2">
          {lastSyncText(view.syncedAt, now)}
          {view.syncedAt && view.lastNewCount > 0
            ? `, com ${plural(view.lastNewCount, "movimentação nova", "movimentações novas")}.`
            : "."}
        </p>
        <p className="mt-1 text-base text-texto-2">
          {enabled
            ? `O app busca dados novos sozinho a cada ${plural(bankSyncIntervalHours(), "hora", "horas")}.`
            : "Parado: as chaves da Pluggy saíram do .env."}
        </p>
      </div>

      {enabled && (
        <div className="mt-4 space-y-3">
          {situation.needsReconnect && (
            <ConnectButton
              label="Reconectar"
              includeSandbox={pluggySandbox()}
              connection={{ id: view.id, itemId: view.itemId }}
              secondary={!situation.blocked}
            />
          )}
          {!situation.blocked && <RefreshForm id={view.id} />}
        </div>
      )}
      {situation.tone === "atualizando" && <AutoRefresh seconds={10} times={30} />}

      <section aria-labelledby="contas-conectadas" className="mt-8">
        <h2 id="contas-conectadas" className="text-lg font-extrabold">
          Contas que se atualizam sozinhas
        </h2>
        {view.accounts.length === 0 ? (
          <p className="mt-2 text-base text-texto-2">Nenhuma conta deste banco está sendo acompanhada.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {view.accounts.map((account) => (
              <li key={account.id}>
                <Link href={`/bancos/${account.id}`} className="flex items-center gap-3 rounded-2xl bg-nevoa p-4">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-white">
                    <AccountIcon type={account.type} size={20} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-base font-bold">{account.name}</span>
                    <span className="block text-sm text-texto-2">{ACCOUNT_TYPE_LABEL[account.type]}</span>
                  </span>
                  <ChevronRight aria-hidden size={20} className="text-texto-2" />
                </Link>
              </li>
            ))}
          </ul>
        )}
        {enabled && (
          <Link
            href={`/bancos/conexao/${view.id}/contas`}
            className="mt-3 flex h-12 items-center gap-2 rounded-2xl bg-nevoa px-4 text-base font-bold"
          >
            <ListChecks aria-hidden size={20} />
            Escolher contas
          </Link>
        )}
      </section>

      <section aria-labelledby="desconectar" className="mt-8">
        <h2 id="desconectar" className="text-lg font-extrabold">
          Desconectar
        </h2>
        <p className="mt-1 text-base leading-relaxed text-texto-2">
          O app para de buscar dados e a autorização no banco é cancelada. As movimentações que já vieram continuam no
          app.
        </p>
        {query.erro === "desconectar" && (
          <p role="alert" className="mt-2 text-base font-semibold">
            Não consegui falar com a Pluggy para cancelar a autorização. Tente de novo em alguns minutos.
          </p>
        )}
        <form action={desconectarBanco} className="mt-3">
          <input type="hidden" name="id" value={view.id} />
          <ConfirmSubmit
            label="Desconectar banco"
            question={`Desconectar ${view.institution}?`}
            confirmLabel="Sim, desconectar"
            icon={<Unplug aria-hidden size={20} />}
          />
        </form>
      </section>

      {notice && <UrlNotice message={notice} path={`/bancos/conexao/${view.id}`} />}
    </>
  );
}
