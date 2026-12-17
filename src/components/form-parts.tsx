"use client";

import { useFormStatus } from "react-dom";
import { CircleAlert, CircleCheck } from "lucide-react";

/** Mensagem de erro de formulário: neutra, com ícone (vermelho é só do semáforo). */
export function ErrorNote({ message, id }: { message?: string | null; id?: string }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="flex items-start gap-2 rounded-2xl bg-nevoa-forte px-4 py-3 text-base font-semibold">
      <CircleAlert aria-hidden size={22} className="mt-0.5 shrink-0" />
      {message}
    </p>
  );
}

/** Confirmação de que algo foi salvo. */
export function DoneNote({ children }: { children: React.ReactNode }) {
  return (
    <div role="status" className="flex items-start gap-2 rounded-2xl bg-nevoa-forte px-4 py-3 text-base font-semibold">
      <CircleCheck aria-hidden size={22} className="mt-0.5 shrink-0" />
      <div className="flex-1">{children}</div>
    </div>
  );
}

/** Botão principal de um formulário, que avisa enquanto salva. */
export function SubmitButton({
  children,
  pendingLabel = "Salvando...",
  variant = "primary",
}: {
  children: React.ReactNode;
  pendingLabel?: string;
  /** "onCard": botão secundário dentro de um cartão cinza (fundo branco para aparecer). */
  variant?: "primary" | "secondary" | "onCard";
}) {
  const { pending } = useFormStatus();
  const look = { primary: "bg-grafite text-white", secondary: "bg-nevoa text-grafite", onCard: "bg-white text-grafite" }[variant];
  return (
    <button
      type="submit"
      disabled={pending}
      className={`h-14 w-full rounded-2xl text-lg font-bold transition active:scale-[0.99] disabled:opacity-60 ${look}`}
    >
      {pending ? pendingLabel : children}
    </button>
  );
}

/** Campo de texto com rótulo em cima (o padrão dos formulários do app). */
export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="block text-base font-bold">{label}</span>
      {hint && <span className="mt-0.5 block text-sm text-texto-2">{hint}</span>}
      <span className="mt-2 block">{children}</span>
    </label>
  );
}

const inputBase =
  "h-14 w-full rounded-2xl border-2 border-transparent px-4 text-lg font-semibold outline-none placeholder:font-medium placeholder:text-texto-2 focus:border-grafite";

/** Campo de texto sobre o fundo branco da tela. */
export const inputClass = `${inputBase} bg-nevoa`;

/** Campo de texto dentro de um cartão cinza. */
export const inputOnCardClass = `${inputBase} bg-white`;
