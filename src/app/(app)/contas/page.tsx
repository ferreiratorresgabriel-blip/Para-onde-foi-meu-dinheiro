import { Suspense } from "react";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth/dal";
import { billsUntil } from "@/lib/consultas";
import { billStatus, dueText } from "@/lib/contas/status";
import { addDays, formatShortDate, lastDayOfMonth, todayISO } from "@/lib/datas";
import { formatBRL } from "@/lib/dinheiro";
import { BillStatusBadge } from "@/components/badges";
import { PageHeader } from "@/components/page-header";
import { ScreenSkeleton } from "@/components/skeleton";

export const metadata: Metadata = { title: "Contas" };

export default function ContasPage() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <Contas />
    </Suspense>
  );
}

async function Contas() {
  await requireUser();
  const today = todayISO();
  const in30Days = addDays(today, 30);
  const bills = await billsUntil(in30Days, addDays(today, -7));

  const open = bills.filter((bill) => !bill.paidDate);
  const weekEnd = addDays(today, 6);
  const monthEnd = lastDayOfMonth(today);
  const weekTotal = open.filter((b) => b.dueDate <= weekEnd).reduce((sum, b) => sum + b.amountCents, 0);
  const monthTotal = open.filter((b) => b.dueDate <= monthEnd).reduce((sum, b) => sum + b.amountCents, 0);

  return (
    <>
      <PageHeader subtitle="Próximos 30 dias" title="Contas a pagar" />
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-3xl bg-nevoa p-4">
          <p className="text-sm font-semibold text-texto-2">Próximos 7 dias</p>
          <p className="tabular mt-1 text-xl font-extrabold">{formatBRL(weekTotal)}</p>
        </div>
        <div className="rounded-3xl bg-nevoa p-4">
          <p className="text-sm font-semibold text-texto-2">Até o fim do mês</p>
          <p className="tabular mt-1 text-xl font-extrabold">{formatBRL(monthTotal)}</p>
        </div>
      </div>
      <ul className="mt-6 space-y-2">
        {bills.map((bill) => {
          const status = billStatus(bill, today);
          return (
            <li key={bill.id} className="flex items-center gap-3 rounded-2xl bg-nevoa px-4 py-3">
              <span className="flex-1">
                <span className="block text-base font-bold">{bill.name}</span>
                <span className="text-sm text-texto-2">
                  {formatShortDate(bill.dueDate)}, {dueText(bill, today)}
                </span>
              </span>
              <span className="flex flex-col items-end gap-1">
                <span className="tabular text-base font-bold">{formatBRL(bill.amountCents)}</span>
                <BillStatusBadge status={status} />
              </span>
            </li>
          );
        })}
      </ul>
    </>
  );
}
