import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { verifyPluggySignature, webhookAction } from "./webhook";

const SECRET = "segredo-do-webhook";
const NOW = new Date("2026-12-17T12:00:00Z");
const T = Math.floor(NOW.getTime() / 1000);
const BODY = JSON.stringify({ event: "item/updated", itemId: "item-1", eventId: "e1" });

function sign(body: string, t = T, secret = SECRET) {
  return createHmac("sha256", secret).update(`${t}.${body}`).digest("hex");
}

describe("assinatura do webhook", () => {
  it("aceita a assinatura certa (texto ou bytes)", () => {
    const header = `t=${T},v1=${sign(BODY)}`;
    expect(verifyPluggySignature({ header, body: BODY, secret: SECRET, now: NOW })).toBe(true);
    expect(verifyPluggySignature({ header, body: new TextEncoder().encode(BODY), secret: SECRET, now: NOW })).toBe(true);
  });

  it("ignora chaves desconhecidas e aceita espaços", () => {
    const header = ` t=${T} , v2=abc, v1=${sign(BODY).toUpperCase()} `;
    expect(verifyPluggySignature({ header, body: BODY, secret: SECRET, now: NOW })).toBe(true);
  });

  it("recusa segredo errado, corpo mexido ou sem segredo configurado", () => {
    const header = `t=${T},v1=${sign(BODY, T, "outro")}`;
    expect(verifyPluggySignature({ header, body: BODY, secret: SECRET, now: NOW })).toBe(false);
    const ok = `t=${T},v1=${sign(BODY)}`;
    expect(verifyPluggySignature({ header: ok, body: BODY + " ", secret: SECRET, now: NOW })).toBe(false);
    expect(verifyPluggySignature({ header: ok, body: BODY, secret: "", now: NOW })).toBe(false);
  });

  it("recusa aviso velho ou adiantado demais (mais de 5 minutos)", () => {
    for (const t of [T - 301, T + 301]) {
      expect(verifyPluggySignature({ header: `t=${t},v1=${sign(BODY, t)}`, body: BODY, secret: SECRET, now: NOW })).toBe(false);
    }
    const t = T - 299;
    expect(verifyPluggySignature({ header: `t=${t},v1=${sign(BODY, t)}`, body: BODY, secret: SECRET, now: NOW })).toBe(true);
  });

  it.each([
    [null],
    [""],
    [`v1=${"a".repeat(64)}`],
    [`t=${T}`],
    [`t=${T},v1=xyz`],
    [`t=${T},t=${T},v1=${"a".repeat(64)}`],
    [`t=01,v1=${"a".repeat(64)}`],
    [`t=${T},=x,v1=${"a".repeat(64)}`],
  ])("recusa cabeçalho malformado: %s", (header) => {
    expect(verifyPluggySignature({ header, body: BODY, secret: SECRET, now: NOW })).toBe(false);
  });
});

describe("o que fazer com cada aviso", () => {
  it("dados novos: sincronizar", () => {
    for (const event of ["item/updated", "transactions/created", "transactions/updated"]) {
      expect(webhookAction(JSON.stringify({ event, itemId: "i1" }))).toEqual({ kind: "sincronizar", itemId: "i1" });
    }
  });

  it("movimentações apagadas no banco", () => {
    const body = JSON.stringify({ event: "transactions/deleted", itemId: "i1", accountId: "c1", transactionIds: ["t1", "t2"] });
    expect(webhookAction(body)).toEqual({ kind: "apagar", itemId: "i1", transactionIds: ["t1", "t2"] });
  });

  it("mudanças na conexão: só atualiza a situação", () => {
    for (const event of ["item/error", "item/waiting_user_input", "item/login_succeeded", "item/deleted"]) {
      expect(webhookAction(JSON.stringify({ event, itemId: "i1" }))).toEqual({ kind: "situacao", itemId: "i1" });
    }
  });

  it("ignora o resto", () => {
    expect(webhookAction(JSON.stringify({ event: "connector/status_updated", data: { status: "ONLINE" } }))).toBeNull();
    expect(webhookAction(JSON.stringify({ event: "item/created", itemId: "i1" }))).toBeNull();
    expect(webhookAction(JSON.stringify({ event: "item/updated" }))).toBeNull();
    expect(webhookAction("não é json")).toBeNull();
  });
});
