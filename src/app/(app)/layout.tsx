import { Suspense } from "react";
import { BottomNav } from "@/components/bottom-nav";
import { BottomNavView } from "@/components/bottom-nav-view";

/** Layout das telas logadas: conteúdo em uma coluna e a barra de abas embaixo. */
export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col">
      <main className="flex-1 px-5 pb-32 pt-[max(env(safe-area-inset-top),1.5rem)]">{children}</main>
      {/* Em telas com endereço variável (/transacao/12), a aba ativa só é conhecida na hora. */}
      <Suspense fallback={<BottomNavView active={null} />}>
        <BottomNav />
      </Suspense>
    </div>
  );
}
