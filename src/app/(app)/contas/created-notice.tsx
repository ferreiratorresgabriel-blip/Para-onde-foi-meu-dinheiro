"use client";

import { useEffect } from "react";
import { Snackbar } from "@/components/snackbar";

/** Aviso depois do cadastro rápido. Limpa o endereço para o aviso não voltar ao recarregar. */
export function CreatedNotice({ message }: { message: string }) {
  useEffect(() => {
    window.history.replaceState(null, "", "/contas");
  }, []);
  return <Snackbar>{message}</Snackbar>;
}
