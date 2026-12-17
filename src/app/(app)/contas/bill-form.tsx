"use client";

import { useActionState, useState } from "react";
import { formatPlainBRL } from "@/lib/dinheiro";
import { DoneNote, ErrorNote, Field, inputClass, Select, SubmitButton, Toggle } from "@/components/form-parts";
import { criarContaAPagar, editarContaAPagar } from "./actions";

export type EditableBill = {
  id: number;
  name: string;
  amountCents: number;
  dueDate: string;
  recurring: boolean;
  notify: boolean;
  remindDaysBefore: number;
  isCardBill: boolean;
};

const REMIND_OPTIONS: { value: string; label: string }[] = [
  { value: "0", label: "Só no dia" },
  { value: "1", label: "1 dia antes" },
  { value: "2", label: "2 dias antes" },
  { value: "3", label: "3 dias antes" },
  { value: "5", label: "5 dias antes" },
  { value: "7", label: "7 dias antes" },
  { value: "nao", label: "Não avisar" },
];

/** Nome que parece fatura de cartão ("Fatura Nubank", "Cartão Itaú"). */
function looksLikeCardBill(name: string): boolean {
  return /fatura|cart[aã]o/i.test(name);
}

/**
 * Cadastro rápido e edição de uma conta a pagar: nome, valor, vencimento, se repete
 * todo mês e quando avisar. Na edição, o aviso e o "é fatura" aparecem do mesmo jeito.
 */
export function BillForm({ bill, defaultRemindDays }: { bill?: EditableBill; defaultRemindDays: number }) {
  const [state, formAction] = useActionState(bill ? editarContaAPagar : criarContaAPagar, undefined);
  const fields = state?.fields;
  const [cardBill, setCardBill] = useState(fields ? fields.fatura === "on" : (bill?.isCardBill ?? false));
  const [cardTouched, setCardTouched] = useState(Boolean(bill));

  const remindDefault = bill ? (bill.notify ? String(bill.remindDaysBefore) : "nao") : String(defaultRemindDays);
  const options = REMIND_OPTIONS.some((option) => option.value === remindDefault)
    ? REMIND_OPTIONS
    : [{ value: remindDefault, label: `${remindDefault} dias antes` }, ...REMIND_OPTIONS];

  return (
    <form action={formAction} className="space-y-5">
      {bill && <input type="hidden" name="id" value={bill.id} />}
      <Field label="Nome">
        <input
          name="nome"
          required
          maxLength={60}
          autoComplete="off"
          defaultValue={fields?.nome ?? bill?.name}
          placeholder="Ex.: Luz, aluguel, internet"
          onChange={(event) => {
            if (!cardTouched) setCardBill(looksLikeCardBill(event.target.value));
          }}
          className={inputClass}
        />
      </Field>
      <Field label="Valor">
          <input
            name="valor"
            required
            inputMode="decimal"
            autoComplete="off"
            defaultValue={fields?.valor ?? (bill ? formatPlainBRL(bill.amountCents) : "")}
            placeholder="0,00"
            className={`${inputClass} tabular`}
          />
      </Field>
      <Field label="Vence em">
        <input name="vencimento" type="date" required defaultValue={fields?.vencimento ?? bill?.dueDate} className={inputClass} />
      </Field>
      <Toggle
        name="repete"
        label="Repete todo mês"
        hint="Quando você pagar, a do mês seguinte já entra na lista."
        defaultChecked={fields ? fields.repete === "on" : (bill?.recurring ?? true)}
      />
      <Field label="Me avisar">
        {/* A chave recria a lista depois de um erro: o React não devolve o valor escolhido a um <select>. */}
        <Select key={fields?.avisar ?? "inicial"} name="avisar" defaultValue={fields?.avisar ?? remindDefault}>
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </Select>
      </Field>
      <Toggle
        name="fatura"
        label="É a fatura de um cartão"
        hint="As compras do cartão já contam nos gastos. Marcando aqui, a fatura não conta duas vezes."
        checked={cardBill}
        onChange={(checked) => {
          setCardBill(checked);
          setCardTouched(true);
        }}
      />
      <ErrorNote message={state?.error} />
      {state?.ok && <DoneNote>Mudanças salvas.</DoneNote>}
      <SubmitButton>{bill ? "Salvar mudanças" : "Salvar conta"}</SubmitButton>
    </form>
  );
}
