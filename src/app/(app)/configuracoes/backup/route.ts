import { NextResponse } from "next/server";
import { getSessionUserId } from "@/lib/auth/sessao";
import { todayISO } from "@/lib/datas";
import { db } from "@/lib/db";
import { createBackup } from "@/lib/servicos/backup";

// Baixa uma cópia de todos os dados do app, para guardar fora do servidor.
export async function GET(request: Request) {
  if (!(await getSessionUserId())) return NextResponse.redirect(new URL("/entrar", request.url));
  const backup = await createBackup(db);
  return new NextResponse(new Uint8Array(backup), {
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": `attachment; filename="meu-dinheiro-${todayISO()}.db"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
