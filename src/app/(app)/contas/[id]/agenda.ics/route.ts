import { NextResponse } from "next/server";
import { getSessionUserId } from "@/lib/auth/sessao";
import { billToICS, icsFileName } from "@/lib/contas/ics";
import { db } from "@/lib/db";
import { idSchema } from "@/lib/validacao";

// Arquivo .ics da conta, para abrir na agenda do celular (com alarmes).
export async function GET(request: Request, { params }: RouteContext<"/contas/[id]/agenda.ics">) {
  if (!(await getSessionUserId())) return NextResponse.redirect(new URL("/entrar", request.url));
  const id = idSchema.safeParse((await params).id);
  if (!id.success) return new NextResponse("Conta não encontrada.", { status: 404 });
  const [bill, setting] = await Promise.all([
    db.bill.findUnique({ where: { id: id.data } }),
    db.setting.findUnique({ where: { id: 1 } }),
  ]);
  if (!bill) return new NextResponse("Conta não encontrada.", { status: 404 });

  const ics = billToICS(bill, { reminderHour: setting?.reminderHour ?? 8, appUrl: new URL(request.url).origin });
  return new NextResponse(ics, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="${icsFileName(bill)}"`,
      "Cache-Control": "no-store",
    },
  });
}
