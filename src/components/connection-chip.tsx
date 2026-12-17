import { CircleAlert, CircleCheck, RefreshCw } from "lucide-react";
import type { ConnectionSituation } from "@/lib/openfinance/mapear";

/**
 * Selo da conexão com o banco. Cores neutras de propósito (verde, amarelo e vermelho são só
 * do semáforo dos gastos): quem diferencia é o ícone e o texto.
 */
export function ConnectionChip({ situation, linked = true }: { situation: ConnectionSituation; linked?: boolean }) {
  if (situation.tone === "ok") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-sm font-bold">
        <CircleCheck aria-hidden size={16} strokeWidth={2.5} />
        Conectado
      </span>
    );
  }
  if (situation.tone === "atualizando") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-linha bg-white px-3 py-1 text-sm font-semibold text-texto-2">
        <RefreshCw aria-hidden size={16} strokeWidth={2.5} />
        Atualizando
      </span>
    );
  }
  const label = !linked
    ? "Falta escolher as contas"
    : situation.blocked
      ? "Parado: precisa de você"
      : situation.needsReconnect
        ? "Renove a autorização"
        : "Com aviso";
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-bold ${
        situation.tone === "erro" ? "bg-grafite text-white" : "border-2 border-grafite bg-white"
      }`}
    >
      <CircleAlert aria-hidden size={16} strokeWidth={2.5} />
      {label}
    </span>
  );
}
