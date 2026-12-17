"use client";

import { useActionState, useState } from "react";
import type { AccountType } from "@/generated/prisma/enums";
import { formatPlainBRL } from "@/lib/dinheiro";
import { DoneNote, ErrorNote, Field, inputClass, inputOnCardClass, SubmitButton } from "@/components/form-parts";
import { criarConta, editarConta, informarSaldo } from "./actions";

const TYPES: { value: AccountType; label: string }[] = [
  { value: "CHECKING", label: "Conta corrente" },
  { value: "CREDIT_CARD", label: "Cartão de crédito" },
  { value: "SAVINGS", label: "Poupança" },
  { value: "INVESTMENT", label: "Investimentos" },
  { value: "CASH", label: "Dinheiro" },
];

export type EditableAccount = {
  id: number;
  name: string;
  bank: string;
  type: AccountType;
  initialBalanceCents: number;
  initialBalanceDate: string;
};

/** Criar ou editar uma conta. No cartão, o saldo é quanto você devia (digitado positivo). */
export function AccountForm({ account, today }: { account?: EditableAccount; today: string }) {
  const [state, formAction] = useActionState(account ? editarConta : criarConta, undefined);
  const [type, setType] = useState<AccountType>(account?.type ?? "CHECKING");
  const isCard = type === "CREDIT_CARD";
  const initial = account
    ? formatPlainBRL(account.type === "CREDIT_CARD" ? Math.abs(account.initialBalanceCents) : account.initialBalanceCents)
    : "";

  return (
    <form action={formAction} className="space-y-5">
      {account && <input type="hidden" name="id" value={account.id} />}
      <Field label="Nome">
        <input name="nome" required maxLength={60} defaultValue={state?.fields?.nome ?? account?.name} placeholder="Ex.: Nubank, cartão Itaú" className={inputClass} />
      </Field>
      <Field label="Banco">
        <input name="banco" required maxLength={60} defaultValue={state?.fields?.banco ?? account?.bank} placeholder="Ex.: Nubank" className={inputClass} />
      </Field>
      <fieldset>
        <legend className="text-base font-bold">Tipo</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {TYPES.map((option) => (
            <label key={option.value} className="cursor-pointer">
              <input
                type="radio"
                name="tipo"
                value={option.value}
                checked={type === option.value}
                onChange={() => setType(option.value)}
                className="peer sr-only"
              />
              <span className="flex h-11 items-center rounded-full bg-nevoa px-4 text-base font-bold peer-checked:bg-grafite peer-checked:text-white peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-grafite">
                {option.label}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {type === "CASH" ? (
        // Dinheiro vivo não tem saldo para conferir: os saques já contam como gasto.
        <input type="hidden" name="dataSaldoInicial" value={account?.initialBalanceDate ?? today} />
      ) : (
        <>
          <Field
            label={isCard ? "Quanto você devia no cartão nessa data" : "Saldo nessa data"}
            hint="Se não souber, deixe em branco: na primeira importação o app calcula pelo extrato."
          >
            <input name="saldoInicial" inputMode="decimal" defaultValue={state?.fields?.saldoInicial ?? initial} placeholder="0,00" className={`${inputClass} tabular`} />
          </Field>
          <Field label="A partir de quando" hint="O que aconteceu antes desta data não entra no saldo.">
            <input
              name="dataSaldoInicial"
              type="date"
              required
              max={today}
              defaultValue={state?.fields?.dataSaldoInicial ?? account?.initialBalanceDate ?? today}
              className={inputClass}
            />
          </Field>
        </>
      )}
      <ErrorNote message={state?.error} />
      {state?.ok && <DoneNote>Conta salva.</DoneNote>}
      <SubmitButton>{account ? "Salvar mudanças" : "Criar conta"}</SubmitButton>
    </form>
  );
}

/** Saldo de hoje no app do banco, para conferir com o app. */
export function BalanceForm({ accountId, isCard }: { accountId: number; isCard: boolean }) {
  const [state, formAction] = useActionState(informarSaldo, undefined);
  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="id" value={accountId} />
      <Field
        label={isCard ? "Quanto você deve hoje no cartão" : "Saldo de hoje no app do banco"}
        hint={isCard ? "O total em aberto que o app do cartão mostra." : "Abra o app do banco e copie o saldo atual."}
      >
        <input
          name="saldo"
          required
          inputMode="decimal"
          placeholder="0,00"
          defaultValue={state?.fields?.saldo}
          className={`${inputOnCardClass} tabular`}
        />
      </Field>
      <ErrorNote message={state?.error} />
      {state?.ok && <DoneNote>Saldo anotado. A conferência acima já usa ele.</DoneNote>}
      <SubmitButton variant="onCard">Conferir com este saldo</SubmitButton>
    </form>
  );
}
