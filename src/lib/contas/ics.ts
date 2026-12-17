// Levar a conta para a agenda do celular: arquivo .ics (com alarmes) e link do Google Agenda.
// O evento fica às 8h (a hora dos lembretes) do dia do vencimento, com 15 minutos de duração.
// Conta que se repete vira um evento mensal, no mesmo dia (ou no último dia, em meses curtos).

import { dayOfMonth, TIME_ZONE, type ISODate } from "@/lib/datas";
import { formatBRL } from "@/lib/dinheiro";
import { normalizeText } from "@/lib/categorizacao/normalizar";

export type CalendarBill = {
  id: number;
  name: string;
  amountCents: number;
  dueDate: ISODate;
  recurring: boolean;
  dueDay: number | null;
  remindDaysBefore: number;
};

export type CalendarOptions = {
  /** Hora do evento e dos alarmes (a mesma dos lembretes do app). */
  reminderHour: number;
  /** Endereço do app, para o evento ter o link da conta. */
  appUrl?: string;
  now?: Date;
};

const EVENT_MINUTES = 15;

/** "2026-12-20" + 8h -> "20261220T080000" */
function localDateTime(date: ISODate, hour: number, minute = 0): string {
  return `${date.replaceAll("-", "")}T${String(hour).padStart(2, "0")}${String(minute).padStart(2, "0")}00`;
}

/** Regra de repetição mensal. Dias 29 a 31 viram "o último entre 28 e o dia", para caber em fevereiro. */
export function monthlyRule(bill: Pick<CalendarBill, "dueDate" | "dueDay">): string {
  const day = bill.dueDay ?? dayOfMonth(bill.dueDate);
  if (day <= 28) return `FREQ=MONTHLY;BYMONTHDAY=${day}`;
  const days = Array.from({ length: day - 27 }, (_, index) => 28 + index).join(",");
  return `FREQ=MONTHLY;BYMONTHDAY=${days};BYSETPOS=-1`;
}

function title(bill: CalendarBill): string {
  return `Pagar ${bill.name} (${formatBRL(bill.amountCents).replace(/\u00a0/g, " ")})`;
}

function details(bill: CalendarBill, appUrl?: string): string {
  const lines = [`Conta a pagar: ${formatBRL(bill.amountCents).replace(/\u00a0/g, " ")}.`];
  if (appUrl) lines.push(`Marque como paga no app: ${appUrl}/contas/${bill.id}`);
  return lines.join("\n");
}

/** Texto dentro do .ics: barra, ponto e vírgula, vírgula e quebra de linha precisam de escape. */
export function escapeText(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

/** Linhas do .ics têm no máximo 75 bytes; o resto continua na linha de baixo, começando com espaço. */
export function foldLine(line: string): string {
  const encoder = new TextEncoder();
  const parts: string[] = [];
  let current = "";
  let bytes = 0;
  for (const char of line) {
    const size = encoder.encode(char).length;
    const limit = parts.length === 0 ? 75 : 74;
    if (bytes + size > limit) {
      parts.push(current);
      current = "";
      bytes = 0;
    }
    current += char;
    bytes += size;
  }
  parts.push(current);
  return parts.join("\r\n ");
}

/** Identificador estável: baixar de novo atualiza o mesmo evento em vez de duplicar. */
function uid(bill: CalendarBill): string {
  const slug = normalizeText(bill.name).replace(/ /g, "-") || "conta";
  return bill.recurring ? `conta-${slug}-dia-${bill.dueDay ?? dayOfMonth(bill.dueDate)}@para-onde-foi` : `conta-${bill.id}@para-onde-foi`;
}

function utcStamp(date: Date): string {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

/** Arquivo .ics com o evento e dois alarmes: no dia, na hora dos lembretes, e alguns dias antes. */
export function billToICS(bill: CalendarBill, options: CalendarOptions): string {
  const start = localDateTime(bill.dueDate, options.reminderHour);
  const end = localDateTime(bill.dueDate, options.reminderHour, EVENT_MINUTES);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Para Onde Foi Meu Dinheiro//Contas a pagar//PT-BR",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VTIMEZONE",
    `TZID:${TIME_ZONE}`,
    "BEGIN:STANDARD",
    "DTSTART:19700101T000000",
    "TZOFFSETFROM:-0300",
    "TZOFFSETTO:-0300",
    "TZNAME:-03",
    "END:STANDARD",
    "END:VTIMEZONE",
    "BEGIN:VEVENT",
    `UID:${uid(bill)}`,
    `DTSTAMP:${utcStamp(options.now ?? new Date())}`,
    `DTSTART;TZID=${TIME_ZONE}:${start}`,
    `DTEND;TZID=${TIME_ZONE}:${end}`,
    `SUMMARY:${escapeText(title(bill))}`,
    `DESCRIPTION:${escapeText(details(bill, options.appUrl))}`,
    ...(bill.recurring ? [`RRULE:${monthlyRule(bill)}`] : []),
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    `DESCRIPTION:${escapeText(`${bill.name} vence hoje`)}`,
    "TRIGGER:PT0M",
    "END:VALARM",
    ...(bill.remindDaysBefore > 0
      ? [
          "BEGIN:VALARM",
          "ACTION:DISPLAY",
          `DESCRIPTION:${escapeText(`${bill.name} vence ${bill.remindDaysBefore === 1 ? "amanhã" : `em ${bill.remindDaysBefore} dias`}`)}`,
          `TRIGGER:-P${bill.remindDaysBefore}D`,
          "END:VALARM",
        ]
      : []),
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.map(foldLine).join("\r\n") + "\r\n";
}

/**
 * Link que abre o Google Agenda com o evento preenchido. O Google não aceita alarmes
 * no link: ele usa a notificação padrão da sua agenda para eventos com horário.
 */
export function googleCalendarUrl(bill: CalendarBill, options: CalendarOptions): string {
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: title(bill),
    dates: `${localDateTime(bill.dueDate, options.reminderHour)}/${localDateTime(bill.dueDate, options.reminderHour, EVENT_MINUTES)}`,
    ctz: TIME_ZONE,
    details: details(bill, options.appUrl),
  });
  if (bill.recurring) params.set("recur", `RRULE:${monthlyRule(bill)}`);
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

/** Nome do arquivo baixado: "conta-de-luz.ics". */
export function icsFileName(bill: Pick<CalendarBill, "name">): string {
  return `${normalizeText(bill.name).replace(/ /g, "-") || "conta"}.ics`;
}
