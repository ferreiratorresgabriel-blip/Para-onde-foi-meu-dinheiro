"use client";

import { useRouter } from "next/navigation";
import { ChevronLeft } from "lucide-react";

/** Volta para a tela anterior; se o app foi aberto direto aqui, vai para `fallback`. */
export function BackButton({ fallback, label = "Voltar" }: { fallback: string; label?: string }) {
  const router = useRouter();
  return (
    <button
      type="button"
      onClick={() => (window.history.length > 1 ? router.back() : router.push(fallback))}
      className="-ml-2 mb-3 inline-flex h-11 items-center gap-1 rounded-full pl-1 pr-3 text-base font-semibold text-texto-2"
    >
      <ChevronLeft aria-hidden size={22} />
      {label}
    </button>
  );
}
