import { CircleAlert, CircleCheck, CircleHelp } from "lucide-react";
import type { Reconciliation } from "@/lib/calculos/conciliacao";
import { formatBRL } from "@/lib/dinheiro";

/**
 * Selo da conferência de saldo. Cores neutras de propósito (verde, amarelo e vermelho são
 * só do semáforo dos gastos): quem diferencia é o ícone e o texto.
 */
export function ReconciliationChip({ status, differenceCents }: Pick<Reconciliation, "status" | "differenceCents">) {
  if (status === "confere") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-nevoa-forte px-3 py-1 text-sm font-bold">
        <CircleCheck aria-hidden size={16} strokeWidth={2.5} />
        Confere com o banco
      </span>
    );
  }
  if (status === "nao-confere") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-grafite px-3 py-1 text-sm font-bold text-white">
        <CircleAlert aria-hidden size={16} strokeWidth={2.5} />
        Não confere: diferença de {formatBRL(Math.abs(differenceCents))}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-linha px-3 py-1 text-sm font-semibold text-texto-2">
      <CircleHelp aria-hidden size={16} strokeWidth={2.5} />
      Sem saldo do banco para conferir
    </span>
  );
}
