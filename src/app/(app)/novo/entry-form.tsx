"use client";

import { useActionState, useRef, useState } from "react";
import { CalendarDays } from "lucide-react";
import { addDays, formatShortDate } from "@/lib/datas";
import { formatBRL } from "@/lib/dinheiro";
import { ErrorNote, inputOnCardClass } from "@/components/form-parts";
import { CategoryIcon } from "@/components/icons";
import { Snackbar } from "@/components/snackbar";
import { desfazerLancamento, lancar, type EntryState } from "./actions";

export type EntryCategory = { slug: string; name: string; icon: string };

const MAX_DIGITS = 9; // até R$ 9.999.999,99

/**
 * Lançamento em dinheiro: digita o valor e toca na categoria, que já salva.
 * O valor funciona como caixa eletrônico: os números entram pela direita (2550 = R$ 25,50).
 */
export function EntryForm({ today, expense, income }: { today: string; expense: EntryCategory[]; income: EntryCategory[] }) {
  const [kind, setKind] = useState<"gasto" | "ganho">("gasto");
  const [digits, setDigits] = useState("");
  const [date, setDate] = useState(today);
  const [localError, setLocalError] = useState<string | null>(null);
  const [state, formAction, saving] = useActionState(lancar, undefined);
  const [undoState, undoAction, undoing] = useActionState(desfazerLancamento, undefined);
  const amountRef = useRef<HTMLInputElement>(null);

  // Depois de salvar, o valor volta para zero para o próximo lançamento.
  const [handled, setHandled] = useState<EntryState>(undefined);
  if (state !== handled) {
    setHandled(state);
    if (state?.ok) setDigits("");
  }

  const yesterday = addDays(today, -1);
  const categories = kind === "gasto" ? expense : income;
  const undone = state?.ok && undoState && "undoneId" in undoState && undoState.undoneId === state.id;
  const error = localError ?? (state && !state.ok ? state.error : null);
  const dateLabel = date === today ? "Hoje" : date === yesterday ? "Ontem" : formatShortDate(date);

  function keepCaretAtEnd(input: HTMLInputElement) {
    const end = input.value.length;
    if (input.selectionStart !== end) input.setSelectionRange(end, end);
  }

  return (
    <>
      <form
        action={formAction}
        onSubmit={(event) => {
          if (!digits) {
            event.preventDefault();
            setLocalError("Digite o valor primeiro.");
            amountRef.current?.focus();
          }
        }}
      >
        <input type="hidden" name="tipo" value={kind} />
        <input type="hidden" name="valor" value={digits || "0"} />

        <div role="group" aria-label="Tipo de lançamento" className="grid grid-cols-2 gap-1 rounded-2xl bg-nevoa p-1">
          {(["gasto", "ganho"] as const).map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={kind === option}
              onClick={() => setKind(option)}
              className={`h-12 rounded-xl text-base font-bold transition ${kind === option ? "bg-white shadow-[0_1px_4px_rgba(28,28,30,0.12)]" : "text-texto-2"}`}
            >
              {option === "gasto" ? "Gastei" : "Recebi"}
            </button>
          ))}
        </div>

        <label htmlFor="valor" className="mt-6 block text-lg font-bold">
          {kind === "gasto" ? "Quanto você gastou?" : "Quanto você recebeu?"}
        </label>
        <input
          ref={amountRef}
          id="valor"
          inputMode="numeric"
          autoComplete="off"
          enterKeyHint="done"
          placeholder={formatBRL(0)}
          value={digits ? formatBRL(Number(digits)) : ""}
          onChange={(event) => {
            setLocalError(null);
            setDigits(event.target.value.replace(/\D/g, "").replace(/^0+/, "").slice(0, MAX_DIGITS));
          }}
          onSelect={(event) => keepCaretAtEnd(event.currentTarget)}
          aria-describedby={error ? "erro-lancamento" : undefined}
          className={`tabular mt-1 w-full bg-transparent text-[2.75rem] font-extrabold leading-tight tracking-tight outline-none placeholder:text-texto-2/50 ${kind === "ganho" ? "text-ganho-tinta" : ""}`}
        />

        <details className="group mt-2">
          <summary className="flex h-11 cursor-pointer list-none items-center gap-2 text-base font-semibold text-texto-2">
            <CalendarDays aria-hidden size={20} />
            {dateLabel} · descrição (opcional)
          </summary>
          <div className="mt-2 space-y-3 rounded-3xl bg-nevoa p-4">
            <div role="group" aria-label="Quando" className="flex flex-wrap gap-2">
              {[
                { value: today, label: "Hoje" },
                { value: yesterday, label: "Ontem" },
              ].map((option) => (
                <button
                  key={option.label}
                  type="button"
                  aria-pressed={date === option.value}
                  onClick={() => setDate(option.value)}
                  className={`h-11 rounded-full px-4 text-base font-bold ${date === option.value ? "bg-grafite text-white" : "bg-white"}`}
                >
                  {option.label}
                </button>
              ))}
              <label className="sr-only" htmlFor="data">
                Outra data
              </label>
              <input
                id="data"
                name="data"
                type="date"
                required
                max={today}
                value={date}
                onChange={(event) => setDate(event.target.value || today)}
                className="h-11 rounded-full bg-white px-4 text-base font-bold"
              />
            </div>
            <div>
              <label htmlFor="descricao" className="block text-base font-bold">
                Descrição
              </label>
              <input id="descricao" name="descricao" maxLength={120} placeholder="Ex.: feira, padaria" className={`${inputOnCardClass} mt-2`} />
            </div>
          </div>
        </details>

        <div className="mt-3">
          <ErrorNote id="erro-lancamento" message={error} />
        </div>

        <fieldset className="mt-4">
          <legend className="text-lg font-bold">
            {kind === "gasto" ? "Em quê?" : "De onde veio?"}{" "}
            <span className="font-medium text-texto-2">Toque para salvar</span>
          </legend>
          <div className="mt-3 grid grid-cols-3 gap-2">
            {categories.map((category) => (
              <button
                key={category.slug}
                type="submit"
                name="categoria"
                value={category.slug}
                disabled={saving}
                className="flex min-h-24 flex-col items-center justify-center gap-2 rounded-2xl bg-nevoa px-1 py-3 text-center text-sm font-bold leading-tight transition active:scale-95 disabled:opacity-60"
              >
                <span className={`flex size-11 items-center justify-center rounded-full bg-white ${kind === "ganho" ? "text-ganho-tinta" : ""}`}>
                  <CategoryIcon name={category.icon} />
                </span>
                {category.name}
              </button>
            ))}
          </div>
        </fieldset>
      </form>

      {state?.ok && (
        <Snackbar
          key={state.id}
          action={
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
          {undone ? "Pronto, apaguei esse lançamento." : undoState && "error" in undoState ? undoState.error : state.message}
        </Snackbar>
      )}
    </>
  );
}
