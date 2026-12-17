import "server-only";
// Relógio interno: chama as tarefas automáticas de tempos em tempos enquanto o servidor
// está ligado. Em hospedagens que "dormem", use também a rota /api/cron (veja o README).
import { automaticJobsEnabled, jobIntervalMinutes } from "@/lib/config";
import { runScheduledJobs } from "./tarefas";

const KEY = Symbol.for("para-onde-foi.agendador");
type WithScheduler = typeof globalThis & { [KEY]?: NodeJS.Timeout };

export function startScheduler() {
  const scope = globalThis as WithScheduler;
  if (scope[KEY] || !automaticJobsEnabled()) return;
  const tick = () => {
    runScheduledJobs().catch(() => console.warn("Tarefas automáticas: falhou; tento de novo no próximo ciclo."));
  };
  scope[KEY] = setInterval(tick, jobIntervalMinutes() * 60_000);
  scope[KEY].unref();
  // A primeira rodada logo depois de ligar o servidor.
  setTimeout(tick, 20_000).unref();
}
