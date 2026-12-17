/** Título da tela: grande, alinhado à esquerda, com uma ação opcional à direita. */
export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: React.ReactNode }) {
  return (
    <header className="mb-6 flex items-start justify-between gap-4">
      <div>
        {subtitle && <p className="text-base font-medium text-texto-2">{subtitle}</p>}
        <h1 className="text-[2rem] font-extrabold leading-tight tracking-tight">{title}</h1>
      </div>
      {action}
    </header>
  );
}
