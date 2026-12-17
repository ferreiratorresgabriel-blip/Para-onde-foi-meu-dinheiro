import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSessionUserId } from "@/lib/auth/sessao";
import { AppMark } from "@/components/app-mark";
import { CreatePasswordForm, LoginForm } from "./forms";

export const metadata: Metadata = { title: "Entrar" };

export default function EntrarPage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col px-6 pb-10 pt-[max(env(safe-area-inset-top),3rem)]">
      <AppMark className="size-14" />
      <h1 className="mt-8 text-[2.5rem] font-extrabold leading-[1.05] tracking-tight">
        Para onde foi meu dinheiro?
      </h1>
      <Suspense fallback={<div className="mt-10 h-48 animate-pulse rounded-3xl bg-nevoa" />}>
        <EntrarConteudo />
      </Suspense>
    </main>
  );
}

async function EntrarConteudo() {
  if (await getSessionUserId()) redirect("/inicio");
  const hasUser = (await db.user.count()) > 0;

  return (
    <div className="mt-4">
      <p className="text-lg text-texto-2">
        {hasUser
          ? "Digite sua senha para ver suas contas."
          : "Primeiro acesso. Crie uma senha para proteger seus dados."}
      </p>
      <div className="mt-10">{hasUser ? <LoginForm /> : <CreatePasswordForm />}</div>
    </div>
  );
}
