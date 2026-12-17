"use client";

import { useActionState } from "react";
import { DoneNote, ErrorNote, SubmitButton, inputOnCardClass } from "@/components/form-parts";
import { salvarSemaforo } from "./actions";

/** Ajuste fino do semáforo: a partir de quantos % da média o gasto muda de cor. */
export function SemaforoForm({ greenBelowPct, redAbovePct }: { greenBelowPct: number; redAbovePct: number }) {
  const [state, formAction] = useActionState(salvarSemaforo, undefined);
  return (
    <form action={formAction} className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="block text-sm font-bold">Verde abaixo de</span>
          <span className="relative mt-2 block">
            <input
              name="verdeAbaixo"
              type="number"
              inputMode="numeric"
              min={50}
              max={100}
              required
              defaultValue={state?.fields?.verdeAbaixo ?? greenBelowPct}
              className={`${inputOnCardClass} pr-10`}
            />
            <span aria-hidden className="absolute right-4 top-1/2 -translate-y-1/2 text-lg font-semibold text-texto-2">%</span>
          </span>
        </label>
        <label className="block">
          <span className="block text-sm font-bold">Vermelho acima de</span>
          <span className="relative mt-2 block">
            <input
              name="vermelhoAcima"
              type="number"
              inputMode="numeric"
              min={100}
              max={200}
              required
              defaultValue={state?.fields?.vermelhoAcima ?? redAbovePct}
              className={`${inputOnCardClass} pr-10`}
            />
            <span aria-hidden className="absolute right-4 top-1/2 -translate-y-1/2 text-lg font-semibold text-texto-2">%</span>
          </span>
        </label>
      </div>
      <p className="text-sm text-texto-2">Entre os dois, o gasto fica amarelo. O padrão é 90% e 110% da sua média.</p>
      <ErrorNote message={state?.error} />
      {state?.ok && <DoneNote>Pronto. As cores já usam os novos limites.</DoneNote>}
      <SubmitButton variant="onCard">Salvar limites</SubmitButton>
    </form>
  );
}
