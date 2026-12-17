import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { addMonths, monthKey, monthName } from "@/lib/datas";

/**
 * Botões "‹ novembro" e "janeiro ›" para trocar de mês. O próximo só aparece até `current`
 * (o mês que abre sem "?mes="); o anterior, só a partir de `min`, quando informado.
 */
export function MonthNav({
  basePath,
  month,
  current,
  min,
  query = {},
}: {
  basePath: string;
  month: string;
  current: string;
  min?: string;
  query?: Record<string, string>;
}) {
  const previous = monthKey(addMonths(`${month}-01`, -1));
  const next = monthKey(addMonths(`${month}-01`, 1));
  const href = (target: string) => {
    const params = new URLSearchParams(query);
    if (target !== current) params.set("mes", target);
    const search = params.toString();
    return search ? `${basePath}?${search}` : basePath;
  };
  const showPrevious = !min || previous >= min;
  const showNext = month < current;
  if (!showPrevious && !showNext) return null;
  return (
    <nav aria-label="Trocar de mês" className="-mt-2 mb-5 flex gap-2">
      {showPrevious && (
        <Link href={href(previous)} className="flex h-11 items-center gap-1 rounded-full bg-nevoa pl-2 pr-4 text-base font-bold">
          <ChevronLeft aria-hidden size={20} />
          {monthName(previous)}
        </Link>
      )}
      {showNext && (
        <Link href={href(next)} className="flex h-11 items-center gap-1 rounded-full bg-nevoa pl-4 pr-2 text-base font-bold">
          {monthName(next)}
          <ChevronRight aria-hidden size={20} />
        </Link>
      )}
    </nav>
  );
}
