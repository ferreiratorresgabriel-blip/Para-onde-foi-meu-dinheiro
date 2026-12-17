"use client";

import { useState } from "react";

/**
 * Botão para ações que apagam algo: o primeiro toque só pergunta, o segundo confirma.
 * Fica dentro de um <form action={...}>.
 */
export function ConfirmSubmit({
  label,
  question,
  confirmLabel,
  icon,
}: {
  label: string;
  question: string;
  confirmLabel: string;
  icon?: React.ReactNode;
}) {
  const [asking, setAsking] = useState(false);

  if (!asking) {
    return (
      <button
        type="button"
        onClick={() => setAsking(true)}
        className="flex h-12 items-center gap-2 rounded-2xl bg-nevoa px-4 text-base font-bold"
      >
        {icon}
        {label}
      </button>
    );
  }

  return (
    <div role="group" aria-label={question} className="rounded-2xl bg-nevoa-forte p-4">
      <p className="text-base font-semibold">{question}</p>
      <div className="mt-3 flex gap-2">
        <button type="submit" className="h-12 flex-1 rounded-2xl bg-grafite px-4 text-base font-bold text-white">
          {confirmLabel}
        </button>
        <button type="button" onClick={() => setAsking(false)} className="h-12 rounded-2xl bg-white px-4 text-base font-bold">
          Cancelar
        </button>
      </div>
    </div>
  );
}
