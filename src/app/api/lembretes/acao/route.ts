import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUserId } from "@/lib/auth/sessao";
import { snoozeNotice } from "@/lib/contas/lembretes";
import { monthKey, monthName, todayISO } from "@/lib/datas";
import { db } from "@/lib/db";
import { markBillPaid, snoozeBill } from "@/lib/servicos/contas";
import { idSchema } from "@/lib/validacao";

// Botões da notificação ("Já paguei" e "Lembrar mais tarde"), chamados pelo service worker.
// Precisa da sessão do app (o cookie vai junto) e só aceita JSON da própria origem.

const bodySchema = z.object({ billId: idSchema, acao: z.enum(["pago", "depois"]) });

/** O pedido veio do próprio app? Compara o Origin com o endereço que o navegador usou. */
function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  // Sem Origin: o cookie (SameSite=Lax) e a exigência de JSON já barram outros sites.
  if (!origin) return true;
  try {
    const host = request.headers.get("x-forwarded-host")?.split(",")[0].trim() || request.headers.get("host");
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  if (!(await getSessionUserId())) return NextResponse.json({ erro: "Faça login para continuar." }, { status: 401 });
  if (!isSameOrigin(request)) return NextResponse.json({ erro: "Origem não permitida." }, { status: 403 });
  if (!request.headers.get("content-type")?.includes("application/json")) {
    return NextResponse.json({ erro: "Formato inválido." }, { status: 415 });
  }
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: "Pedido inválido." }, { status: 400 });

  const { billId, acao } = parsed.data;
  if (acao === "pago") {
    const result = await markBillPaid(billId, todayISO());
    if (!result) return NextResponse.json({ erro: "Conta não encontrada." }, { status: 404 });
    revalidatePath("/", "layout");
    const next = result.next ? `A de ${monthName(monthKey(result.next.dueDate))} já está na lista.` : "Bom trabalho!";
    return NextResponse.json({ ok: true, titulo: `${result.bill.name}: paga`, mensagem: next });
  }
  const now = new Date();
  if (!(await snoozeBill(billId, now))) return NextResponse.json({ erro: "Conta não encontrada ou já paga." }, { status: 404 });
  const setting = await db.setting.findUnique({ where: { id: 1 }, select: { reminderHour: true } });
  return NextResponse.json({ ok: true, titulo: "Combinado", mensagem: `Te lembro de novo ${snoozeNotice(now, setting?.reminderHour ?? 8)}.` });
}
