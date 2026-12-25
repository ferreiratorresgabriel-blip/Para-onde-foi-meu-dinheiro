"use client";

import { useActionState, useRef, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, SlidersHorizontal } from "lucide-react";
import { addDays, formatShortDate } from "@/lib/datas";
import { formatBRL } from "@/lib/dinheiro";
import { parseWrittenEntry, suggestCategory, type EntryKind, type EntryMemory, type EntryMethod } from "@/lib/lancamento-escrito";
import type { LearnedRule } from "@/lib/categorizacao/classificar";
import { PAYMENT_METHOD_STYLE } from "@/lib/cores";
import { ErrorNote, inputClass, inputOnCardClass } from "@/components/form-parts";
import { CategoryIcon } from "@/components/icons";
import { Snackbar } from "@/components/snackbar";
import { desfazerLancamento, lancar, type EntryState } from "./actions";

export type EntryCategory = { slug: string; name: string; icon: string };

const MAX_DIGITS = 9; // até R$ 9.999.999,99

const METHODS: Record<EntryKind, EntryMethod[]> = {
  gasto: ["PIX", "DEBIT", "CREDIT", "CASH"],
  ganho: ["PIX", "TRANSFER", "CASH"],
};

/** O que você marcou com o dedo. Vale mais do que o que o app entendeu do texto. */
type Choices = { kind?: EntryKind; method?: EntryMethod; date?: string; description?: string };

/**
 * Lançar um valor. Dois jeitos na mesma tela: escrever a frase ("mercado 52,30 pix"), que o app
 * entende e mostra antes de salvar, ou digitar o valor e tocar na categoria, que já salva.
 * O valor funciona como caixa eletrônico: os números entram pela direita (2550 = R$ 25,50).
 */
export function EntryForm({
  today,
  expense,
  income,
  memory,
  rules,
  defaultMethod,
  initialKind,
  initialText,
}: {
  today: string;
  expense: EntryCategory[];
  income: EntryCategory[];
  memory: EntryMemory[];
  rules: LearnedRule[];
  /** Quando nem o texto nem você dizem a forma de pagamento. */
  defaultMethod: EntryMethod;
  initialKind?: EntryKind;
  initialText: string;
}) {
  const [text, setText] = useState(initialText);
  const [choices, setChoices] = useState<Choices>(initialText ? {} : { kind: initialKind });
  const [digits, setDigits] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);
  const [state, formAction, saving] = useActionState(lancar, undefined);
  const [undoState, undoAction, undoing] = useActionState(desfazerLancamento, undefined);
  const textRef = useRef<HTMLInputElement>(null);
  const amountRef = useRef<HTMLInputElement>(null);

  // Depois de salvar, a tela volta limpa para o próximo lançamento.
  const [handled, setHandled] = useState<EntryState>(undefined);
  if (state !== handled) {
    setHandled(state);
    if (state?.ok) {
      setText("");
      setDigits("");
      setChoices({});
    }
  }

  const yesterday = addDays(today, -1);
  const written = parseWrittenEntry(text, today);
  const kind = choices.kind ?? written.kind ?? initialKind ?? "gasto";
  const wantedMethod = choices.method ?? written.method ?? defaultMethod;
  const method = METHODS[kind].includes(wantedMethod) ? wantedMethod : defaultMethod;
  const date = choices.date ?? written.date ?? today;
  const description = choices.description ?? written.description;
  const amountCents = written.amountCents ?? Number(digits || "0");
  const categories = kind === "gasto" ? expense : income;
  const suggestedSlug = text.trim() ? suggestCategory({ description, kind, method: written.method }, memory, rules) : null;
  const suggested = categories.find((category) => category.slug === suggestedSlug);
  const choose = (choice: Choices) => setChoices((current) => ({ ...current, ...choice }));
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
          if (amountCents <= 0) {
            event.preventDefault();
            setLocalError(text.trim() ? "Falta o valor. Escreva, por exemplo: mercado 52,30." : "Digite o valor primeiro.");
            (text.trim() ? textRef : amountRef).current?.focus();
          }
        }}
        onKeyDown={(event) => {
          // Sem categoria sugerida, o Enter apertaria o primeiro botão da grade (a categoria errada).
          if (event.key !== "Enter" || !(event.target instanceof HTMLInputElement)) return;
          if (suggested && amountCents > 0) return;
          event.preventDefault();
          event.target.blur();
          setLocalError(amountCents > 0 ? "Toque na categoria para salvar." : "Falta o valor. Escreva, por exemplo: mercado 52,30.");
        }}
      >
        <input type="hidden" name="tipo" value={kind} />
        <input type="hidden" name="valor" value={amountCents} />
        <input type="hidden" name="forma" value={method} />
        <input type="hidden" name="data" value={date} />
        <input type="hidden" name="descricao" value={description} />

        <label htmlFor="frase" className="block text-lg font-bold">
          Escreva o que aconteceu
        </label>
        <input
          ref={textRef}
          id="frase"
          autoComplete="off"
          enterKeyHint="done"
          maxLength={160}
          placeholder="mercado 52,30 pix"
          value={text}
          onChange={(event) => {
            setLocalError(null);
            setText(event.target.value);
          }}
          aria-describedby="frase-ajuda"
          className={`${inputClass} mt-2`}
        />
        <p id="frase-ajuda" className="mb-5 mt-2 text-sm text-texto-2">
          Também vale &ldquo;recebi 3.200 de salário&rdquo; ou &ldquo;ontem uber 18&rdquo;.
        </p>

        <div role="group" aria-label="Tipo de lançamento" className="grid grid-cols-2 gap-1 rounded-2xl bg-nevoa p-1">
          {(["gasto", "ganho"] as const).map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={kind === option}
              onClick={() => choose({ kind: option })}
              className={`h-12 rounded-xl text-base font-bold transition ${kind === option ? "bg-white shadow-[0_1px_4px_rgba(28,28,30,0.12)]" : "text-texto-2"}`}
            >
              {option === "gasto" ? "Saiu" : "Entrou"}
            </button>
          ))}
        </div>

        {written.amountCents === null ? (
          <>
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
          </>
        ) : (
          <div aria-live="polite" className={`mt-4 rounded-3xl p-5 ${kind === "ganho" ? "bg-ganho-fundo text-ganho-tinta" : "bg-nevoa"}`}>
            <p className="flex items-center gap-1.5 text-base font-semibold">
              {kind === "ganho" ? <ArrowDownLeft aria-hidden size={18} strokeWidth={2.4} /> : <ArrowUpRight aria-hidden size={18} strokeWidth={2.4} />}
              {kind === "ganho" ? "Está entrando" : "Está saindo"}
            </p>
            <p className="tabular mt-1 text-4xl font-extrabold tracking-tight">{formatBRL(amountCents)}</p>
            <p className="mt-2 flex items-center gap-2 text-lg font-bold">
              {suggested && <CategoryIcon name={suggested.icon} size={20} />}
              {suggested ? suggested.name : "Em qual categoria? Toque abaixo"}
            </p>
          </div>
        )}

        {suggested && (
          <button
            type="submit"
            name="categoria"
            value={suggested.slug}
            disabled={saving}
            className="mt-3 h-14 w-full rounded-2xl bg-grafite text-lg font-bold text-white transition active:scale-[0.99] disabled:opacity-60"
          >
            {saving ? "Salvando..." : `Salvar em ${suggested.name}`}
          </button>
        )}

        <details className="group mt-2">
          <summary className="flex h-11 cursor-pointer list-none items-center gap-2 text-base font-semibold text-texto-2">
            <SlidersHorizontal aria-hidden size={20} className="shrink-0" />
            <span className="truncate">
              {[dateLabel, PAYMENT_METHOD_STYLE[method].label, description].filter(Boolean).join(", ")}
            </span>
            <span className="ml-auto shrink-0 underline underline-offset-4">Mudar</span>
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
                  onClick={() => choose({ date: option.value })}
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
                type="date"
                required
                max={today}
                value={date}
                onChange={(event) => choose({ date: event.target.value || today })}
                className="h-11 rounded-full bg-white px-4 text-base font-bold"
              />
            </div>
            <div role="group" aria-label="Forma de pagamento" className="flex flex-wrap gap-2">
              {METHODS[kind].map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={method === option}
                  onClick={() => choose({ method: option })}
                  className={`h-11 rounded-full px-4 text-base font-bold ${method === option ? "bg-grafite text-white" : "bg-white"}`}
                >
                  {PAYMENT_METHOD_STYLE[option].label}
                </button>
              ))}
            </div>
            <div>
              <label htmlFor="descricao" className="block text-base font-bold">
                Descrição
              </label>
              <input
                id="descricao"
                autoComplete="off"
                maxLength={120}
                placeholder="Ex.: feira, padaria"
                value={description}
                onChange={(event) => choose({ description: event.target.value })}
                className={`${inputOnCardClass} mt-2`}
              />
            </div>
          </div>
        </details>

        <div className="mt-3">
          <ErrorNote id="erro-lancamento" message={error} />
        </div>

        <fieldset className="mt-4">
          <legend className="text-lg font-bold">
            {suggested ? "Outra categoria?" : kind === "gasto" ? "Em quê?" : "De onde veio?"}{" "}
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

      {/* Some quando o próximo lançamento começa, para não cobrir o botão de salvar. */}
      {state?.ok && !text && !digits && (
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
