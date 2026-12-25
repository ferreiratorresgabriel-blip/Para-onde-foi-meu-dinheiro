import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, Download, FileChartColumn, FileUp, Landmark, LogOut, Sparkles, Tags, WandSparkles, type LucideIcon } from "lucide-react";
import { requireUser } from "@/lib/auth/dal";
import { countUncategorized, learnedRules } from "@/lib/consultas";
import { db } from "@/lib/db";
import { monthName, todayISO } from "@/lib/datas";
import { lastClosedMonth } from "@/lib/relatorio/aviso";
import { loadThresholds } from "@/lib/servicos/analise";
import { advisorEnabled } from "@/lib/servicos/conselheiro";
import { accountsOverview } from "@/lib/servicos/bancos";
import { pushDeviceCount, pushPublicKey } from "@/lib/servicos/push";
import { plural } from "@/lib/texto";
import { BILL_STATUS_STYLE, INCOME_STYLE, PAYMENT_METHOD_STYLE, TRAFFIC_LIGHT_STYLE, type BillStatus, type TrafficLight } from "@/lib/cores";
import { logout } from "@/app/entrar/actions";
import { BillStatusBadge } from "@/components/badges";
import { TRAFFIC_LIGHT_ICONS } from "@/components/icons";
import { PageHeader } from "@/components/page-header";
import { PushCard } from "@/components/push-card";
import { ScreenSkeleton } from "@/components/skeleton";
import { LembretesForm } from "./lembretes-form";
import { SemaforoForm } from "./semaforo-form";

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
  const [accounts, rules, uncategorized, thresholds, setting, devices, aiOn] = await Promise.all([
    accountsOverview(),
    learnedRules(),
    countUncategorized(),
    loadThresholds(),
    db.setting.findUnique({ where: { id: 1 }, select: { reminderHour: true, defaultRemindDaysBefore: true } }),
    pushDeviceCount(),
    advisorEnabled(),
  ]);
  const mismatched = accounts.filter((a) => a.reconciliation?.status === "nao-confere").length;
  const links: { href: string; label: string; hint: string; icon: LucideIcon }[] = [
    {
      href: "/conselheiro",
      label: "Conselheiro",
      hint: aiOn ? "Análise do dia e perguntas, com a Claude" : "Desligado: veja como ligar a Claude",
      icon: Sparkles,
    },
    {
      href: "/relatorio",
      label: "Relatório do mês",
      hint: `O resumo de ${monthName(lastClosedMonth(todayISO()))}, com PDF`,
      icon: FileChartColumn,
    },
    {
      href: "/bancos",
      label: "Bancos e cartões",
      hint:
        mismatched > 0
          ? `${plural(mismatched, "conta não confere", "contas não conferem")} com o banco`
          : accounts.length > 0
            ? plural(accounts.length, "conta", "contas")
            : "Nenhuma conta ainda",
      icon: Landmark,
    },
    { href: "/importar", label: "Importar extrato", hint: "Arquivo OFX ou CSV do banco", icon: FileUp },
    ...(uncategorized > 0
      ? [{ href: "/organizar", label: "Organizar", hint: plural(uncategorized, "sem categoria", "sem categoria"), icon: Tags }]
      : []),
    {
      href: "/configuracoes/regras",
      label: "Regras aprendidas",
      hint: rules.length > 0 ? plural(rules.length, "regra", "regras") : "Nenhuma ainda",
      icon: WandSparkles,
    },
  ];

  return (
    <>
      <PageHeader title="Configurações" />

      <nav aria-label="Seus dados" className="mb-8">
        <ul className="divide-y divide-linha overflow-hidden rounded-3xl bg-nevoa">
          {links.map(({ href, label, hint, icon: Icon }) => (
            <li key={href}>
              <Link href={href} className="flex items-center gap-3 px-4 py-3.5">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-white">
                  <Icon aria-hidden size={20} />
                </span>
                <span className="flex-1">
                  <span className="block text-base font-bold">{label}</span>
                  <span className="block text-sm text-texto-2">{hint}</span>
                </span>
                <ChevronRight aria-hidden size={20} className="text-texto-2" />
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <section aria-labelledby="lembretes" className="mb-8 space-y-4">
        <h2 id="lembretes" className="text-xl font-extrabold">
          Lembretes das contas
        </h2>
        <PushCard publicKey={pushPublicKey()} place="configuracoes" />
        {devices > 0 && (
          <p className="text-sm text-texto-2">
            Os lembretes vão para {plural(devices, "aparelho", "aparelhos")}. Cada celular ativa (ou desativa) o seu.
          </p>
        )}
        <div className="rounded-3xl bg-nevoa p-5">
          <LembretesForm reminderHour={setting?.reminderHour ?? 8} defaultRemindDays={setting?.defaultRemindDaysBefore ?? 1} />
        </div>
      </section>

      <section aria-labelledby="backup" className="mb-8 rounded-3xl bg-nevoa p-5">
        <h2 id="backup" className="text-xl font-extrabold">
          Backup
        </h2>
        <p className="mt-1 text-base text-texto-2">
          Um arquivo com todos os seus lançamentos, contas e categorias. Baixe uma vez por mês e guarde num lugar só seu, como o app
          Arquivos ou o Google Drive.
        </p>
        <a
          href="/configuracoes/backup"
          download
          className="mt-4 flex h-14 items-center justify-center gap-2 rounded-2xl bg-grafite text-lg font-bold text-white"
        >
          <Download aria-hidden size={22} />
          Baixar backup
        </a>
        <p className="mt-3 text-sm text-texto-2">A sua senha não vai no arquivo, mas quem o abrir consegue ver os seus gastos.</p>
      </section>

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
          <details className="mt-5 border-t border-linha pt-4">
            <summary className="cursor-pointer text-base font-bold">Ajustar quando muda de cor</summary>
            <div className="mt-4">
              <SemaforoForm greenBelowPct={thresholds.greenBelowPct} redAbovePct={thresholds.redAbovePct} />
            </div>
          </details>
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
