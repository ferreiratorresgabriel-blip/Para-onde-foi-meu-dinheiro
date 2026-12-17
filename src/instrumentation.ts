// Roda uma vez quando o servidor do Next liga: inicia o relógio das tarefas automáticas
// (lembretes de contas e, nas próximas etapas, relatório do mês e sincronização dos bancos).
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  const { startScheduler } = await import("./lib/servicos/agendador");
  startScheduler();
}
