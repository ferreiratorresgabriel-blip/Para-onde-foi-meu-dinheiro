"use client";

import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";

type Props = {
  name: string;
  label: string;
  autoComplete: "current-password" | "new-password";
  autoFocus?: boolean;
  describedBy?: string;
};

/** Campo de senha grande, com botão para mostrar ou esconder o que foi digitado. */
export function PasswordField({ name, label, autoComplete, autoFocus, describedBy }: Props) {
  const [visible, setVisible] = useState(false);
  return (
    <label className="block">
      <span className="mb-2 block text-base font-semibold">{label}</span>
      <span className="relative block">
        <input
          name={name}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          autoFocus={autoFocus}
          required
          aria-describedby={describedBy}
          className="h-14 w-full rounded-2xl bg-nevoa px-4 pr-14 text-lg outline-none transition focus:bg-white focus:ring-2 focus:ring-grafite"
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          className="absolute inset-y-0 right-0 flex w-14 items-center justify-center rounded-2xl text-texto-2"
          aria-label={visible ? "Esconder senha" : "Mostrar senha"}
        >
          {visible ? <EyeOff aria-hidden size={22} /> : <Eye aria-hidden size={22} />}
        </button>
      </span>
    </label>
  );
}
