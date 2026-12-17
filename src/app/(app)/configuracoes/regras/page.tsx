import { Suspense } from "react";
import type { Metadata } from "next";
import { ArrowLeftRight } from "lucide-react";
import { requireUser } from "@/lib/auth/dal";
import { learnedRules } from "@/lib/consultas";
import { BackButton } from "@/components/back-button";
import { ConfirmSubmit } from "@/components/confirm-submit";
import { CategoryIcon } from "@/components/icons";
import { PageHeader } from "@/components/page-header";
import { ScreenSkeleton } from "@/components/skeleton";
import { apagarRegra } from "./actions";

export const metadata: Metadata = { title: "Regras aprendidas" };

export default function RegrasPage() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <Regras />
    </Suspense>
  );
}

async function Regras() {
  await requireUser();
  const rules = await learnedRules();

  return (
    <>
      <BackButton fallback="/configuracoes" />
      <PageHeader title="Regras aprendidas" />
      <p className="mb-5 text-base leading-relaxed text-texto-2">
        Cada vez que você corrige uma categoria, o app guarda as palavras principais da descrição e faz igual nas próximas.
        Esquecer uma regra devolve as movimentações dela para a escolha automática (as que você mesmo escolheu não mudam).
      </p>

      {rules.length === 0 ? (
        <p className="rounded-3xl bg-nevoa p-5 text-lg">Nenhuma regra ainda. Corrija uma categoria e ela aparece aqui.</p>
      ) : (
        <ul className="space-y-3">
          {rules.map((rule) => (
            <li key={rule.id} className="rounded-3xl bg-nevoa p-4">
              <p className="text-sm text-texto-2">{rule.direction === "OUT" ? "Quando sair dinheiro com" : "Quando entrar dinheiro com"}</p>
              <p className="break-words text-lg font-extrabold">&ldquo;{rule.pattern}&rdquo;</p>
              <p className="mt-2 flex items-center gap-2 text-base font-semibold">
                {rule.isTransfer ? <ArrowLeftRight aria-hidden size={20} /> : <CategoryIcon name={rule.category?.icon} size={20} />}
                {rule.isTransfer ? "Transferência entre suas contas" : (rule.category?.name ?? "Sem categoria")}
              </p>
              <form action={apagarRegra} className="mt-3">
                <input type="hidden" name="id" value={rule.id} />
                <ConfirmSubmit label="Esquecer regra" question="Esquecer esta regra?" confirmLabel="Esquecer" />
              </form>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
