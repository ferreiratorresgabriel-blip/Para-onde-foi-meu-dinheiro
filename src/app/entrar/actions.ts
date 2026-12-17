"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { lockDurationMs, lockMessage } from "@/lib/auth/bloqueio";
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH, hashPassword, verifyPassword } from "@/lib/auth/senha";
import { createSession, deleteSession } from "@/lib/auth/sessao";

export type FormState = { error?: string } | undefined;

const newPasswordSchema = z
  .object({
    senha: z
      .string({ error: "Digite uma senha." })
      .min(MIN_PASSWORD_LENGTH, `A senha precisa ter pelo menos ${MIN_PASSWORD_LENGTH} caracteres.`)
      .max(MAX_PASSWORD_LENGTH, `A senha pode ter no máximo ${MAX_PASSWORD_LENGTH} caracteres.`),
    confirmacao: z.string({ error: "Repita a senha." }),
  })
  .refine((data) => data.senha === data.confirmacao, { message: "As duas senhas não são iguais." });

const loginSchema = z.object({
  senha: z.string({ error: "Digite sua senha." }).min(1, "Digite sua senha.").max(MAX_PASSWORD_LENGTH, "Senha incorreta."),
});

/** Primeiro acesso: cria a senha do único usuário do app. */
export async function createPassword(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = newPasswordSchema.safeParse({
    senha: formData.get("senha"),
    confirmacao: formData.get("confirmacao"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const passwordHash = await hashPassword(parsed.data.senha);
  // Só cria se ainda não existir usuário: esta tela não serve para trocar a senha.
  const user = await db.$transaction(async (tx) => {
    if ((await tx.user.count()) > 0) return null;
    return tx.user.create({ data: { passwordHash } });
  });
  if (!user) return { error: "A senha já foi criada. Recarregue a página e entre com ela." };

  await createSession(user.id);
  redirect("/inicio");
}

/** Login com senha, com bloqueio progressivo após várias tentativas erradas. */
export async function login(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = loginSchema.safeParse({ senha: formData.get("senha") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const user = await db.user.findFirst();
  if (!user) redirect("/entrar");

  const now = new Date();
  if (user.lockedUntil && user.lockedUntil > now) {
    return { error: lockMessage(user.lockedUntil, now) };
  }

  const valid = await verifyPassword(user.passwordHash, parsed.data.senha);
  if (!valid) {
    const failedLogins = user.failedLogins + 1;
    const lockMs = lockDurationMs(failedLogins);
    const lockedUntil = lockMs > 0 ? new Date(now.getTime() + lockMs) : null;
    await db.user.update({ where: { id: user.id }, data: { failedLogins, lockedUntil } });
    return { error: lockedUntil ? lockMessage(lockedUntil, now) : "Senha incorreta." };
  }

  await db.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null } });
  await createSession(user.id);
  redirect("/inicio");
}

export async function logout(): Promise<void> {
  await deleteSession();
  redirect("/entrar");
}
