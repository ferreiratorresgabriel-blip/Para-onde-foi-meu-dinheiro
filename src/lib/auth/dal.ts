import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { getSessionUserId } from "./sessao";

/**
 * Camada de acesso a dados: toda página e toda ação que lê ou grava dados
 * chama requireUser() primeiro. Sem sessão válida, volta para o login.
 * O cache() do React evita ir ao banco mais de uma vez por requisição.
 */
export const requireUser = cache(async (): Promise<{ userId: number }> => {
  const userId = await getSessionUserId();
  if (!userId) redirect("/entrar");
  return { userId };
});
