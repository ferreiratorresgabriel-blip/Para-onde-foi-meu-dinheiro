import { after, NextResponse } from "next/server";
import { pluggyWebhookSecret } from "@/lib/config";
import { SIGNATURE_HEADER, verifyPluggySignature, webhookAction } from "@/lib/openfinance/webhook";
import { handleWebhook } from "@/lib/servicos/openfinance";

// Avisos da Pluggy ("o banco tem dados novos", "a conexão deu erro"...). Sem login: a proteção
// é a assinatura de cada aviso, feita com PLUGGY_WEBHOOK_SECRET. Sem o segredo no .env, a rota
// fica desligada e o app continua buscando os dados sozinho a cada poucas horas.

/** Os avisos da Pluggy são pequenos (poucos identificadores). */
const MAX_BODY_BYTES = 64 * 1024;

/** Lê o corpo com limite de tamanho, sem guardar mais do que isso na memória. */
async function readLimited(request: Request): Promise<Uint8Array | null> {
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

export async function POST(request: Request) {
  const secret = pluggyWebhookSecret();
  if (!secret) {
    return NextResponse.json({ erro: "Rota desligada: defina PLUGGY_WEBHOOK_SECRET no .env (veja o README)." }, { status: 503 });
  }
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) {
    return NextResponse.json({ erro: "Aviso grande demais." }, { status: 413 });
  }
  const body = await readLimited(request);
  if (!body) return NextResponse.json({ erro: "Aviso grande demais." }, { status: 413 });
  if (!verifyPluggySignature({ header: request.headers.get(SIGNATURE_HEADER), body, secret })) {
    return NextResponse.json({ erro: "Assinatura inválida." }, { status: 401 });
  }
  const action = webhookAction(new TextDecoder().decode(body));
  // A Pluggy espera a resposta em poucos segundos: a busca no banco roda depois de responder.
  if (action) after(() => handleWebhook(action));
  return NextResponse.json({ ok: true });
}
