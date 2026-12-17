"use client";

import { useActionState } from "react";
import { Repeat } from "lucide-react";
import { formatBRL } from "@/lib/dinheiro";
import { Snackbar } from "@/components/snackbar";
import { aceitarSugestao, descartarSugestao } from "./actions";

export type SuggestionItem = { key: string; name: string; amountCents: number; typicalDay: number; months: number };

/** "Parece conta fixa": pagamentos que se repetem todo mês. Um toque cadastra ou descarta. */
export function SuggestionList({ items }: { items: SuggestionItem[] }) {
  const [acceptState, acceptAction, accepting] = useActionState(aceitarSugestao, undefined);
  const [dismissState, dismissAction, dismissing] = useActionState(descartarSugestao, undefined);
  const busy = accepting || dismissing;
  const latest = [acceptState, dismissState].filter((state) => state !== undefined).sort((a, b) => b.at - a.at)[0];

  return (
    <section aria-labelledby="sugestoes" className="mt-10">
      <h2 id="sugestoes" className="text-xl font-extrabold">
        Parece conta fixa
      </h2>
      <p className="mt-1 text-base text-texto-2">
        Estes pagamentos aparecem todo mês no extrato. Cadastre para eu lembrar você antes de vencer.
      </p>
      <ul className="mt-3 space-y-3">
        {items.map((item) => (
          <li key={item.key} className="rounded-3xl bg-nevoa p-4">
            <div className="flex items-start gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-white" aria-hidden>
                <Repeat size={20} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block break-words text-base font-bold">{item.name}</span>
                <span className="block text-sm text-texto-2">
                  Apareceu em {item.months} meses, sempre perto do dia {item.typicalDay}.
                </span>
              </span>
              <span className="tabular shrink-0 text-base font-extrabold">{formatBRL(item.amountCents)}</span>
            </div>
            <div className="mt-3 flex gap-2">
              <form action={acceptAction} className="flex-1">
                <input type="hidden" name="chave" value={item.key} />
                <button type="submit" disabled={busy} className="h-11 w-full rounded-2xl bg-grafite text-base font-bold text-white disabled:opacity-60">
                  Cadastrar
                </button>
              </form>
              <form action={dismissAction}>
                <input type="hidden" name="chave" value={item.key} />
                <button type="submit" disabled={busy} className="h-11 rounded-2xl bg-white px-4 text-base font-bold disabled:opacity-60">
                  Não é conta
                </button>
              </form>
            </div>
          </li>
        ))}
      </ul>
      {latest && <Snackbar key={latest.at}>{latest.ok ? latest.message : latest.error}</Snackbar>}
    </section>
  );
}
