"use client";

import { useEffect } from "react";

/** Registra o service worker (necessário para instalar o app e, depois, para os lembretes). */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {
      // Sem HTTPS (por exemplo, pelo IP da rede) o navegador não permite; o app funciona mesmo assim.
    });
  }, []);
  return null;
}
