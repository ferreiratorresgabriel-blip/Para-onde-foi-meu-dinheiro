"use client";

import { useActionState } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import type { BillGroup, ListBill } from "@/lib/contas/lista";
import { BILL_STATUS_STYLE } from "@/lib/cores";
import { formatBRL } from "@/lib/dinheiro";
import { BILL_STATUS_ICONS } from "@/components/badges";
import { Snackbar } from "@/components/snackbar";
import { desfazerPagamento, marcarComoPaga } from "./actions";

/** Lista das contas por dia, com "Marcar como paga" em cada uma e "Desfazer" no aviso. */
export function BillList({ groups }: { groups: BillGroup[] }) {
  const [state, payAction, paying] = useActionState(marcarComoPaga, undefined);
  const [undoState, undoAction, undoing] = useActionState(desfazerPagamento, undefined);
  const undone = state?.ok && undoState && "undoneId" in undoState && undoState.undoneId === state.id;

  return (
    <>
      {groups.map((group) => (
        <section key={group.key} id={group.anchor} aria-labelledby={`grupo-${group.key}`} className="mt-6 scroll-mt-6">
          <div className="flex items-baseline justify-between gap-3">
            <h3 id={`grupo-${group.key}`} className="text-base font-bold text-texto-2">
              {group.title}
            </h3>
            {group.openCents > 0 && group.items.length > 1 && (
              <span className="tabular text-sm font-bold text-texto-2">{formatBRL(group.openCents)}</span>
            )}
          </div>
          <ul className="mt-2 space-y-2">
            {group.items.map((item) => (
              <BillRow key={item.id} item={item} payAction={payAction} disabled={paying} />
            ))}
          </ul>
        </section>
      ))}

      {state && !state.ok && <Snackbar key={state.at}>{state.error}</Snackbar>}
      {state?.ok && (
        <Snackbar
          key={state.at}
          action={
            state.canUndo &&
            !undone && (
              <form action={undoAction}>
                <input type="hidden" name="id" value={state.id} />
                <button type="submit" disabled={undoing} className="h-11 rounded-xl px-3 text-base font-bold underline underline-offset-4">
                  Desfazer
                </button>
              </form>
            )
          }
        >
          {undone ? "Pronto, a conta voltou a ficar em aberto." : undoState && "error" in undoState ? undoState.error : state.message}
        </Snackbar>
      )}
    </>
  );
}

function BillRow({ item, payAction, disabled }: { item: ListBill; payAction: (formData: FormData) => void; disabled: boolean }) {
  const style = BILL_STATUS_STYLE[item.status];
  const Icon = BILL_STATUS_ICONS[item.status];
  return (
    <li className="rounded-3xl bg-nevoa p-4">
      <Link href={`/contas/${item.id}`} className="flex items-start gap-3">
        <span className={`flex size-10 shrink-0 items-center justify-center rounded-full ${style.soft} ${style.text}`} aria-hidden>
          <Icon size={20} strokeWidth={2.4} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block break-words text-base font-bold leading-snug">{item.name}</span>
          <span className={`block text-sm font-bold ${style.text}`}>
            <span className="sr-only">{style.label}: </span>
            {item.dueText}
          </span>
          {item.details && <span className="block text-sm text-texto-2">{item.details}</span>}
        </span>
        <span className="tabular shrink-0 text-base font-extrabold">{formatBRL(item.amountCents)}</span>
      </Link>
      {item.status !== "paga" && (
        <form action={payAction} className="mt-3">
          <input type="hidden" name="id" value={item.id} />
          <button
            type="submit"
            disabled={disabled}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-2xl bg-white text-base font-bold transition active:scale-[0.99] disabled:opacity-60"
          >
            <Check aria-hidden size={20} strokeWidth={2.6} />
            Marcar como paga
            <span className="sr-only">: {item.name}</span>
          </button>
        </form>
      )}
    </li>
  );
}
