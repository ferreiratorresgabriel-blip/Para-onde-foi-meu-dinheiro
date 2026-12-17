"use client";

import { useActionState } from "react";
import { LoaderCircle, RefreshCw } from "lucide-react";
import { Snackbar } from "@/components/snackbar";
import { atualizarAgora, type RefreshState } from "../actions";

/** "Atualizar agora": pede dados novos ao banco e espera um pouco por eles. */
export function RefreshForm({ id }: { id: number }) {
  const [state, action, pending] = useActionState<RefreshState, FormData>(atualizarAgora, undefined);
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <button
        type="submit"
        disabled={pending}
        className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-grafite text-lg font-bold text-white disabled:opacity-70"
      >
        {pending ? <LoaderCircle aria-hidden size={22} className="animate-spin" /> : <RefreshCw aria-hidden size={22} />}
        {pending ? "Buscando no banco…" : "Atualizar agora"}
      </button>
      <p aria-live="polite" className="mt-2 text-sm text-texto-2">
        {pending ? "Pode levar até meio minuto." : ""}
      </p>
      {state && <Snackbar key={state.at}>{state.message}</Snackbar>}
    </form>
  );
}
