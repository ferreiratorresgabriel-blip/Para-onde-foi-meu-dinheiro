/** Marca do app: o anel do mês, aberto, com uma moeda saindo por ele. */
export function AppMark({ className = "size-10" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} role="img" aria-label="Para Onde Foi Meu Dinheiro">
      <rect width="64" height="64" rx="18" className="fill-grafite" />
      <path d="M46.67 29.88 A15 15 0 1 1 35.12 18.33" fill="none" stroke="#ffffff" strokeWidth="7" strokeLinecap="round" />
      <circle cx="48.26" cy="16.74" r="4.6" fill="#ffffff" />
    </svg>
  );
}
