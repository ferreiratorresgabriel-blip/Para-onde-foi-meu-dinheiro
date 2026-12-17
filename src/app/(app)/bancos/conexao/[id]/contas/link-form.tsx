"use client";

import { useActionState } from "react";
import type { AccountType } from "@/generated/prisma/enums";
import { formatBRL } from "@/lib/dinheiro";
import { AccountIcon } from "@/components/account-icon";
import { ErrorNote, Select, SubmitButton } from "@/components/form-parts";
import { vincularContas, type LinkState } from "../../actions";

type RemoteAccount = {
  externalId: string;
  name: string;
  type: "CHECKING" | "SAVINGS" | "CREDIT_CARD";
  balanceCents: number | null;
  choice: "nova" | "ignorar" | number;
};

type LocalAccount = { id: number; name: string; bank: string; type: AccountType };

const TYPE_LABEL: Record<RemoteAccount["type"], string> = {
  CHECKING: "Conta corrente",
  SAVINGS: "Poupança",
  CREDIT_CARD: "Cartão de crédito",
};

/** Conta de banco junta com conta de banco; cartão, com cartão. */
function compatible(remote: RemoteAccount["type"], local: AccountType) {
  return remote === "CREDIT_CARD" ? local === "CREDIT_CARD" : local === "CHECKING" || local === "SAVINGS";
}

/** Para cada conta do banco: criar uma nova no app, juntar com uma que já existe ou não acompanhar. */
export function LinkForm({
  connectionId,
  institution,
  accounts,
  localAccounts,
}: {
  connectionId: number;
  institution: string;
  accounts: RemoteAccount[];
  localAccounts: LocalAccount[];
}) {
  const [state, action] = useActionState<LinkState, FormData>(vincularContas, undefined);

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="id" value={connectionId} />
      <ul className="space-y-3">
        {accounts.map((account) => {
          const options = localAccounts.filter((local) => compatible(account.type, local.type));
          const fieldId = `conta-${account.externalId}`;
          return (
            <li key={account.externalId} className="rounded-3xl bg-nevoa p-4">
              <div className="flex items-center gap-3">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-white">
                  <AccountIcon type={account.type} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-base font-bold">{account.name}</span>
                  <span className="block text-sm text-texto-2">{TYPE_LABEL[account.type]}</span>
                </span>
                {account.balanceCents !== null && (
                  <span className="text-right">
                    <span className="block text-xs font-semibold text-texto-2">Saldo hoje</span>
                    <span className="tabular block text-base font-extrabold">{formatBRL(account.balanceCents)}</span>
                  </span>
                )}
              </div>
              <label htmlFor={fieldId} className="mt-4 block text-sm font-bold">
                No app
              </label>
              <div className="mt-1">
                <Select id={fieldId} name={`conta:${account.externalId}`} defaultValue={String(account.choice)} onCard>
                  <option value="nova">Criar conta nova</option>
                  {options.map((local) => (
                    <option key={local.id} value={local.id}>
                      Juntar com {local.name} ({local.bank})
                    </option>
                  ))}
                  <option value="ignorar">Não acompanhar</option>
                </Select>
              </div>
            </li>
          );
        })}
      </ul>
      <p className="text-base leading-relaxed text-texto-2">
        Já importava extratos de uma dessas contas? Escolha &ldquo;Juntar com&rdquo; a conta que já existe: o que você já
        tinha não entra de novo. Na primeira vez, o app traz até 12 meses de movimentações do {institution}.
      </p>
      <ErrorNote message={state?.error} />
      <SubmitButton pendingLabel="Trazendo as movimentações…">Concluir</SubmitButton>
    </form>
  );
}
