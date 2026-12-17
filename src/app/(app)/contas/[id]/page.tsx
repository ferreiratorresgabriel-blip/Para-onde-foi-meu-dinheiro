import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CalendarPlus, ExternalLink, Trash2 } from "lucide-react";
import { requireUser } from "@/lib/auth/dal";
import { googleCalendarUrl } from "@/lib/contas/ics";
import { billStatus, dueText } from "@/lib/contas/status";
import { daysBetween, formatLongDate, formatShortDate, todayISO, weekdayName } from "@/lib/datas";
import { db } from "@/lib/db";
import { formatBRL } from "@/lib/dinheiro";
import { requestOrigin } from "@/lib/endereco";
import { capitalize, plural } from "@/lib/texto";
import { idSchema } from "@/lib/validacao";
import { BackButton } from "@/components/back-button";
import { BillStatusBadge } from "@/components/badges";
import { ConfirmSubmit } from "@/components/confirm-submit";
import { ScreenSkeleton } from "@/components/skeleton";
import { apagarContaAPagar } from "../actions";
import { BillForm } from "../bill-form";
import { BillActions } from "./bill-actions";

export const metadata: Metadata = { title: "Conta a pagar" };

export default function ContaAPagarPage({ params, searchParams }: PageProps<"/contas/[id]">) {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <ContaAPagar params={params} searchParams={searchParams} />
    </Suspense>
  );
}

const KIND_LABEL = {
  BOLETO: "Boleto",
  CARD_BILL: "Fatura do cartão",
  INSTALLMENT: "Parcela",
  SUBSCRIPTION: "Assinatura",
  FIXED: "Conta fixa",
} as const;

async function ContaAPagar({
  params,
  searchParams,
}: {
  params: PageProps<"/contas/[id]">["params"];
  searchParams: PageProps<"/contas/[id]">["searchParams"];
}) {
  await requireUser();
  const id = idSchema.safeParse((await params).id);
  if (!id.success) notFound();
  const query = await searchParams;
  const [bill, setting] = await Promise.all([
    db.bill.findUnique({ where: { id: id.data } }),
    db.setting.findUnique({ where: { id: 1 }, select: { reminderHour: true, defaultRemindDaysBefore: true } }),
  ]);
  if (!bill) notFound();
  const payment = bill.paidTransactionId
    ? await db.transaction.findUnique({ where: { id: bill.paidTransactionId }, include: { account: { select: { name: true } } } })
    : null;

  const today = todayISO();
  const status = billStatus(bill, today);
  const open = !bill.paidDate;
  const reminderHour = setting?.reminderHour ?? 8;
  const daysLeft = daysBetween(today, bill.dueDate);
  const remindersRunning = bill.notify && daysLeft <= Math.max(bill.remindDaysBefore, 0);
  const googleUrl = googleCalendarUrl(bill, { reminderHour, appUrl: await requestOrigin() });

  const reminderText = !bill.notify
    ? "Desligado"
    : bill.remindDaysBefore === 0
      ? `No dia, às ${reminderHour}h`
      : `${plural(bill.remindDaysBefore, "dia", "dias")} antes e no dia, às ${reminderHour}h`;
  // Os alarmes do arquivo .ics: no dia e, se a conta avisa antes, também com essa antecedência.
  const alarmWhen = bill.remindDaysBefore > 0 ? `${plural(bill.remindDaysBefore, "dia", "dias")} antes e no dia` : "no dia";

  return (
    <>
      <BackButton fallback="/contas" />
      <div>
        <BillStatusBadge status={status} />
      </div>
      <h1 className="mt-2 break-words text-[2rem] font-extrabold leading-tight tracking-tight">{bill.name}</h1>
      <p className="tabular mt-1 text-4xl font-extrabold tracking-tight">{formatBRL(bill.amountCents)}</p>
      <p className="mt-2 text-base text-texto-2">
        {capitalize(dueText(bill, today))}: {weekdayName(bill.dueDate)}, {dateWithoutCurrentYear(bill.dueDate, today)}.
      </p>

      <div className="mt-6">
        <BillActions billId={bill.id} open={open} canSnooze={remindersRunning} fromReminder={open && query.de === "lembrete"} />
      </div>

      {!open && (
        <div className="mt-4 rounded-3xl bg-nevoa p-5">
          <p className="text-base font-bold">Paga em {formatShortDate(bill.paidDate!)}</p>
          <p className="mt-1 text-base leading-relaxed text-texto-2">
            {payment
              ? `No extrato: ${payment.description}, ${formatBRL(Math.abs(payment.amountCents))} em ${payment.account.name}, ${formatShortDate(payment.date)}.`
              : "Ainda não achei o pagamento no extrato. Quando ele chegar numa importação, eu ligo os dois sozinho."}
          </p>
        </div>
      )}

      <dl className="mt-6 divide-y divide-linha rounded-3xl bg-nevoa px-5">
        <Detail label="Repete" value={bill.recurring ? `Todo mês, dia ${bill.dueDay ?? Number(bill.dueDate.slice(8))}` : "Só desta vez"} />
        <Detail label="Lembrete" value={reminderText} />
        <Detail label="Tipo" value={KIND_LABEL[bill.kind]} />
      </dl>

      <section aria-labelledby="agenda" className="mt-8">
        <h2 id="agenda" className="text-xl font-extrabold">
          Pôr na agenda
        </h2>
        <p className="mt-1 text-base text-texto-2">
          Vem com alarme {alarmWhen}, às {reminderHour}h{bill.recurring ? ", e se repete todo mês" : ""}.
        </p>
        <div className="mt-3 space-y-2">
          <a
            href={`/contas/${bill.id}/agenda.ics`}
            download
            className="flex h-14 items-center justify-center gap-2 rounded-2xl bg-nevoa text-lg font-bold"
          >
            <CalendarPlus aria-hidden size={22} />
            Baixar para a agenda do celular
          </a>
          <a
            href={googleUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex h-14 items-center justify-center gap-2 rounded-2xl bg-nevoa text-lg font-bold"
          >
            <ExternalLink aria-hidden size={22} />
            Abrir no Google Agenda
          </a>
        </div>
        <p className="mt-2 text-sm text-texto-2">No Google Agenda, o aviso segue o padrão que você usa lá.</p>
      </section>

      <details className="mt-8 rounded-3xl border-2 border-linha p-5">
        <summary className="cursor-pointer text-lg font-extrabold">Editar conta</summary>
        <div className="mt-5">
          <BillForm
            defaultRemindDays={setting?.defaultRemindDaysBefore ?? 1}
            bill={{
              id: bill.id,
              name: bill.name,
              amountCents: bill.amountCents,
              dueDate: bill.dueDate,
              recurring: bill.recurring,
              notify: bill.notify,
              remindDaysBefore: bill.remindDaysBefore,
              isCardBill: bill.kind === "CARD_BILL",
            }}
          />
        </div>
      </details>

      <form action={apagarContaAPagar} className="mt-4">
        <input type="hidden" name="id" value={bill.id} />
        <ConfirmSubmit
          label="Apagar conta"
          question={bill.recurring ? "Apagar esta conta? As dos próximos meses que já estão na lista continuam lá." : "Apagar esta conta?"}
          confirmLabel="Apagar"
          icon={<Trash2 aria-hidden size={20} />}
        />
      </form>
    </>
  );
}

/** "22 de dezembro" (o ano só aparece quando não é o deste ano). */
function dateWithoutCurrentYear(date: string, today: string): string {
  const text = formatLongDate(date);
  return date.slice(0, 4) === today.slice(0, 4) ? text.replace(/ de \d{4}$/, "") : text;
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4 py-3.5 text-base">
      <dt className="text-texto-2">{label}</dt>
      <dd className="text-right font-bold">{value}</dd>
    </div>
  );
}
