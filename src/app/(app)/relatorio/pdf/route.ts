import { NextResponse } from "next/server";
import { getSessionUserId } from "@/lib/auth/sessao";
import { todayISO } from "@/lib/datas";
import { lastClosedMonth } from "@/lib/relatorio/aviso";
import { reportToPdf } from "@/lib/relatorio/pdf";
import { loadMonthlyReport } from "@/lib/servicos/relatorio";
import { monthFromQuery } from "@/lib/validacao";

// O relatório do mês em PDF, para guardar, imprimir ou mandar para alguém.
// Abre no próprio leitor de PDF do celular (inline); o nome do arquivo vem pronto para salvar.
export async function GET(request: Request) {
  if (!(await getSessionUserId())) return NextResponse.redirect(new URL("/entrar", request.url));
  const today = todayISO();
  const month = monthFromQuery(new URL(request.url).searchParams.get("mes"), lastClosedMonth(today));
  const report = await loadMonthlyReport(month, today);
  if (!report) return new NextResponse("Ainda não há movimentações neste mês.", { status: 404 });

  const pdf = reportToPdf(report, today);
  return new NextResponse(Buffer.from(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="relatorio-${month}.pdf"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
