"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { ArrowLeftRight, CircleCheck, FileText, FileUp, Info, Repeat2, Tags } from "lucide-react";
import type { AccountType } from "@/generated/prisma/enums";
import { formatShortDate } from "@/lib/datas";
import { formatBRL } from "@/lib/dinheiro";
import type { ImportPreview } from "@/lib/servicos/importar";
import { plural } from "@/lib/texto";
import { ErrorNote, inputOnCardClass } from "@/components/form-parts";
import { ReconciliationChip } from "@/components/reconciliation-chip";
import { analisar, importar, type ImportOutcome } from "./actions";

export type ImportAccount = { id: number; name: string; bank: string; typeLabel: string };

type Choice = { kind: "existing"; id: number } | { kind: "new" } | null;
type Invert = "auto" | "sim" | "nao";

const NEW_ACCOUNT_TYPES: { value: AccountType; label: string }[] = [
  { value: "CHECKING", label: "Conta corrente" },
  { value: "CREDIT_CARD", label: "Cartão de crédito" },
  { value: "SAVINGS", label: "Poupança" },
  { value: "INVESTMENT", label: "Investimentos" },
];

const MAX_BYTES = 5 * 1024 * 1024;

/**
 * Importar extrato em três passos na mesma tela: escolher o arquivo, conferir a prévia
 * (e de qual conta ele é) e importar. O arquivo fica só na memória do navegador até lá.
 */
export function ImportFlow({
  accounts,
  preselectedId,
  showExamples,
}: {
  accounts: ImportAccount[];
  preselectedId: number | null;
  showExamples: boolean;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [choice, setChoice] = useState<Choice>(preselectedId ? { kind: "existing", id: preselectedId } : null);
  const [newName, setNewName] = useState("");
  const [newBank, setNewBank] = useState("");
  const [newType, setNewType] = useState<AccountType>("CHECKING");
  const [invert, setInvert] = useState<Invert>("auto");
  const [includeSimilar, setIncludeSimilar] = useState(false);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [result, setResult] = useState<ImportOutcome | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [importing, setImporting] = useState(false);

  function formData(next: { file: File; choice: Choice; type: AccountType; invert: Invert; similar: boolean }) {
    const data = new FormData();
    data.set("arquivo", next.file);
    if (next.choice?.kind === "existing") {
      data.set("conta", "existente");
      data.set("contaId", String(next.choice.id));
    } else if (next.choice?.kind === "new") {
      data.set("conta", "nova");
      // Na prévia o nome ainda pode estar vazio; ele só é exigido na hora de importar.
      data.set("nome", newName.trim() || "Nova conta");
      data.set("banco", newBank.trim() || "Banco");
      data.set("tipo", next.type);
    } else {
      data.set("conta", "nenhuma");
    }
    data.set("inverter", next.invert);
    data.set("parecidas", next.similar ? "1" : "0");
    return data;
  }

  function analyze(changes: { file?: File; choice?: Choice; type?: AccountType; invert?: Invert }) {
    const nextFile = changes.file ?? file;
    if (!nextFile) return;
    const nextChoice = changes.choice !== undefined ? changes.choice : choice;
    const nextType = changes.type ?? newType;
    const nextInvert = changes.invert ?? invert;
    setError(null);
    startTransition(async () => {
      const response = await analisar(formData({ file: nextFile, choice: nextChoice, type: nextType, invert: nextInvert, similar: false }));
      if (!response.ok) {
        setError(response.error);
        return;
      }
      const found = response.preview;
      setPreview(found);
      if (nextChoice === null) {
        if (found.accountId) {
          setChoice({ kind: "existing", id: found.accountId });
        } else if (accounts.length === 0) {
          setChoice({ kind: "new" });
          setNewName(found.suggestedBank ?? "");
          setNewBank(found.suggestedBank ?? "");
          setNewType(found.isCard ? "CREDIT_CARD" : "CHECKING");
        }
      }
    });
  }

  function pickFile(picked: File | undefined) {
    if (!picked) return;
    setResult(null);
    setPreview(null);
    setIncludeSimilar(false);
    setInvert("auto");
    if (picked.size > MAX_BYTES) {
      setFile(null);
      setError("O arquivo passa de 5 MB. Exporte um período menor (até alguns meses).");
      return;
    }
    setFile(picked);
    analyze({ file: picked });
  }

  function runImport() {
    if (!file || !choice) return;
    if (choice.kind === "new" && !newName.trim()) {
      setError("Dê um nome para a conta nova.");
      return;
    }
    setError(null);
    setImporting(true);
    startTransition(async () => {
      const response = await importar(formData({ file, choice, type: newType, invert, similar: includeSimilar }));
      setImporting(false);
      if (!response.ok) {
        setError(response.error);
        return;
      }
      setResult(response.result);
    });
  }

  function reset() {
    setFile(null);
    setPreview(null);
    setResult(null);
    setError(null);
    setChoice(preselectedId ? { kind: "existing", id: preselectedId } : null);
    setInvert("auto");
    setIncludeSimilar(false);
  }

  if (result) return <ImportDone result={result} onAnother={reset} />;

  const fileInput = (
    <input
      id="arquivo"
      type="file"
      className="sr-only"
      onChange={(event) => {
        pickFile(event.target.files?.[0]);
        event.target.value = "";
      }}
    />
  );

  if (!preview) {
    return (
      <div className="space-y-5">
        {fileInput}
        <label
          htmlFor="arquivo"
          aria-busy={pending}
          className="flex cursor-pointer flex-col items-center gap-3 rounded-3xl border-2 border-dashed border-nevoa-forte bg-nevoa px-6 py-10 text-center"
        >
          <span className="flex size-16 items-center justify-center rounded-full bg-white">
            <FileUp aria-hidden size={30} />
          </span>
          <span className="text-xl font-extrabold">{pending ? "Lendo o arquivo..." : "Escolher arquivo"}</span>
          <span className="text-base text-texto-2">OFX ou CSV, até 5 MB</span>
        </label>
        <ErrorNote message={error} />
        <div className="rounded-3xl bg-nevoa p-5">
          <h2 className="text-base font-bold">Onde consigo o arquivo?</h2>
          <p className="mt-1 text-base leading-relaxed text-texto-2">
            No app ou no site do banco, abra o extrato (ou a fatura do cartão) e procure por <strong>Exportar</strong> ou{" "}
            <strong>Compartilhar</strong>. Escolha OFX, se tiver; se não, CSV. O arquivo não fica guardado: só as movimentações.
          </p>
        </div>
        {showExamples && (
          <p className="text-sm text-texto-2">
            Para testar: baixe um{" "}
            <a href="/api/exemplos/extrato.ofx" download className="font-bold text-grafite underline underline-offset-2">
              extrato de exemplo
            </a>{" "}
            e uma{" "}
            <a href="/api/exemplos/fatura.csv" download className="font-bold text-grafite underline underline-offset-2">
              fatura de exemplo
            </a>
            .
          </p>
        )}
      </div>
    );
  }

  const count = preview.newCount + (includeSimilar ? preview.similarCount : 0);
  const inflow = preview.newTotals.inflowCents + (includeSimilar ? preview.similarTotals.inflowCents : 0);
  const outflow = preview.newTotals.outflowCents + (includeSimilar ? preview.similarTotals.outflowCents : 0);
  const isCardAccount = preview.accountType === "CREDIT_CARD";
  const recognized = choice?.kind === "existing" && preview.accountId === choice.id && preselectedId !== choice.id;

  return (
    <div className="space-y-5" aria-busy={pending}>
      {fileInput}
      <div className="flex items-center gap-3 rounded-2xl bg-nevoa px-4 py-3">
        <FileText aria-hidden size={22} className="shrink-0" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-base font-bold">{file?.name}</span>
          <span className="block text-sm text-texto-2">{preview.formatLabel}</span>
        </span>
        <label htmlFor="arquivo" className="flex h-11 cursor-pointer items-center rounded-full bg-white px-3 text-sm font-bold">
          Trocar
        </label>
      </div>

      <fieldset className="rounded-3xl bg-nevoa p-5">
        <legend className="sr-only">De qual conta é este extrato?</legend>
        <p aria-hidden className="text-lg font-extrabold">De qual conta é este extrato?</p>
        <div className="mt-3 space-y-2">
          {accounts.map((account) => (
            <label key={account.id} className="flex min-h-14 cursor-pointer items-center gap-3 rounded-2xl bg-white px-4 py-2">
              <input
                type="radio"
                name="conta"
                className="size-5 accent-grafite"
                checked={choice?.kind === "existing" && choice.id === account.id}
                onChange={() => {
                  const next: Choice = { kind: "existing", id: account.id };
                  setChoice(next);
                  analyze({ choice: next });
                }}
              />
              <span className="flex-1">
                <span className="block text-base font-bold">{account.name}</span>
                <span className="block text-sm text-texto-2">
                  {account.bank} · {account.typeLabel}
                  {recognized && choice?.id === account.id ? " · reconhecida pelo arquivo" : ""}
                </span>
              </span>
            </label>
          ))}
          <label className="flex min-h-14 cursor-pointer items-center gap-3 rounded-2xl bg-white px-4 py-2">
            <input
              type="radio"
              name="conta"
              className="size-5 accent-grafite"
              checked={choice?.kind === "new"}
              onChange={() => {
                const next: Choice = { kind: "new" };
                const type = preview.isCard ? "CREDIT_CARD" : newType;
                setChoice(next);
                setNewType(type);
                if (!newBank && preview.suggestedBank) {
                  setNewBank(preview.suggestedBank);
                  setNewName(preview.suggestedBank);
                }
                analyze({ choice: next, type });
              }}
            />
            <span className="block text-base font-bold">Uma conta nova</span>
          </label>
        </div>

        {choice?.kind === "new" && (
          <div className="mt-4 space-y-4">
            <label className="block">
              <span className="block text-base font-bold">Nome da conta</span>
              <input
                value={newName}
                onChange={(event) => setNewName(event.target.value)}
                maxLength={60}
                placeholder="Ex.: Nubank, cartão Itaú"
                className={`${inputOnCardClass} mt-2`}
              />
            </label>
            <label className="block">
              <span className="block text-base font-bold">Banco</span>
              <input
                value={newBank}
                onChange={(event) => setNewBank(event.target.value)}
                maxLength={60}
                placeholder="Ex.: Nubank"
                className={`${inputOnCardClass} mt-2`}
              />
            </label>
            <div role="radiogroup" aria-label="Tipo da conta" className="flex flex-wrap gap-2">
              {NEW_ACCOUNT_TYPES.map((type) => (
                <button
                  key={type.value}
                  type="button"
                  role="radio"
                  aria-checked={newType === type.value}
                  onClick={() => {
                    setNewType(type.value);
                    analyze({ type: type.value });
                  }}
                  className={`h-11 rounded-full px-4 text-base font-bold ${newType === type.value ? "bg-grafite text-white" : "bg-white"}`}
                >
                  {type.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </fieldset>

      <section aria-label="Prévia" className="rounded-3xl bg-nevoa p-5">
        <p className="text-xl font-extrabold leading-snug">
          {plural(preview.total, "movimentação", "movimentações")} de {formatShortDate(preview.firstDate)} a{" "}
          {formatShortDate(preview.lastDate)}
        </p>
        <ul className="mt-3 space-y-2 text-base">
          <li className="font-bold">{preview.newCount === 0 ? "Nenhuma nova" : plural(preview.newCount, "nova", "novas")}</li>
          {preview.duplicateCount > 0 && (
            <li className="flex gap-2">
              <Repeat2 aria-hidden size={20} className="mt-0.5 shrink-0" />
              {plural(preview.duplicateCount, "já estava no app e não entra de novo", "já estavam no app e não entram de novo")}
            </li>
          )}
          {preview.transfers > 0 && (
            <li className="flex gap-2">
              <ArrowLeftRight aria-hidden size={20} className="mt-0.5 shrink-0" />
              {plural(
                preview.transfers,
                "é transferência entre suas contas e não conta",
                "são transferências entre suas contas e não contam",
              )}{" "}
              como gasto nem ganho
            </li>
          )}
          {preview.uncategorized > 0 && (
            <li className="flex gap-2">
              <Tags aria-hidden size={20} className="mt-0.5 shrink-0" />
              {plural(preview.uncategorized, "fica sem categoria", "ficam sem categoria")} por enquanto: depois você organiza com um
              toque
            </li>
          )}
        </ul>

        {preview.similarCount > 0 && (
          <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-2xl bg-white p-4">
            <input
              type="checkbox"
              className="mt-1 size-5 shrink-0 accent-grafite"
              checked={includeSimilar}
              onChange={(event) => setIncludeSimilar(event.target.checked)}
            />
            <span>
              <span className="block text-base font-bold">
                Importar também {plural(preview.similarCount, "parecida", "parecidas")}
              </span>
              <span className="block text-sm text-texto-2">
                Mesmo dia e mesmo valor de algo que já está no app, com outra descrição. Pode ser uma compra repetida de verdade.
              </span>
            </span>
          </label>
        )}

        <div className="mt-4 grid grid-cols-2 gap-3">
          <div className="rounded-2xl bg-ganho-fundo p-3 text-ganho-tinta">
            <p className="text-sm font-semibold">Entradas</p>
            <p className="tabular text-lg font-extrabold">{formatBRL(inflow)}</p>
          </div>
          <div className="rounded-2xl bg-white p-3">
            <p className="text-sm font-semibold">Saídas</p>
            <p className="tabular text-lg font-extrabold">{formatBRL(outflow)}</p>
          </div>
        </div>

        {(preview.inverted || isCardAccount) && (
          <div className="mt-4 flex items-start gap-2 text-sm">
            <Info aria-hidden size={18} className="mt-0.5 shrink-0" />
            <p className="flex-1">
              {preview.inverted
                ? "As compras vieram positivas, como é comum em faturas. Inverti os sinais para elas contarem como gasto."
                : "Confira os sinais: nas faturas, as compras devem aparecer como saída."}{" "}
              <button
                type="button"
                onClick={() => {
                  const next: Invert = preview.inverted ? "nao" : "sim";
                  setInvert(next);
                  analyze({ invert: next });
                }}
                className="font-bold underline underline-offset-2"
              >
                {preview.inverted ? "Não inverter" : "Inverter sinais"}
              </button>
            </p>
          </div>
        )}
        {preview.ignoredLines > 0 && (
          <p className="mt-2 text-sm text-texto-2">
            {plural(preview.ignoredLines, "linha de saldo ou total foi ignorada", "linhas de saldo ou total foram ignoradas")}.
          </p>
        )}
      </section>

      {preview.sample.length > 0 && (
        <section aria-labelledby="amostra">
          <h2 id="amostra" className="text-base font-bold">
            As mais recentes
          </h2>
          <ul className="mt-2 divide-y divide-linha">
            {preview.sample.map((row) => (
              <li key={row.key} className="flex items-center gap-3 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-base font-semibold">{row.description}</span>
                  <span className="block text-sm text-texto-2">
                    {formatShortDate(row.date)} ·{" "}
                    {row.isTransfer ? "transferência entre suas contas" : (row.categoryName ?? "Sem categoria")}
                  </span>
                </span>
                <span className={`tabular shrink-0 text-base font-bold ${row.isIncome ? "text-ganho-tinta" : ""}`}>
                  {row.amountCents > 0 ? "+ " : ""}
                  {formatBRL(Math.abs(row.amountCents))}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <ErrorNote message={error} />
      {/* A faixa branca vai até debaixo da barra de abas, para a lista não aparecer entre o botão e a barra. */}
      <div className="sticky bottom-[calc(3rem+env(safe-area-inset-bottom))] -mx-5 bg-linear-to-t from-papel from-75% to-transparent px-5 pb-10 pt-6">
        <button
          type="button"
          onClick={runImport}
          disabled={pending || count === 0 || !choice}
          className="h-14 w-full rounded-2xl bg-grafite text-lg font-bold text-white shadow-[0_6px_16px_rgba(28,28,30,0.2)] transition active:scale-[0.99] disabled:opacity-50"
        >
          {importing
            ? "Importando..."
            : pending
              ? "Lendo o arquivo..."
              : count === 0
                ? "Nada novo para importar"
                : !choice
                  ? "Escolha a conta acima"
                  : `Importar ${plural(count, "movimentação", "movimentações")}`}
        </button>
      </div>
    </div>
  );
}

/** Tela final: o que entrou, a conferência do saldo e o próximo passo. */
function ImportDone({ result, onAnother }: { result: ImportOutcome; onAnother: () => void }) {
  const rec = result.reconciliation;
  return (
    <div className="space-y-5">
      <div className="flex flex-col items-center text-center">
        <span className="flex size-16 items-center justify-center rounded-full bg-nevoa">
          <CircleCheck aria-hidden size={34} />
        </span>
        <h2 className="mt-3 text-2xl font-extrabold">Pronto!</h2>
        <p className="mt-1 text-lg">
          {result.imported > 0
            ? `${plural(result.imported, "movimentação entrou", "movimentações entraram")} em ${result.accountName}.`
            : `Nada novo para ${result.accountName}.`}
        </p>
      </div>

      <ul className="space-y-2 rounded-3xl bg-nevoa p-5 text-base">
        {result.duplicates > 0 && (
          <li>{plural(result.duplicates, "repetida foi ignorada", "repetidas foram ignoradas")}.</li>
        )}
        {result.similarSkipped > 0 && (
          <li>{plural(result.similarSkipped, "parecida ficou de fora", "parecidas ficaram de fora")}.</li>
        )}
        {result.transfers > 0 && (
          <li>
            {plural(
              result.transfers,
              "transferência entre suas contas: não conta",
              "transferências entre suas contas: não contam",
            )}{" "}
            como gasto nem ganho.
          </li>
        )}
        {result.uncategorized > 0 ? (
          <li className="font-bold">{plural(result.uncategorized, "ficou sem categoria", "ficaram sem categoria")}.</li>
        ) : (
          result.imported > 0 && <li>Tudo já entrou com categoria.</li>
        )}
        {result.billsSettled > 0 && (
          <li>
            {plural(result.billsSettled, "conta a pagar ficou paga", "contas a pagar ficaram pagas")}: achei o pagamento neste extrato.
          </li>
        )}
        {result.cardPaymentsWithoutCard > 0 && (
          <li>
            Tem pagamento de fatura de cartão neste extrato. Importe também a fatura do cartão para ver em que o dinheiro foi
            gasto.
          </li>
        )}
      </ul>

      {rec && (
        <Link href={`/bancos/${result.accountId}`} className="block rounded-3xl bg-nevoa p-5">
          <ReconciliationChip status={rec.status} differenceCents={rec.differenceCents} />
          <p className="mt-2 text-base text-texto-2">
            {rec.status === "confere"
              ? "O saldo do app bate com o saldo do banco."
              : rec.status === "nao-confere"
                ? "Pode faltar algum período ou o saldo inicial estar diferente. Toque para ver a conta."
                : "Toque para informar o saldo que aparece no app do banco e conferir."}
          </p>
        </Link>
      )}

      <div className="space-y-3">
        {result.uncategorized > 0 && (
          <Link href="/organizar" className="flex h-14 items-center justify-center rounded-2xl bg-grafite text-lg font-bold text-white">
            Organizar {plural(result.uncategorized, "sem categoria", "sem categoria")}
          </Link>
        )}
        <Link
          href="/gastos"
          className={`flex h-14 items-center justify-center rounded-2xl text-lg font-bold ${result.uncategorized > 0 ? "bg-nevoa" : "bg-grafite text-white"}`}
        >
          Ver para onde foi
        </Link>
        <button type="button" onClick={onAnother} className="h-14 w-full rounded-2xl bg-nevoa text-lg font-bold">
          Importar outro arquivo
        </button>
      </div>
    </div>
  );
}
