import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { pluggySandbox } from "@/lib/config";
import { lastSyncText } from "@/lib/openfinance/mapear";
import { openFinanceOverview } from "@/lib/servicos/openfinance";
import { plural } from "@/lib/texto";
import { ConnectionChip } from "@/components/connection-chip";
import { ConnectButton } from "./conexao/connect-button";

/** Bancos conectados pelo Open Finance: o app traz as movimentações sozinho. */
export async function OpenFinanceSection() {
  const { enabled, intervalHours, connections } = await openFinanceOverview();
  const now = new Date();
  const every = plural(intervalHours, "hora", "horas");

  if (!enabled && connections.length === 0) {
    return (
      <section aria-labelledby="open-finance" className="mb-8 rounded-3xl border-2 border-linha p-5">
        <h2 id="open-finance" className="text-lg font-extrabold">
          Conectar seus bancos
        </h2>
        <p className="mt-1 text-base leading-relaxed text-texto-2">
          Pelo Open Finance, o app traz as movimentações sozinho a cada {every}, sem você importar extrato. Para ligar,
          coloque as chaves da Pluggy no arquivo .env (o README mostra o passo a passo).
        </p>
      </section>
    );
  }

  return (
    <section aria-labelledby="open-finance" className="mb-8">
      <h2 id="open-finance" className="text-lg font-extrabold">
        Bancos conectados
      </h2>
      <p className="mt-1 text-base leading-relaxed text-texto-2">
        {connections.length === 0
          ? `Conecte seu banco e o app traz as movimentações sozinho a cada ${every}. Você autoriza no app do banco: sua senha nunca passa por aqui.`
          : `O app busca dados novos sozinho a cada ${every}.`}
      </p>

      {connections.length > 0 && (
        <ul className="mt-3 space-y-3">
          {connections.map((connection) => (
            <li key={connection.id}>
              <Link
                href={connection.accountsLinked ? `/bancos/conexao/${connection.id}` : `/bancos/conexao/${connection.id}/contas`}
                className="block rounded-3xl bg-nevoa p-4"
              >
                <span className="flex items-center gap-3">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-base font-bold">{connection.institution}</span>
                    <span className="block truncate text-sm text-texto-2">
                      {connection.accounts.length > 0
                        ? connection.accounts.map((account) => account.name).join(", ")
                        : "Nenhuma conta acompanhada"}
                    </span>
                  </span>
                  <ChevronRight aria-hidden size={20} className="text-texto-2" />
                </span>
                <span className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
                  <ConnectionChip situation={connection.situation} linked={connection.accountsLinked} />
                  {connection.accountsLinked && (
                    <span className="text-sm text-texto-2">{lastSyncText(connection.syncedAt, now)}</span>
                  )}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-3">
        {enabled ? (
          <ConnectButton
            label={connections.length > 0 ? "Conectar outro banco" : "Conectar banco"}
            includeSandbox={pluggySandbox()}
            secondary={connections.length > 0}
          />
        ) : (
          <p className="text-base font-semibold">As chaves da Pluggy saíram do .env: as conexões estão paradas.</p>
        )}
      </div>
    </section>
  );
}
