import "server-only";
import { io } from "next/cache";
import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { generateSessionToken, hashSessionToken } from "./tokens";

export const SESSION_COOKIE = "sessao";
const SESSION_DAYS = 30;

/** Cria a sessão no banco e grava o cookie httpOnly. Só pode ser chamada em Server Actions ou rotas. */
export async function createSession(userId: number): Promise<void> {
  const token = generateSessionToken();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000);

  await db.session.create({ data: { id: hashSessionToken(token), userId, expiresAt } });
  await db.session.deleteMany({ where: { expiresAt: { lt: new Date() } } });

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

/** Id do usuário logado, ou null. Confere a sessão no banco a cada chamada. */
export async function getSessionUserId(): Promise<number | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const session = await db.session.findUnique({ where: { id: hashSessionToken(token) } });
  // Avisa o Next que daqui em diante o código roda a cada requisição (lê o relógio).
  await io();
  if (!session || session.expiresAt.getTime() < Date.now()) return null;
  return session.userId;
}

/** Apaga a sessão atual (sair). */
export async function deleteSession(): Promise<void> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (token) {
    await db.session.deleteMany({ where: { id: hashSessionToken(token) } });
  }
  cookieStore.delete(SESSION_COOKIE);
}
