import Link from "next/link";
import { ArrowLeftRight } from "lucide-react";
import type { CategoryKind } from "@/generated/prisma/enums";
import { formatShortDate } from "@/lib/datas";
import { formatBRL } from "@/lib/dinheiro";
import { CategoryIcon } from "./icons";

export type RowTransaction = {
  id: number;
  date: string;
  amountCents: number;
  description: string;
  isTransfer: boolean;
  installmentNumber: number | null;
  installmentTotal: number | null;
  category: { name: string; icon: string; kind: CategoryKind } | null;
  account: { name: string };
};

/**
 * Uma movimentação na lista. Entrada (ganho) aparece em azul com "+"; gasto, sem sinal;
 * transferência entre suas contas, apagada, porque não conta nem como gasto nem como ganho.
 */
export function TransactionRow({ tx, amountCents, note }: { tx: RowTransaction; amountCents?: number; note?: string }) {
  const amount = amountCents ?? tx.amountCents;
  const isIncome = !tx.isTransfer && (tx.category ? tx.category.kind === "INCOME" : tx.amountCents > 0);
  const isRefund = !tx.isTransfer && tx.category?.kind === "EXPENSE" && tx.amountCents > 0;
  const meta = [
    formatShortDate(tx.date),
    tx.account.name,
    tx.installmentNumber && tx.installmentTotal ? `parcela ${tx.installmentNumber} de ${tx.installmentTotal}` : null,
    tx.isTransfer ? "transferência entre suas contas" : null,
    isRefund ? "estorno" : null,
    note ?? null,
  ].filter(Boolean);

  return (
    <li>
      <Link href={`/transacao/${tx.id}`} className="flex items-center gap-3 rounded-2xl bg-nevoa px-4 py-3">
        <span
          className={`flex size-10 shrink-0 items-center justify-center rounded-full bg-white ${isIncome ? "text-ganho-tinta" : tx.isTransfer ? "text-texto-2" : ""}`}
        >
          {tx.isTransfer ? <ArrowLeftRight aria-hidden size={20} /> : <CategoryIcon name={tx.category?.icon} size={20} />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-base font-bold">{tx.description}</span>
          <span className="block truncate text-sm text-texto-2">{meta.join(" · ")}</span>
        </span>
        <span
          className={`tabular shrink-0 text-base font-bold ${isIncome ? "text-ganho-tinta" : tx.isTransfer ? "text-texto-2" : ""}`}
        >
          {amount > 0 ? "+ " : ""}
          {formatBRL(Math.abs(amount))}
        </span>
      </Link>
    </li>
  );
}
