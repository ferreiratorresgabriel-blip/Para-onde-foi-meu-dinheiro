"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import Link from "next/link";
import { ArrowLeftRight, Shapes } from "lucide-react";
import { formatShortDate } from "@/lib/datas";
import { formatBRL } from "@/lib/dinheiro";
import { ErrorNote } from "@/components/form-parts";
import { CategoryIcon } from "@/components/icons";
import { Snackbar } from "@/components/snackbar";
import { corrigir } from "../transacao/actions";

export type OrganizeItem = {
  id: number;
  date: string;
  description: string;
  amountCents: number;
  meta: string;
  suggestions: { slug: string; name: string; icon: string }[];
};

const chip =
  "flex h-11 items-center gap-1.5 rounded-full bg-white px-3.5 text-base font-bold transition active:scale-95 disabled:opacity-50";

/** Lista do que está sem categoria: um toque numa sugestão resolve e ensina o app. */
export function OrganizeList({ items }: { items: OrganizeItem[] }) {
  const [state, formAction] = useActionState(corrigir, undefined);
  return (
    <>
      <ErrorNote message={state && !state.ok ? state.error : null} />
      <ul className="mt-3 space-y-3">
        {items.map((item) => (
          <li key={item.id} className="rounded-3xl bg-nevoa p-4">
            <div className="flex items-start gap-3">
              <span className="min-w-0 flex-1">
                <span className="block break-words text-base font-bold">{item.description}</span>
                <span className="block text-sm text-texto-2">
                  {formatShortDate(item.date)} · {item.meta}
                </span>
              </span>
              <span className={`tabular shrink-0 text-base font-extrabold ${item.amountCents > 0 ? "text-ganho-tinta" : ""}`}>
                {item.amountCents > 0 ? "+ " : ""}
                {formatBRL(Math.abs(item.amountCents))}
              </span>
            </div>
            <form action={formAction} className="mt-3">
              <input type="hidden" name="id" value={item.id} />
              <Choices item={item} />
            </form>
          </li>
        ))}
      </ul>
      {state?.ok && <Snackbar key={state.at}>{state.message}</Snackbar>}
    </>
  );
}

function Choices({ item }: { item: OrganizeItem }) {
  const { pending } = useFormStatus();
  return (
    <div role="group" aria-label={`Categoria de ${item.description}`} className="flex flex-wrap gap-2">
      {item.suggestions.map((category) => (
        <button key={category.slug} type="submit" name="escolha" value={category.slug} disabled={pending} className={chip}>
          <CategoryIcon name={category.icon} size={18} />
          {category.name}
        </button>
      ))}
      <button type="submit" name="escolha" value="transferencia" disabled={pending} className={chip}>
        <ArrowLeftRight aria-hidden size={18} />
        Entre minhas contas
      </button>
      <Link href={`/transacao/${item.id}`} className={`${chip} text-texto-2`}>
        <Shapes aria-hidden size={18} />
        Outra
      </Link>
    </div>
  );
}
