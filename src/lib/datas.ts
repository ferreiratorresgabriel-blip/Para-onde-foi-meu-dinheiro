// Datas de calendário no formato "AAAA-MM-DD", sempre no horário de Brasília.
// Guardar a data como texto evita o clássico bug do "dia que vira" por causa do fuso.

export type ISODate = string;

export const TIME_ZONE = "America/Sao_Paulo";

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

const MONTHS = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];
const MONTHS_SHORT = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const WEEKDAYS_SHORT = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

function parts(date: ISODate): { year: number; month: number; day: number } {
  const match = ISO_DATE.exec(date);
  if (!match) throw new Error(`Data inválida: ${date}`);
  return { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
}

function toUTC(date: ISODate): Date {
  const { year, month, day } = parts(date);
  return new Date(Date.UTC(year, month - 1, day));
}

function fromUTC(date: Date): ISODate {
  return date.toISOString().slice(0, 10);
}

export function makeDate(year: number, month: number, day: number): ISODate {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** Verifica formato e se a data existe (ex.: 2026-02-30 é inválida). */
export function isISODate(value: string): boolean {
  const match = ISO_DATE.exec(value);
  if (!match) return false;
  const { year, month, day } = parts(value);
  return month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(year, month);
}

/** Data de hoje em Brasília. */
export function todayISO(now: Date = new Date()): ISODate {
  const formatted = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  return formatted; // en-CA já usa AAAA-MM-DD
}

/** Hora de um instante em Brasília, do jeito que se fala: "9h05", "14h30". */
export function formatTime(instant: Date): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(instant);
  const hour = Number(parts.find((part) => part.type === "hour")?.value ?? 0);
  const minute = parts.find((part) => part.type === "minute")?.value ?? "00";
  return `${hour}h${minute}`;
}

/** Hora atual (0 a 23) em Brasília. */
export function currentHourInBrazil(now: Date = new Date()): number {
  const hour = new Intl.DateTimeFormat("en-GB", { timeZone: TIME_ZONE, hour: "2-digit", hourCycle: "h23" }).format(now);
  return Number(hour);
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function addDays(date: ISODate, days: number): ISODate {
  const d = toUTC(date);
  d.setUTCDate(d.getUTCDate() + days);
  return fromUTC(d);
}

/** Soma meses mantendo o dia; se o mês não tiver esse dia, usa o último (31/01 + 1 mês = 28/02). */
export function addMonths(date: ISODate, months: number): ISODate {
  const { year, month, day } = parts(date);
  const index = year * 12 + (month - 1) + months;
  const newYear = Math.floor(index / 12);
  const newMonth = (index % 12) + 1;
  return makeDate(newYear, newMonth, Math.min(day, daysInMonth(newYear, newMonth)));
}

/** Diferença em dias: daysBetween("2026-12-01", "2026-12-17") = 16 */
export function daysBetween(from: ISODate, to: ISODate): number {
  return Math.round((toUTC(to).getTime() - toUTC(from).getTime()) / 86_400_000);
}

/** "2026-12-17" -> "2026-12" */
export function monthKey(date: ISODate): string {
  return date.slice(0, 7);
}

export function firstDayOfMonth(date: ISODate): ISODate {
  return `${monthKey(date)}-01`;
}

export function lastDayOfMonth(date: ISODate): ISODate {
  const { year, month } = parts(date);
  return makeDate(year, month, daysInMonth(year, month));
}

export function dayOfMonth(date: ISODate): number {
  return parts(date).day;
}

/** "2026-12" -> "dezembro" (ou "dezembro de 2026" com withYear) */
export function monthName(key: string, withYear = false): string {
  const [year, month] = key.split("-").map(Number);
  const name = MONTHS[month - 1];
  return withYear ? `${name} de ${year}` : name;
}

/** "2026-12" -> "dez" (rótulo curto de gráfico) */
export function monthShortName(key: string): string {
  return MONTHS_SHORT[Number(key.split("-")[1]) - 1];
}

/** "2026-12-17" -> "17 de dez." */
export function formatShortDate(date: ISODate): string {
  const { month, day } = parts(date);
  return `${day} de ${MONTHS_SHORT[month - 1]}.`;
}

/** "2026-12-17" -> "17 de dezembro de 2026" */
export function formatLongDate(date: ISODate): string {
  const { year, month, day } = parts(date);
  return `${day} de ${MONTHS[month - 1]} de ${year}`;
}

/** "2026-12-17" -> "qui." */
export function weekdayShort(date: ISODate): string {
  return `${WEEKDAYS_SHORT[toUTC(date).getUTCDay()]}.`;
}

const WEEKDAYS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

/** "2026-12-18" -> "sexta" */
export function weekdayName(date: ISODate): string {
  return WEEKDAYS[toUTC(date).getUTCDay()];
}
