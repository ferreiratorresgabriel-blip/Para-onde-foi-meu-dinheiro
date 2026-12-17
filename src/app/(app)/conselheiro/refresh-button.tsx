"use client";

import { useActionState } from "react";
import { RefreshCw } from "lucide-react";
import { ErrorNote } from "@/components/form-parts";
import { pedirNovaAnalise } from "./actions";

/** "Analisar de novo": uma chamada nova à Claude, que pode levar até dois minutos. */
export function RefreshButton({ label, onCard = true }: { label: string; onCard?: boolean }) {
  const [state, action, pending] = useActionState(pedirNovaAnalise, undefined);
  return (
    <form action={action} className="mt-4 space-y-3">
      <button
        type="submit"
        disabled={pending}
        className={`flex min-h-12 items-center gap-2 rounded-2xl px-4 py-2 text-left text-base font-bold transition active:scale-[0.99] disabled:opacity-70 ${onCard ? "bg-white" : "bg-grafite text-white"}`}
      >
        <RefreshCw aria-hidden size={20} className={`shrink-0 ${pending ? "motion-safe:animate-spin" : ""}`} />
        {pending ? "Analisando… pode levar até dois minutos" : label}
      </button>
      <ErrorNote message={state?.error} />
    </form>
  );
}
