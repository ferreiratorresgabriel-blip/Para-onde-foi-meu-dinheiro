import { describe, expect, it } from "vitest";
import { FREE_ATTEMPTS, lockDurationMs, lockMessage } from "./bloqueio";
import { hashPassword, verifyPassword } from "./senha";
import { generateSessionToken, hashSessionToken } from "./tokens";

describe("senha", () => {
  it("guarda só o hash Argon2id e confere a senha certa", async () => {
    const hash = await hashPassword("minha senha forte");
    expect(hash).toMatch(/^\$argon2id\$/);
    expect(hash).not.toContain("minha senha forte");
    expect(await verifyPassword(hash, "minha senha forte")).toBe(true);
    expect(await verifyPassword(hash, "outra senha")).toBe(false);
  });

  it("não quebra com um hash inválido", async () => {
    expect(await verifyPassword("lixo", "qualquer")).toBe(false);
  });
});

describe("token de sessão", () => {
  it("é aleatório e o banco guarda só o hash", () => {
    const a = generateSessionToken();
    const b = generateSessionToken();
    expect(a).not.toBe(b);
    expect(a.length).toBeGreaterThanOrEqual(43);
    expect(hashSessionToken(a)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashSessionToken(a)).toBe(hashSessionToken(a));
  });
});

describe("bloqueio de tentativas", () => {
  it("libera as primeiras tentativas e depois dobra o tempo até 15 minutos", () => {
    expect(lockDurationMs(FREE_ATTEMPTS - 1)).toBe(0);
    expect(lockDurationMs(FREE_ATTEMPTS)).toBe(60_000);
    expect(lockDurationMs(FREE_ATTEMPTS + 1)).toBe(120_000);
    expect(lockDurationMs(FREE_ATTEMPTS + 3)).toBe(480_000);
    expect(lockDurationMs(FREE_ATTEMPTS + 10)).toBe(15 * 60_000);
  });

  it("explica quanto tempo falta", () => {
    const now = new Date("2026-12-17T12:00:00Z");
    expect(lockMessage(new Date("2026-12-17T12:00:30Z"), now)).toContain("1 minuto");
    expect(lockMessage(new Date("2026-12-17T12:04:10Z"), now)).toContain("5 minutos");
  });
});
