// Avisos da Pluggy (webhook). Só valem com a assinatura certa no cabeçalho
// x-pluggy-signature: "t=<segundos>,v1=<HMAC-SHA256 em hex de '<t>.<corpo>'>".
// Do corpo, o app lê só o tipo do aviso e qual conexão mudou: o resto é ignorado.
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";

export const SIGNATURE_HEADER = "x-pluggy-signature";
/** Aviso mais velho (ou mais adiantado) que isso é recusado: impede reenviar avisos antigos. */
const TOLERANCE_SECONDS = 300;
const TIMESTAMP = /^(0|[1-9]\d{0,11})$/;
const HEX_SIGNATURE = /^[0-9a-fA-F]{64}$/;
const KEY = /^[A-Za-z0-9_-]+$/;

function parseHeader(header: string): { rawTimestamp: string; signature: Buffer } | null {
  let rawTimestamp: string | undefined;
  let rawSignature: string | undefined;
  for (const rawPart of header.split(",")) {
    const part = rawPart.trim();
    const separator = part.indexOf("=");
    if (separator <= 0) return null;
    const key = part.slice(0, separator);
    const value = part.slice(separator + 1);
    if (!KEY.test(key)) return null;
    if (key === "t") {
      if (rawTimestamp !== undefined) return null;
      rawTimestamp = value;
    } else if (key === "v1") {
      if (rawSignature !== undefined) return null;
      rawSignature = value;
    }
    // Outras chaves (uma futura "v2=") ficam de fora de propósito.
  }
  if (rawTimestamp === undefined || rawSignature === undefined) return null;
  if (!TIMESTAMP.test(rawTimestamp) || !HEX_SIGNATURE.test(rawSignature)) return null;
  return { rawTimestamp, signature: Buffer.from(rawSignature, "hex") };
}

export function verifyPluggySignature(input: {
  header: string | null;
  body: Uint8Array | string;
  secret: string;
  now?: Date;
}): boolean {
  if (!input.header || !input.secret) return false;
  const parsed = parseHeader(input.header);
  if (!parsed) return false;
  const timestamp = Number(parsed.rawTimestamp);
  if (!Number.isSafeInteger(timestamp) || timestamp <= 0) return false;
  const now = Math.floor((input.now ?? new Date()).getTime() / 1000);
  if (Math.abs(now - timestamp) > TOLERANCE_SECONDS) return false;
  const expected = createHmac("sha256", input.secret)
    .update(`${parsed.rawTimestamp}.`, "utf8")
    .update(input.body)
    .digest();
  return expected.length === parsed.signature.length && timingSafeEqual(expected, parsed.signature);
}

const EventSchema = z.object({
  event: z.string().min(1).max(100),
  itemId: z.string().min(1).max(100).optional(),
  transactionIds: z.array(z.string().min(1).max(100)).max(5000).optional(),
});

export type WebhookAction =
  /** Há dados novos no banco: buscar as movimentações. */
  | { kind: "sincronizar"; itemId: string }
  /** O banco apagou movimentações que o app já tinha trazido. */
  | { kind: "apagar"; itemId: string; transactionIds: string[] }
  /** Mudou só a situação da conexão (erro, pedido de confirmação...). */
  | { kind: "situacao"; itemId: string };

const SYNC_EVENTS = new Set(["item/updated", "transactions/created", "transactions/updated"]);
const STATUS_EVENTS = new Set([
  "item/error",
  "item/deleted",
  "item/waiting_user_input",
  "item/waiting_user_action",
  "item/login_succeeded",
]);

/** O que fazer com um aviso. null = aviso que não interessa ao app. */
export function webhookAction(body: string): WebhookAction | null {
  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch {
    return null;
  }
  const parsed = EventSchema.safeParse(json);
  if (!parsed.success || !parsed.data.itemId) return null;
  const { event, itemId, transactionIds } = parsed.data;
  if (SYNC_EVENTS.has(event)) return { kind: "sincronizar", itemId };
  if (event === "transactions/deleted") return { kind: "apagar", itemId, transactionIds: transactionIds ?? [] };
  if (STATUS_EVENTS.has(event)) return { kind: "situacao", itemId };
  return null;
}
