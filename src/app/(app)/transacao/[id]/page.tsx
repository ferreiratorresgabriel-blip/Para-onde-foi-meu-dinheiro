import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight, Trash2 } from "lucide-react";
import type { TransactionSource } from "@/generated/prisma/enums";
import { requireUser } from "@/lib/auth/dal";
import { sideOf } from "@/lib/calculos/resumo";
import { effectiveAmount } from "@/lib/calculos/dinheiro-vivo";
import { allCategories, cashCoverage, learnedRuleFor, transactionById } from "@/lib/consultas";
import { PAYMENT_METHOD_STYLE } from "@/lib/cores";
import { formatLongDate, formatShortDate } from "@/lib/datas";
import { formatBRL } from "@/lib/dinheiro";
import { idSchema } from "@/lib/validacao";
import { BackButton } from "@/components/back-button";
import { ConfirmSubmit } from "@/components/confirm-submit";
import { ScreenSkeleton } from "@/components/skeleton";
import { apagarLancamento } from "../actions";
import { CategoryPicker, type PickerGroup } from "./category-picker";

export const metadata: Metadata = { title: "Movimentação" };

const SOURCE_LABEL: Record<TransactionSource, string> = {
  MANUAL: "Lançado por você no +",
  OFX: "Extrato OFX",
  CSV: "Extrato CSV",
  OPEN_FINANCE: "Conexão com o banco",
  SEED: "Dados de exemplo",
};

export default function TransacaoPage({ params }: PageProps<"/transacao/[id]">) {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <Transacao params={params} />
    </Suspense>
  );
}

async function Transacao({ params }: { params: PageProps<"/transacao/[id]">["params"] }) {
  await requireUser();
  const id = idSchema.safeParse((await params).id);
  if (!id.success) notFound();
  const tx = await transactionById(id.data);
  if (!tx) notFound();

  const isWithdrawal = tx.paymentMethod === "WITHDRAWAL" && tx.amountCents < 0 && tx.account.type !== "CASH";
  const [categories, rule, coverage] = await Promise.all([
    allCategories(),
    tx.categoryLocked ? null : learnedRuleFor(tx.description, tx.amountCents),
    isWithdrawal ? cashCoverage() : null,
  ]);

  const side = sideOf({ amountCents: tx.amountCents, isTransfer: tx.isTransfer, categoryKind: tx.category?.kind ?? null });
  const isRefund = side === "expense" && tx.amountCents > 0;
  const kindLabel = tx.isTransfer ? "Transferência entre suas contas" : isRefund ? "Estorno de um gasto" : side === "income" ? "Ganho" : "Gasto";
  // Saque: parte dele pode já estar explicada por gastos em dinheiro lançados no "+".
  const remaining = coverage ? effectiveAmount(tx, coverage) : tx.amountCents;
  const covered = remaining - tx.amountCents;
  const simple = (c: (typeof categories)[number]) => ({ slug: c.slug, name: c.name, icon: c.icon });
  const expense = categories.filter((c) => c.kind === "EXPENSE").map(simple);
  const income = categories.filter((c) => c.kind === "INCOME").map(simple);
  const groups: PickerGroup[] =
    tx.amountCents < 0
      ? [{ title: "Categoria", categories: expense }]
      : [
          { title: "Origem do dinheiro", categories: income },
          { title: "Ou foi devolução de um gasto?", hint: "Estorno diminui o gasto daquela categoria.", categories: expense },
        ];

  const fields: { label: string; value: string }[] = [
    { label: "Data", value: formatLongDate(tx.date) },
    { label: "Conta", value: tx.source === "MANUAL" ? "Lançado à mão" : `${tx.account.name} (${tx.account.bank})` },
    { label: "Forma de pagamento", value: PAYMENT_METHOD_STYLE[tx.paymentMethod].label },
    {
      label: side === "income" ? "Origem" : "Categoria",
      value: tx.isTransfer ? "Transferência entre suas contas" : (tx.category?.name ?? "Sem categoria"),
    },
    ...(tx.installmentNumber && tx.installmentTotal
      ? [{ label: "Parcela", value: `${tx.installmentNumber} de ${tx.installmentTotal}` }]
      : []),
    { label: "Veio de", value: tx.importBatch ? `${SOURCE_LABEL[tx.source]} (${tx.importBatch.fileName})` : SOURCE_LABEL[tx.source] },
  ];

  return (
    <>
      <BackButton fallback={side === "income" ? "/ganhos" : "/gastos"} />
      <p className="text-base font-semibold text-texto-2">{kindLabel}</p>
      <p className={`tabular text-[2.5rem] font-extrabold leading-tight tracking-tight ${side === "income" ? "text-ganho-tinta" : ""}`}>
        {tx.amountCents > 0 ? "+ " : ""}
        {formatBRL(Math.abs(tx.amountCents))}
      </p>
      <h1 className="mt-1 break-words text-xl font-bold">{tx.description}</h1>

      <dl className="mt-5 divide-y divide-linha rounded-3xl bg-nevoa px-5">
        {fields.map((field) => (
          <div key={field.label} className="flex justify-between gap-4 py-3">
            <dt className="text-base text-texto-2">{field.label}</dt>
            <dd className="text-right text-base font-semibold">{field.value}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-4 space-y-3 text-base leading-relaxed">
        {tx.transferPeer && (
          <Link href={`/transacao/${tx.transferPeer.id}`} className="flex items-center gap-3 rounded-2xl bg-nevoa px-4 py-3">
            <span className="flex-1">
              A outra ponta está em <strong>{tx.transferPeer.account.name}</strong>, em {formatShortDate(tx.transferPeer.date)}.
            </span>
            <ChevronRight aria-hidden size={20} />
          </Link>
        )}
        {covered > 0 && (
          <p className="rounded-2xl bg-nevoa px-4 py-3">
            {formatBRL(covered)} deste saque já aparecem nos gastos em dinheiro que você lançou. Só{" "}
            {formatBRL(Math.abs(remaining))} contam como Saques.
          </p>
        )}
        {!tx.isTransfer && (
          <p className="text-texto-2">
            {tx.categoryLocked
              ? "Você escolheu esta categoria."
              : rule
                ? `Categoria pela regra que o app aprendeu com você ("${rule.pattern}").`
                : tx.category
                  ? "Categoria escolhida automaticamente pela descrição."
                  : "Ainda sem categoria: escolha abaixo e o app aprende."}{" "}
            {rule && (
              <Link href="/configuracoes/regras" className="font-bold text-grafite underline underline-offset-2">
                Ver regras
              </Link>
            )}
          </p>
        )}
      </div>

      <section aria-labelledby="mudar" className="mt-8">
        <h2 id="mudar" className="mb-3 text-lg font-extrabold">
          {tx.category || tx.isTransfer ? "Mudar a categoria" : "Escolher a categoria"}
        </h2>
        <CategoryPicker
          id={tx.id}
          current={tx.category?.slug ?? null}
          isTransfer={tx.isTransfer}
          groups={groups}
          income={tx.amountCents > 0}
        />
      </section>

      {tx.source === "MANUAL" && (
        <form action={apagarLancamento} className="mt-8">
          <input type="hidden" name="id" value={tx.id} />
          <ConfirmSubmit
            label="Apagar lançamento"
            question="Apagar este lançamento?"
            confirmLabel="Apagar"
            icon={<Trash2 aria-hidden size={20} />}
          />
        </form>
      )}
    </>
  );
}
