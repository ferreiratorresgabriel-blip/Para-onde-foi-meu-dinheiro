"use client";

import { useActionState } from "react";
import { Undo2 } from "lucide-react";
import { DoneNote, ErrorNote, SubmitButton } from "@/components/form-parts";
import { desfazerPagamento, lembrarMaisTarde, marcarComoPaga } from "../actions";

/**
 * Ações da conta: "Marcar como paga" (ou "Já paguei", vindo do lembrete), "Lembrar mais
 * tarde" e, depois de paga, "Desfazer pagamento".
 */
export function BillActions({
  billId,
  open,
  canSnooze,
  fromReminder,
}: {
  billId: number;
  open: boolean;
  /** Só aparece quando os lembretes desta conta já estão correndo. */
  canSnooze: boolean;
  fromReminder: boolean;
}) {
  const [payState, payAction] = useActionState(marcarComoPaga, undefined);
  const [snoozeState, snoozeAction] = useActionState(lembrarMaisTarde, undefined);
  const [undoState, undoAction] = useActionState(desfazerPagamento, undefined);
  const latest = [payState, snoozeState].filter((state) => state !== undefined).sort((a, b) => b.at - a.at)[0];

  const notes = (
    <>
      {latest && (latest.ok ? <DoneNote>{latest.message}</DoneNote> : <ErrorNote message={latest.error} />)}
      {undoState && "error" in undoState && <ErrorNote message={undoState.error} />}
    </>
  );

  if (!open) {
    return (
      <div className="space-y-3">
        {payState?.ok && notes}
        <form action={undoAction}>
          <input type="hidden" name="id" value={billId} />
          <button type="submit" className="flex h-12 items-center gap-2 rounded-2xl bg-nevoa px-4 text-base font-bold">
            <Undo2 aria-hidden size={20} />
            Desfazer pagamento
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className={`space-y-3 ${fromReminder ? "rounded-3xl bg-nevoa p-5" : ""}`}>
      {fromReminder && <p className="text-lg font-extrabold">Você abriu pelo lembrete. Já pagou esta conta?</p>}
      <form action={payAction}>
        <input type="hidden" name="id" value={billId} />
        <SubmitButton pendingLabel="Salvando...">{fromReminder ? "Já paguei" : "Marcar como paga"}</SubmitButton>
      </form>
      {(canSnooze || fromReminder) && (
        <form action={snoozeAction}>
          <input type="hidden" name="id" value={billId} />
          <SubmitButton variant={fromReminder ? "onCard" : "secondary"} pendingLabel="Salvando...">
            Lembrar mais tarde
          </SubmitButton>
        </form>
      )}
      {undoState && "undoneId" in undoState ? <DoneNote>Pronto, a conta voltou a ficar em aberto.</DoneNote> : notes}
    </div>
  );
}
