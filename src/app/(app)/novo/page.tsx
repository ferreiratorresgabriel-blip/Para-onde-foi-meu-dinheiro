import { Suspense } from "react";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth/dal";
import { allCategories } from "@/lib/consultas";
import { todayISO } from "@/lib/datas";
import { db } from "@/lib/db";
import { activeAccounts } from "@/lib/servicos/bancos";
import { loadRules } from "@/lib/servicos/classificacao";
import { loadEntryMemory } from "@/lib/servicos/lancamentos";
import { ScreenSkeleton } from "@/components/skeleton";
import { EntryForm, type EntryCategory } from "./entry-form";

export const metadata: Metadata = { title: "Lançar um valor" };

export default function NovoPage({ searchParams }: PageProps<"/novo">) {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <Novo searchParams={searchParams} />
    </Suspense>
  );
}

// ?tipo= vem dos atalhos do ícone; ?texto= vem do app Atalhos do iPhone. O texto só preenche
// a tela: salvar é sempre um toque seu.
async function Novo({ searchParams }: { searchParams: PageProps<"/novo">["searchParams"] }) {
  await requireUser();
  const query = await searchParams;
  const [categories, memory, rules, accounts] = await Promise.all([allCategories(), loadEntryMemory(), loadRules(db), activeAccounts()]);
  // Com extrato ou Open Finance, Pix e cartão já chegam sozinhos: aqui se lança só o dinheiro vivo.
  const hasBank = accounts.some((account) => account.type !== "CASH");
  const simple = (c: (typeof categories)[number]): EntryCategory => ({ slug: c.slug, name: c.name, icon: c.icon });

  return (
    <>
      <h1 className="mb-5 text-[1.75rem] font-extrabold leading-tight tracking-tight">Lançar um valor</h1>
      <EntryForm
        today={todayISO()}
        expense={categories.filter((c) => c.kind === "EXPENSE" && c.slug !== "saques").map(simple)}
        income={categories.filter((c) => c.kind === "INCOME").map(simple)}
        memory={memory}
        rules={rules}
        defaultMethod={hasBank ? "CASH" : "PIX"}
        initialKind={query.tipo === "ganho" || query.tipo === "gasto" ? query.tipo : undefined}
        initialText={typeof query.texto === "string" ? query.texto.slice(0, 160) : ""}
      />
      {hasBank && (
        <p className="mt-8 rounded-3xl bg-nevoa p-4 text-base">
          Você já traz movimentações do banco. Lance aqui só o que não aparece no extrato, como dinheiro vivo, para nada contar duas
          vezes.
        </p>
      )}
    </>
  );
}
