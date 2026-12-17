import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";
import { requireUser } from "@/lib/auth/dal";
import { billCalendar } from "@/lib/contas/calendario";
import { billTotals, groupBillsForList } from "@/lib/contas/lista";
import { addDays, lastDayOfMonth, todayISO } from "@/lib/datas";
import { db } from "@/lib/db";
import { formatBRL } from "@/lib/dinheiro";
import { billSuggestions, billsForList, loadWeekCoverage } from "@/lib/servicos/contas";
import { pushPublicKey } from "@/lib/servicos/push";
import { plural } from "@/lib/texto";
import { idSchema } from "@/lib/validacao";
import { CoverageAlert } from "@/components/coverage-alert";
import { PageHeader } from "@/components/page-header";
import { PushCard } from "@/components/push-card";
import { ScreenSkeleton } from "@/components/skeleton";
import { BillCalendar } from "./calendar";
import { BillList } from "./bill-list";
import { CreatedNotice } from "./created-notice";
import { SuggestionList } from "./suggestion-list";

export const metadata: Metadata = { title: "Contas" };

const CALENDAR_DAYS = 30;

export default function ContasPage({ searchParams }: PageProps<"/contas">) {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <Contas searchParams={searchParams} />
    </Suspense>
  );
}

async function Contas({ searchParams }: { searchParams: PageProps<"/contas">["searchParams"] }) {
  await requireUser();
  const today = todayISO();
  const query = await searchParams;
  const [bills, suggestions, coverage] = await Promise.all([billsForList(today, CALENDAR_DAYS), billSuggestions(today), loadWeekCoverage(today)]);

  const totals = billTotals(bills, today, lastDayOfMonth(today));
  const groups = groupBillsForList(bills, today);
  const calendar = billCalendar(today, bills, CALENDAR_DAYS);
  const created = await createdMessage(query.criada);
  const newButton = (
    <Link href="/contas/nova" className="flex h-12 shrink-0 items-center gap-1.5 rounded-full bg-grafite pl-3 pr-4 text-base font-bold text-white">
      <Plus aria-hidden size={22} strokeWidth={2.6} />
      Nova conta
    </Link>
  );

  if (bills.length === 0) {
    return (
      <>
        <PageHeader subtitle="Suas contas" title="A pagar" action={newButton} />
        <div className="rounded-3xl bg-nevoa p-6">
          <p className="text-lg font-extrabold">Nenhuma conta por aqui</p>
          <p className="mt-1 text-base leading-relaxed text-texto-2">
            Cadastre luz, aluguel, internet, a fatura do cartão... Eu aviso antes de cada uma vencer e mostro quanto sai em cada semana.
          </p>
          <Link href="/contas/nova" className="mt-5 flex h-14 items-center justify-center rounded-2xl bg-grafite text-lg font-bold text-white">
            Cadastrar a primeira conta
          </Link>
        </div>
        {suggestions.length > 0 && <SuggestionList items={suggestions} />}
        {created && <CreatedNotice message={created} />}
      </>
    );
  }

  return (
    <>
      <PageHeader subtitle="Suas contas" title="A pagar" action={newButton} />

      {coverage && coverage.shortfallCents > 0 && (
        <div className="mb-4">
          <CoverageAlert coverage={coverage} />
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        <TotalCard
          label="Próximos 7 dias"
          cents={totals.weekCents}
          note={totals.overdueCents > 0 ? `Inclui ${formatBRL(totals.overdueCents)} atrasado` : plural(totals.weekCount, "conta", "contas")}
        />
        <TotalCard label="Até o fim do mês" cents={totals.monthCents} note={plural(totals.monthCount, "conta", "contas")} />
      </div>

      <div className="mt-4 empty:hidden">
        <PushCard publicKey={pushPublicKey()} place="contas" />
      </div>

      <BillCalendar weeks={calendar.weeks} openCents={calendar.openCents} until={addDays(today, CALENDAR_DAYS - 1)} />

      <section aria-labelledby="lista" className="mt-8">
        <h2 id="lista" className="text-xl font-extrabold">
          Todas as contas
        </h2>
        <BillList groups={groups} />
      </section>

      {suggestions.length > 0 && <SuggestionList items={suggestions} />}
      {created && <CreatedNotice message={created} />}
    </>
  );
}

function TotalCard({ label, cents, note }: { label: string; cents: number; note: string }) {
  return (
    <div className="rounded-3xl bg-nevoa p-4">
      <p className="text-sm font-semibold text-texto-2">{label}</p>
      <p className="tabular mt-1 text-xl font-extrabold tracking-tight">{formatBRL(cents)}</p>
      <p className="mt-0.5 text-sm text-texto-2">{note}</p>
    </div>
  );
}

/** Mensagem depois do cadastro rápido (?criada=ID). */
async function createdMessage(value: string | string[] | undefined): Promise<string | null> {
  const id = idSchema.safeParse(value);
  if (!id.success) return null;
  const bill = await db.bill.findUnique({ where: { id: id.data } });
  if (!bill) return null;
  if (bill.paidDate) return `${bill.name} entrou já como paga: achei o pagamento no extrato.`;
  if (!bill.notify) return `${bill.name} entrou na lista.`;
  const when =
    bill.remindDaysBefore === 0 ? "no dia do vencimento" : bill.remindDaysBefore === 1 ? "1 dia antes" : `${bill.remindDaysBefore} dias antes`;
  return `${bill.name} entrou na lista. Vou te lembrar ${when}.`;
}
