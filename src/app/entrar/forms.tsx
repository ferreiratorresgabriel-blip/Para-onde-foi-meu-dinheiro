"use client";

import { useActionState } from "react";
import { CircleAlert } from "lucide-react";
import { createPassword, login, type FormState } from "./actions";
import { PasswordField } from "./password-field";

function ErrorMessage({ state }: { state: FormState }) {
  if (!state?.error) return null;
  return (
    <p id="erro-senha" role="alert" className="flex items-start gap-2 rounded-2xl bg-nevoa px-4 py-3 text-base font-semibold">
      <CircleAlert aria-hidden size={22} className="mt-0.5 shrink-0" />
      {state.error}
    </p>
  );
}

function SubmitButton({ pending, children }: { pending: boolean; children: React.ReactNode }) {
  return (
    <button
      type="submit"
      disabled={pending}
      className="h-14 w-full rounded-2xl bg-grafite text-lg font-bold text-white transition active:scale-[0.99] disabled:opacity-60"
    >
      {pending ? "Só um instante..." : children}
    </button>
  );
}

export function LoginForm() {
  const [state, action, pending] = useActionState(login, undefined);
  return (
    <form action={action} className="space-y-5">
      {/* Só para o gerenciador de senhas do celular guardar a senha (o app tem um usuário só). */}
      <input type="text" name="usuario" autoComplete="username" defaultValue="Meu Dinheiro" readOnly hidden />
      <PasswordField name="senha" label="Sua senha" autoComplete="current-password" autoFocus describedBy={state?.error ? "erro-senha" : undefined} />
      <ErrorMessage state={state} />
      <SubmitButton pending={pending}>Entrar</SubmitButton>
    </form>
  );
}

export function CreatePasswordForm() {
  const [state, action, pending] = useActionState(createPassword, undefined);
  return (
    <form action={action} className="space-y-5">
      {/* Só para o gerenciador de senhas do celular guardar a senha (o app tem um usuário só). */}
      <input type="text" name="usuario" autoComplete="username" defaultValue="Meu Dinheiro" readOnly hidden />
      <PasswordField name="senha" label="Crie uma senha" autoComplete="new-password" autoFocus describedBy="dica-senha" />
      <p id="dica-senha" className="-mt-2 text-sm text-texto-2">
        Pelo menos 8 caracteres. Ela fica guardada de forma protegida, só neste app.
      </p>
      <PasswordField name="confirmacao" label="Repita a senha" autoComplete="new-password" />
      <ErrorMessage state={state} />
      <SubmitButton pending={pending}>Criar senha e entrar</SubmitButton>
    </form>
  );
}
