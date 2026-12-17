"use client";

import { useState } from "react";
import { X } from "lucide-react";

/**
 * Aviso que aparece sobre a barra de abas depois de salvar algo (com uma ação opcional,
 * como "Desfazer"). Fica até ser fechado ou trocado por outro aviso: use `key` para reabrir.
 */
export function Snackbar({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  const [open, setOpen] = useState(true);
  if (!open) return null;
  return (
    <div className="fixed inset-x-0 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-30 px-4">
      <div
        role="status"
        className="mx-auto flex max-w-md items-center gap-1 rounded-2xl bg-grafite py-1.5 pl-4 pr-1 text-white shadow-[0_8px_24px_rgba(28,28,30,0.3)]"
      >
        <p className="flex-1 py-1.5 text-base font-semibold leading-snug">{children}</p>
        {action}
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Fechar aviso"
          className="flex size-11 shrink-0 items-center justify-center rounded-xl"
        >
          <X aria-hidden size={20} />
        </button>
      </div>
    </div>
  );
}
