import Link from "next/link";
import { formatBRL, formatShare } from "@/lib/dinheiro";

export type ShareRow = { key: string; label: string; cents: number; color: string; href?: string };

/**
 * Barras horizontais, da maior para a menor: uma por forma de pagamento, cada uma na
 * sua cor e sempre com o nome e o valor escritos (a cor só ajuda a reconhecer).
 */
export function ShareBars({ rows, totalCents }: { rows: ShareRow[]; totalCents: number }) {
  return (
    <ul className="space-y-5">
      {rows.map((row) => {
        const share = totalCents > 0 ? row.cents / totalCents : 0;
        const content = (
          <>
            <span className="flex items-baseline justify-between gap-3">
              <span className="flex items-center gap-2 text-base font-bold">
                <span aria-hidden className="size-3 shrink-0 rounded-full" style={{ backgroundColor: row.color }} />
                {row.label}
              </span>
              <span className="tabular text-base font-bold">{formatBRL(row.cents)}</span>
            </span>
            <span className="mt-2 flex items-center gap-3">
              <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-nevoa">
                <span className="block h-full rounded-full" style={{ width: `${Math.max(share * 100, 1.5)}%`, backgroundColor: row.color }} />
              </span>
              <span className="tabular w-11 text-right text-sm font-semibold text-texto-2">{formatShare(share, true)}</span>
            </span>
          </>
        );
        return <li key={row.key}>{row.href ? <Link href={row.href} className="block">{content}</Link> : content}</li>;
      })}
    </ul>
  );
}
