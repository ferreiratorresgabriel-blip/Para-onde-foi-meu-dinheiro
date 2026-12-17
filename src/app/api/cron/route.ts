import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { cronSecret } from "@/lib/config";
import { runScheduledJobs } from "@/lib/servicos/tarefas";

// Rota para um agendador externo (cron do servidor, GitHub Actions, cron-job.org...) rodar
// as tarefas automáticas: bancos (Open Finance), lembretes de contas e aviso do relatório.
// Proteção: cabeçalho "Authorization: Bearer <CRON_SECRET>". Sem CRON_SECRET no .env, fica desligada.

function sameSecret(received: string, expected: string): boolean {
  const a = createHash("sha256").update(received).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

async function handle(request: Request) {
  const secret = cronSecret();
  if (!secret) {
    return NextResponse.json({ erro: "Rota desligada: defina CRON_SECRET no .env (veja o README)." }, { status: 503 });
  }
  if (!sameSecret(request.headers.get("authorization") ?? "", `Bearer ${secret}`)) {
    return NextResponse.json({ erro: "Não autorizado." }, { status: 401 });
  }
  const summary = await runScheduledJobs(new Date());
  return NextResponse.json(summary, { headers: { "Cache-Control": "no-store" } });
}

export const GET = handle;
export const POST = handle;
