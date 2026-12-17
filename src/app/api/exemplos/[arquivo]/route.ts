import { getSessionUserId } from "@/lib/auth/sessao";
import { todayISO } from "@/lib/datas";
import { sampleCardCsv, sampleOfx } from "@/lib/importacao/exemplos";

/** Arquivos de exemplo para testar a importação (dados inventados). Só com login. */
export async function GET(_request: Request, context: RouteContext<"/api/exemplos/[arquivo]">) {
  if (!(await getSessionUserId())) {
    return Response.json({ erro: "Faça login para continuar." }, { status: 401 });
  }
  const { arquivo } = await context.params;
  const today = todayISO();
  if (arquivo === "extrato.ofx") {
    return new Response(sampleOfx(today), {
      headers: {
        "Content-Type": "application/x-ofx",
        "Content-Disposition": 'attachment; filename="extrato-exemplo.ofx"',
        "Cache-Control": "no-store",
      },
    });
  }
  if (arquivo === "fatura.csv") {
    return new Response(sampleCardCsv(today), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="fatura-exemplo.csv"',
        "Cache-Control": "no-store",
      },
    });
  }
  return Response.json({ erro: "Arquivo não encontrado." }, { status: 404 });
}
