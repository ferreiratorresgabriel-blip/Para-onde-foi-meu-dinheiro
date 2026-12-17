"use client";

import { startTransition, useActionState, useState } from "react";
import { SendHorizontal } from "lucide-react";
import { MAX_QUESTION_LENGTH } from "@/lib/ia/limites";
import { ErrorNote } from "@/components/form-parts";
import { perguntarAoConselheiro, type AskState } from "./actions";

/**
 * Campo de pergunta e sugestões. Enquanto a Claude responde, a pergunta já aparece na
 * conversa com "Pensando...". A resposta chega junto com a tela atualizada.
 */
export function AskForm({ adviceId, suggestions }: { adviceId: number; suggestions: string[] }) {
  // A pergunta é guardada fora da ação: o que muda dentro dela só aparece quando ela termina.
  const [asking, setAsking] = useState("");
  const [state, action, pending] = useActionState<AskState, FormData>(perguntarAoConselheiro, undefined);

  function askSuggestion(question: string) {
    setAsking(question);
    const formData = new FormData();
    formData.set("adviceId", String(adviceId));
    formData.set("question", question);
    startTransition(() => action(formData));
  }

  return (
    <>
      <div aria-live="polite">
        {pending && asking && (
          <div className="mt-3 space-y-3">
            <p className="ml-auto w-fit max-w-[85%] rounded-3xl rounded-br-lg bg-grafite px-4 py-3 text-base leading-snug text-white">
              {asking}
            </p>
            <p className="w-fit rounded-3xl rounded-bl-lg bg-nevoa px-4 py-3 text-base font-semibold text-texto-2">
              <span className="motion-safe:animate-pulse">Pensando…</span>
            </p>
          </div>
        )}
      </div>

      {suggestions.length > 0 && !pending && (
        <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Perguntas sugeridas">
          {suggestions.map((question) => (
            <button
              key={question}
              type="button"
              onClick={() => askSuggestion(question)}
              className="rounded-2xl bg-nevoa px-4 py-3 text-left text-base font-semibold leading-snug active:scale-[0.99]"
            >
              {question}
            </button>
          ))}
        </div>
      )}

      <form
        action={action}
        onSubmit={(event) => {
          const question = new FormData(event.currentTarget).get("question");
          setAsking(typeof question === "string" ? question.trim() : "");
        }}
        className="mt-4 space-y-3"
      >
        <input type="hidden" name="adviceId" value={adviceId} />
        <label htmlFor="pergunta" className="block text-base font-bold">
          Sua pergunta
        </label>
        <div className="flex items-end gap-2">
          <textarea
            key={state?.at ?? 0}
            id="pergunta"
            name="question"
            rows={2}
            required
            minLength={2}
            maxLength={MAX_QUESTION_LENGTH}
            defaultValue={state?.error ? state.question : ""}
            placeholder="Dá para pagar as contas e ainda sair no sábado?"
            aria-describedby={state?.error ? "erro-pergunta" : undefined}
            className="min-h-14 flex-1 resize-none rounded-2xl border-2 border-transparent bg-nevoa px-4 py-3 text-lg leading-snug outline-none focus:border-grafite"
          />
          <button
            type="submit"
            disabled={pending}
            aria-label="Perguntar"
            className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-grafite text-white transition active:scale-[0.97] disabled:opacity-60"
          >
            <SendHorizontal aria-hidden size={22} />
          </button>
        </div>
        <ErrorNote id="erro-pergunta" message={state?.error} />
      </form>
    </>
  );
}
