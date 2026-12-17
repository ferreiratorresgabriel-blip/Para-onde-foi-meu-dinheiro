import { Suspense } from "react";
import type { Metadata } from "next";
import { LogOut } from "lucide-react";
import { requireUser } from "@/lib/auth/dal";
import { BILL_STATUS_STYLE, INCOME_STYLE, PAYMENT_METHOD_STYLE, TRAFFIC_LIGHT_STYLE, type BillStatus, type TrafficLight } from "@/lib/cores";
import { logout } from "@/app/entrar/actions";
import { BillStatusBadge } from "@/components/badges";
import { TRAFFIC_LIGHT_ICONS } from "@/components/icons";
import { PageHeader } from "@/components/page-header";
import { ScreenSkeleton } from "@/components/skeleton";

export const metadata: Metadata = { title: "Configurações" };

export default function ConfiguracoesPage() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <Configuracoes />
    </Suspense>
  );
}

const LIGHTS: TrafficLight[] = ["verde", "amarelo", "vermelho", "aprendendo"];
const STATUSES: BillStatus[] = ["a-vencer", "vence-hoje", "atrasada", "paga"];

async function Configuracoes() {
  await requireUser();
  return (
    <>
      <PageHeader title="Configurações" />

      <section aria-labelledby="cores" className="space-y-4">
        <h2 id="cores" className="text-xl font-extrabold">O que cada cor quer dizer</h2>

        <div className="rounded-3xl bg-nevoa p-5">
          <h3 className="text-base font-bold">Semáforo dos gastos</h3>
          <p className="mt-1 text-sm text-texto-2">Cada gasto é comparado com a sua própria média, não com valores fixos.</p>
          <ul className="mt-4 space-y-3">
            {LIGHTS.map((light) => {
              const style = TRAFFIC_LIGHT_STYLE[light];
              const Icon = TRAFFIC_LIGHT_ICONS[light];
              return (
                <li key={light} className="flex items-center gap-3">
                  <span className={`flex size-10 shrink-0 items-center justify-center rounded-full ${style.soft} ${style.text}`} aria-hidden>
                    <Icon size={20} strokeWidth={2.6} />
                  </span>
                  <span>
                    <span className="block text-base font-bold">{style.label}</span>
                    <span className="block text-sm text-texto-2">{style.meaning}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="rounded-3xl bg-nevoa p-5">
          <h3 className="text-base font-bold">Ganhos</h3>
          <p className={`mt-3 inline-flex rounded-full px-3 py-1 text-sm font-semibold ${INCOME_STYLE.soft} ${INCOME_STYLE.text}`}>
            Azul: {INCOME_STYLE.meaning.toLowerCase()}
          </p>
        </div>

        <div className="rounded-3xl bg-nevoa p-5">
          <h3 className="text-base font-bold">Contas a pagar</h3>
          <ul className="mt-3 flex flex-wrap gap-2">
            {STATUSES.map((status) => (
              <li key={status}>
                <BillStatusBadge status={status} />
                <span className="sr-only">{BILL_STATUS_STYLE[status].label}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-3xl bg-nevoa p-5">
          <h3 className="text-base font-bold">Formas de pagamento</h3>
          <p className="mt-1 text-sm text-texto-2">Aparecem só nos gráficos.</p>
          <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2">
            {Object.entries(PAYMENT_METHOD_STYLE).map(([method, style]) => (
              <li key={method} className="flex items-center gap-2 text-sm font-semibold">
                <span className={`size-3 shrink-0 rounded-full ${style.dot}`} aria-hidden />
                {style.label}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <form action={logout} className="mt-8">
        <button type="submit" className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-nevoa text-lg font-bold">
          <LogOut aria-hidden size={22} />
          Sair
        </button>
      </form>
    </>
  );
}
