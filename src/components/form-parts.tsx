"use client";

import { useFormStatus } from "react-dom";
import { ChevronDown, CircleAlert, CircleCheck } from "lucide-react";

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

/** Chave liga/desliga numa linha inteira tocável (é um checkbox por baixo). */
export function Toggle({
  name,
  label,
  hint,
  checked,
  defaultChecked,
  onChange,
  onCard = false,
}: {
  name: string;
  label: string;
  hint?: string;
  checked?: boolean;
  defaultChecked?: boolean;
  onChange?: (checked: boolean) => void;
  /** Dentro de um cartão cinza: a linha fica branca para aparecer. */
  onCard?: boolean;
}) {
  return (
    <label className={`flex cursor-pointer items-center gap-4 rounded-2xl px-4 py-3.5 ${onCard ? "bg-white" : "bg-nevoa"}`}>
      <span className="flex-1">
        <span className="block text-base font-bold">{label}</span>
        {hint && <span className="mt-0.5 block text-sm text-texto-2">{hint}</span>}
      </span>
      <input
        type="checkbox"
        name={name}
        checked={checked}
        defaultChecked={defaultChecked}
        onChange={onChange ? (event) => onChange(event.target.checked) : undefined}
        className="peer sr-only"
      />
      <span
        aria-hidden
        className="relative h-8 w-13 shrink-0 rounded-full bg-texto-2/35 transition-colors after:absolute after:left-1 after:top-1 after:size-6 after:rounded-full after:bg-white after:shadow-[0_1px_3px_rgba(28,28,30,0.3)] after:transition-transform peer-checked:bg-grafite peer-checked:after:translate-x-5 peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-grafite"
      />
    </label>
  );
}

/** Lista de opções nativa (abre o seletor do celular), no mesmo visual dos campos. */
export function Select({
  onCard = false,
  className = "",
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement> & { onCard?: boolean }) {
  return (
    <span className="relative block">
      <select
        {...props}
        className={`h-14 w-full appearance-none rounded-2xl border-2 border-transparent pl-4 pr-12 text-lg font-semibold outline-none focus:border-grafite ${onCard ? "bg-white" : "bg-nevoa"} ${className}`}
      />
      <ChevronDown aria-hidden size={22} strokeWidth={2.5} className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2" />
    </span>
  );
}
