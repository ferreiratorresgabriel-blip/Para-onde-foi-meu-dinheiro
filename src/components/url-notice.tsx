"use client";

import { useEffect } from "react";
import { Snackbar } from "@/components/snackbar";

/** Aviso que chega pelo endereço (?aviso=...). Limpa o endereço para não voltar ao recarregar. */
export function UrlNotice({ message, path }: { message: string; path: string }) {
  useEffect(() => {
    window.history.replaceState(null, "", path);
  }, [path]);
  return <Snackbar>{message}</Snackbar>;
}
