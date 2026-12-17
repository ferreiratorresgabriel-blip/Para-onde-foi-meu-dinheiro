"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { ArrowLeftRight } from "lucide-react";
import { DoneNote, ErrorNote } from "@/components/form-parts";
import { CategoryIcon } from "@/components/icons";
import { corrigir } from "../actions";

export type PickerCategory = { slug: string; name: string; icon: string };
export type PickerGroup = { title: string; hint?: string; categories: PickerCategory[] };

/** Grade de categorias: tocar já salva, trava esta movimentação e ensina o app. */
export function CategoryPicker({
  id,
  current,
  isTransfer,
  groups,
  income,
}: {
  id: number;
  current: string | null;
  isTransfer: boolean;
  groups: PickerGroup[];
  income: boolean;
}) {
  const [state, formAction] = useActionState(corrigir, undefined);
  return (
    <form action={formAction} className="space-y-5">
      <input type="hidden" name="id" value={id} />
      {groups.map((group) => (
        <fieldset key={group.title}>
          <legend className="text-base font-bold">{group.title}</legend>
          {group.hint && <p className="text-sm text-texto-2">{group.hint}</p>}
          <div className="mt-2 grid grid-cols-3 gap-2">
            {group.categories.map((category) => (
              <Choice key={category.slug} category={category} selected={!isTransfer && current === category.slug} income={income} />
            ))}
          </div>
        </fieldset>
      ))}
      <TransferChoice selected={isTransfer} />
      {state?.ok && <DoneNote>{state.message}</DoneNote>}
      <ErrorNote message={state && !state.ok ? state.error : null} />
    </form>
  );
}

function Choice({ category, selected, income }: { category: PickerCategory; selected: boolean; income: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      name="escolha"
      value={category.slug}
      aria-pressed={selected}
      disabled={pending}
      className={`flex min-h-24 flex-col items-center justify-center gap-2 rounded-2xl px-1 py-3 text-center text-sm font-bold leading-tight transition active:scale-95 disabled:opacity-60 ${selected ? "bg-grafite text-white" : "bg-nevoa"}`}
    >
      <span
        className={`flex size-11 items-center justify-center rounded-full ${selected ? "bg-white/15" : "bg-white"} ${income && !selected ? "text-ganho-tinta" : ""}`}
      >
        <CategoryIcon name={category.icon} />
      </span>
      {category.name}
    </button>
  );
}

function TransferChoice({ selected }: { selected: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      name="escolha"
      value="transferencia"
      aria-pressed={selected}
      disabled={pending}
      className={`flex min-h-14 w-full items-center gap-3 rounded-2xl px-4 py-3 text-left transition active:scale-[0.99] disabled:opacity-60 ${selected ? "bg-grafite text-white" : "bg-nevoa"}`}
    >
      <ArrowLeftRight aria-hidden size={22} className="shrink-0" />
      <span>
        <span className="block text-base font-bold">Transferência entre minhas contas</span>
        <span className={`block text-sm ${selected ? "text-white/80" : "text-texto-2"}`}>
          Dinheiro que só mudou de lugar: não conta como gasto nem ganho
        </span>
      </span>
    </button>
  );
}
