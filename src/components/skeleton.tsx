/** Esqueleto mostrado enquanto os dados da tela carregam. */
export function ScreenSkeleton() {
  return (
    <div aria-busy="true" aria-label="Carregando" className="animate-pulse space-y-4">
      <div className="h-8 w-40 rounded-xl bg-nevoa" />
      <div className="mx-auto mt-6 aspect-square w-full max-w-[17rem] rounded-full bg-nevoa" />
      <div className="grid grid-cols-2 gap-3">
        <div className="h-24 rounded-3xl bg-nevoa" />
        <div className="h-24 rounded-3xl bg-nevoa" />
      </div>
      <div className="h-20 rounded-3xl bg-nevoa" />
    </div>
  );
}
