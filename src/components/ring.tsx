type Props = {
  /** Fração preenchida, de 0 a 1. */
  value: number;
  /** Classe de cor do traço (ex.: "stroke-verde"). */
  strokeClass: string;
  /** Descrição para leitores de tela. */
  label: string;
  children: React.ReactNode;
};

/** Anel grande do Início, no estilo de anel de atividade. */
export function Ring({ value, strokeClass, label, children }: Props) {
  const filled = Math.max(0, Math.min(1, value)) * 100;
  return (
    <div className="relative mx-auto aspect-square w-full max-w-[17rem]">
      <svg viewBox="0 0 120 120" className="size-full -rotate-90" role="img" aria-label={label}>
        <circle cx="60" cy="60" r="52" fill="none" strokeWidth="11" className="stroke-nevoa-forte" />
        {filled > 0 && (
          <circle
            cx="60"
            cy="60"
            r="52"
            fill="none"
            strokeWidth="11"
            strokeLinecap="round"
            pathLength={100}
            strokeDasharray={`${filled} 100`}
            className={strokeClass}
          />
        )}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center px-8 text-center">{children}</div>
    </div>
  );
}
