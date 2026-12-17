import type { CalendarDay, CalendarWeek } from "@/lib/contas/calendario";
import { BILL_STATUS_STYLE, type BillStatus } from "@/lib/cores";
import { formatLongDate, monthShortName, monthKey } from "@/lib/datas";
import { formatBRL, formatCompactBRL } from "@/lib/dinheiro";
import { plural } from "@/lib/texto";
import { BillStatusBadge } from "@/components/badges";

const WEEKDAY_HEADERS = [
  { short: "D", full: "domingo" },
  { short: "S", full: "segunda" },
  { short: "T", full: "terça" },
  { short: "Q", full: "quarta" },
  { short: "Q", full: "quinta" },
  { short: "S", full: "sexta" },
  { short: "S", full: "sábado" },
];

/** Ordem da legenda: do que pede mais atenção para o que já foi resolvido. */
const LEGEND_ORDER: BillStatus[] = ["vence-hoje", "a-vencer", "paga"];

/**
 * Os próximos 30 dias em semanas de domingo a sábado. Dia com conta fica pintado com a
 * cor do status e leva para a conta na lista; à direita, quanto vence em cada semana.
 */
export function BillCalendar({ weeks, openCents, until }: { weeks: CalendarWeek[]; openCents: number; until: string }) {
  const statuses = new Set(weeks.flatMap((week) => week.days.map((day) => day.status)).filter((status) => status !== null));
  const legend = LEGEND_ORDER.filter((status) => statuses.has(status));

  return (
    <section aria-labelledby="calendario" className="mt-8">
      <h2 id="calendario" className="text-xl font-extrabold">
        Próximos 30 dias
      </h2>
      <p className="mt-1 text-base text-texto-2">
        {openCents > 0
          ? `Vencem ${formatBRL(openCents)} até ${dayAndMonth(until)}. Os dias pintados têm conta; à direita, o total de cada semana.`
          : "Nenhuma conta em aberto nos próximos 30 dias."}
      </p>
      <table className="mt-4 w-full table-fixed border-separate border-spacing-y-1 text-center">
        <caption className="sr-only">Calendário das contas dos próximos 30 dias, com o total em aberto de cada semana</caption>
        <thead>
          <tr className="text-xs font-bold text-texto-2">
            {WEEKDAY_HEADERS.map((weekday) => (
              <th key={weekday.full} scope="col" className="pb-1 font-bold">
                <abbr title={weekday.full} className="no-underline">
                  {weekday.short}
                </abbr>
              </th>
            ))}
            <th scope="col" className="w-[4.5rem] pb-1 text-right font-bold">
              Semana
            </th>
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={week.days[0].date}>
              {week.days.map((day) => (
                <td key={day.date} className="p-0.5">
                  <DayCell day={day} />
                </td>
              ))}
              <td className="pl-1 text-right">
                {week.openCents > 0 ? (
                  <span className="tabular text-sm font-extrabold">
                    <span className="sr-only">Total da semana: {formatBRL(week.openCents)}</span>
                    <span aria-hidden>{formatCompactBRL(week.openCents, false)}</span>
                  </span>
                ) : (
                  <span className="text-sm text-texto-2">
                    <span aria-hidden>–</span>
                    <span className="sr-only">Nada a pagar nesta semana</span>
                  </span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {legend.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2" aria-label="Legenda das cores">
          {legend.map((status) => (
            <li key={status}>
              <BillStatusBadge status={status} />
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-sm text-texto-2">Valores da semana em reais. Contas atrasadas ficam na lista abaixo.</p>
    </section>
  );
}

/** "17 de dezembro" */
function dayAndMonth(date: string): string {
  return formatLongDate(date).replace(/ de \d{4}$/, "");
}

function DayCell({ day }: { day: CalendarDay }) {
  const monthLabel = day.day === 1 && day.inRange ? monthShortName(monthKey(day.date)) : null;
  const base = "relative flex h-11 w-full flex-col items-center justify-center rounded-xl text-sm tabular";
  const todayRing = day.isToday ? "outline-2 outline-grafite -outline-offset-2" : "";

  if (!day.inRange) {
    return (
      <span className={`${base} text-texto-2/40`} aria-hidden>
        {day.day}
      </span>
    );
  }

  const number = (
    <>
      {monthLabel && <span className="text-[0.625rem] font-bold leading-none text-texto-2">{monthLabel}</span>}
      <span className={day.count > 0 ? "font-extrabold" : "font-semibold"}>{day.day}</span>
    </>
  );

  if (!day.status) {
    return (
      <span className={`${base} ${todayRing}`}>
        {number}
        {day.isToday && <span className="sr-only">(hoje)</span>}
      </span>
    );
  }

  const style = BILL_STATUS_STYLE[day.status];
  const label = [
    dayAndMonth(day.date),
    day.isToday ? "hoje" : null,
    plural(day.count, "conta", "contas"),
    day.openCents > 0 ? `${formatBRL(day.openCents)} em aberto` : "paga",
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <a href={day.openCents > 0 ? `#dia-${day.date}` : "#pagas"} aria-label={label} className={`${base} ${style.soft} ${style.text} ${todayRing}`}>
      {number}
      <span aria-hidden className={`absolute bottom-1 size-1.5 rounded-full ${style.fill}`} />
    </a>
  );
}
