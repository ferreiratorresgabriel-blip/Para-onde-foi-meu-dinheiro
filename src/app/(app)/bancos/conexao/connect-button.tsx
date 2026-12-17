"use client";

import { useActionState, useRef, useState } from "react";
import { Landmark, LoaderCircle, RefreshCw } from "lucide-react";
import { pedirTokenDeConexao, registrarConexao, type ConnectState } from "./actions";

/**
 * Abre a janela da Pluggy, onde você escolhe o banco e autoriza (no app do banco ou com a
 * senha, digitada só lá dentro). Quando termina, o app recebe só o identificador da conexão.
 * Para reconectar, passe a conexão: a janela abre direto nela.
 */
export function ConnectButton({
  label,
  includeSandbox,
  connection,
  secondary = false,
}: {
  label: string;
  includeSandbox: boolean;
  connection?: { id: number; itemId: string };
  secondary?: boolean;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const itemRef = useRef<HTMLInputElement>(null);
  const [state, formAction, saving] = useActionState<ConnectState, FormData>(registrarConexao, undefined);
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function open() {
    setOpening(true);
    setError(null);
    const token = await pedirTokenDeConexao(connection?.id ?? null);
    if (!token.ok) {
      setError(token.error);
      setOpening(false);
      return;
    }
    try {
      const { PluggyConnect } = await import("pluggy-connect-sdk");
      const widget = new PluggyConnect({
        connectToken: token.token,
        includeSandbox,
        updateItem: connection?.itemId,
        language: "pt",
        theme: "light",
        countries: ["BR"],
        // Só o necessário: contas, cartões e movimentações (nada de dados cadastrais ou investimentos).
        products: ["ACCOUNTS", "CREDIT_CARDS", "TRANSACTIONS"],
        onSuccess: ({ item }) => {
          if (!itemRef.current || !formRef.current) return;
          itemRef.current.value = String(item.id);
          void widget.destroy().catch(() => undefined);
          formRef.current.requestSubmit();
        },
        onError: ({ code }) => {
          setError(
            code === "CONNECT_EMBED_ORIGIN_NOT_ALLOWED"
              ? "A Pluggy não liberou o endereço deste app. No painel da Pluggy, adicione o endereço aos domínios permitidos da janela de conexão (veja o README)."
              : "A conexão com o banco não deu certo. Tente de novo.",
          );
        },
        onClose: () => setOpening(false),
      });
      await widget.init();
    } catch {
      setError("Não consegui abrir a janela do banco. Confira a internet e tente de novo.");
      setOpening(false);
    }
  }

  const busy = opening || saving;
  const Icon = busy ? LoaderCircle : connection ? RefreshCw : Landmark;
  const message = error ?? state?.error;

  return (
    <form ref={formRef} action={formAction}>
      <input ref={itemRef} type="hidden" name="itemId" />
      <button
        type="button"
        onClick={open}
        disabled={busy}
        className={`flex h-14 w-full items-center justify-center gap-2 rounded-2xl text-lg font-bold disabled:opacity-70 ${
          secondary ? "bg-nevoa" : "bg-grafite text-white"
        }`}
      >
        <Icon aria-hidden size={22} className={busy ? "animate-spin" : undefined} />
        {saving ? "Guardando a conexão…" : opening ? "Abrindo a janela do banco…" : label}
      </button>
      {message && (
        <p role="alert" className="mt-2 text-base font-semibold leading-snug">
          {message}
        </p>
      )}
    </form>
  );
}
