import { describe, expect, it } from "vitest";
import {
  addDays,
  addMonths,
  currentHourInBrazil,
  dayOfMonth,
  daysBetween,
  daysInMonth,
  firstDayOfMonth,
  formatLongDate,
  formatShortDate,
  formatTime,
  isISODate,
  lastDayOfMonth,
  monthKey,
  monthName,
  todayISO,
  weekdayShort,
} from "./datas";

describe("datas", () => {
  it("usa o dia de Brasília, não o do servidor", () => {
    // 02:30 UTC do dia 17 ainda é 23:30 do dia 16 em Brasília
    expect(todayISO(new Date("2026-12-17T02:30:00Z"))).toBe("2026-12-16");
    expect(todayISO(new Date("2026-12-17T03:00:00Z"))).toBe("2026-12-17");
    expect(currentHourInBrazil(new Date("2026-12-17T11:00:00Z"))).toBe(8);
  });

  it("soma dias atravessando mês e ano", () => {
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("soma meses usando o último dia quando o mês é mais curto", () => {
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2028-01-31", 1)).toBe("2028-02-29");
    expect(addMonths("2026-12-10", 1)).toBe("2027-01-10");
    expect(addMonths("2026-01-15", -3)).toBe("2025-10-15");
  });

  it("calcula diferenças e limites do mês", () => {
    expect(daysBetween("2026-12-01", "2026-12-17")).toBe(16);
    expect(daysBetween("2026-12-17", "2026-12-15")).toBe(-2);
    expect(daysInMonth(2028, 2)).toBe(29);
    expect(firstDayOfMonth("2026-12-17")).toBe("2026-12-01");
    expect(lastDayOfMonth("2026-02-10")).toBe("2026-02-28");
    expect(monthKey("2026-12-17")).toBe("2026-12");
    expect(dayOfMonth("2026-12-07")).toBe(7);
  });

  it("valida datas", () => {
    expect(isISODate("2026-12-17")).toBe(true);
    expect(isISODate("2026-02-30")).toBe(false);
    expect(isISODate("17/12/2026")).toBe(false);
  });

  it("escreve datas em português", () => {
    expect(monthName("2026-12")).toBe("dezembro");
    expect(monthName("2026-03", true)).toBe("março de 2026");
    expect(formatShortDate("2026-12-17")).toBe("17 de dez.");
    expect(weekdayShort("2026-12-17")).toBe("qui.");
  });
});

describe("formatLongDate", () => {
  it("escreve a data por extenso", () => {
    expect(formatLongDate("2026-12-17")).toBe("17 de dezembro de 2026");
    expect(formatLongDate("2027-03-01")).toBe("1 de março de 2027");
  });
});

describe("formatTime", () => {
  it("mostra a hora de Brasília do jeito que se fala", () => {
    expect(formatTime(new Date("2026-12-17T12:05:00Z"))).toBe("9h05");
    expect(formatTime(new Date("2026-12-17T17:30:00Z"))).toBe("14h30");
    expect(formatTime(new Date("2026-12-18T02:59:00Z"))).toBe("23h59");
    expect(formatTime(new Date("2026-12-18T03:00:00Z"))).toBe("0h00");
  });
});
