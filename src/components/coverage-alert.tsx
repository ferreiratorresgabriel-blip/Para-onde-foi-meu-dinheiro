import Link from "next/link";
import { ChevronRight, CircleAlert } from "lucide-react";
import type { WeekCoverage } from "@/lib/contas/cobertura";
import { formatBRL } from "@/lib/dinheiro";

/**
 * "O saldo pode não cobrir as contas da semana": aparece quando o saldo de hoje, menos
 * o que você costuma gastar em 7 dias, não paga as contas que vencem nesses dias.
 * Neutro (cinza forte, com ícone): vermelho é só do semáforo dos gastos.
 */
export function CoverageAlert({ coverage, href }: { coverage: WeekCoverage; href?: string }) {
  const content = (
    <>
      <CircleAlert aria-hidden size={26} strokeWidth={2.4} className="mt-0.5 shrink-0" />
      <span className="flex-1">
        <span className="block text-base font-bold leading-snug">O saldo pode não cobrir as contas da semana</span>
        <span className="mt-1 block text-sm leading-relaxed">
          As contas dos próximos 7 dias somam {formatBRL(coverage.billsCents)}. Com o que você costuma gastar, o saldo previsto é{" "}
          {formatBRL(coverage.projectedCents)}: faltam {formatBRL(coverage.shortfallCents)}.
        </span>
      </span>
    </>
  );
  const box = "flex items-start gap-3 rounded-3xl bg-nevoa-forte p-4";
  if (!href) return <div className={box}>{content}</div>;
  return (
    <Link href={href} className={box}>
      {content}
      <ChevronRight aria-hidden size={22} className="mt-0.5 shrink-0" />
    </Link>
  );
}
