import Link from "next/link";
import { ChartPie, HandCoins, House, Plus, ReceiptText, type LucideIcon } from "lucide-react";

type Tab = { href: string; label: string; icon: LucideIcon };

const LEFT: Tab[] = [
  { href: "/inicio", label: "Início", icon: House },
  { href: "/gastos", label: "Gastos", icon: ChartPie },
];
const RIGHT: Tab[] = [
  { href: "/ganhos", label: "Ganhos", icon: HandCoins },
  { href: "/contas", label: "Contas", icon: ReceiptText },
];

export const TAB_HREFS = [...LEFT, ...RIGHT].map((tab) => tab.href);

function TabLink({ tab, active }: { tab: Tab; active: boolean }) {
  const Icon = tab.icon;
  return (
    <Link
      href={tab.href}
      aria-current={active ? "page" : undefined}
      className={`flex flex-1 flex-col items-center gap-1 py-2 text-xs ${active ? "font-bold text-grafite" : "font-medium text-texto-2"}`}
    >
      <Icon aria-hidden size={24} strokeWidth={active ? 2.4 : 1.9} />
      {tab.label}
    </Link>
  );
}

/**
 * Barra de navegação inferior com as 4 abas e o botão "+" no meio.
 * Só desenha: quem sabe qual aba está ativa é o BottomNav (que lê o endereço).
 */
export function BottomNavView({ active }: { active: string | null }) {
  return (
    <nav
      aria-label="Navegação principal"
      className="fixed inset-x-0 bottom-0 z-20 border-t border-linha bg-papel/95 pb-[env(safe-area-inset-bottom)] backdrop-blur"
    >
      <div className="mx-auto flex max-w-md items-end px-2">
        {LEFT.map((tab) => (
          <TabLink key={tab.href} tab={tab} active={active === tab.href} />
        ))}
        <div className="flex flex-1 justify-center">
          <Link
            href="/novo"
            aria-label="Lançar um gasto em dinheiro"
            className="-mt-5 mb-2 flex size-14 items-center justify-center rounded-full bg-grafite text-white shadow-[0_6px_16px_rgba(28,28,30,0.25)] transition active:scale-95"
          >
            <Plus aria-hidden size={28} strokeWidth={2.6} />
          </Link>
        </div>
        {RIGHT.map((tab) => (
          <TabLink key={tab.href} tab={tab} active={active === tab.href} />
        ))}
      </div>
    </nav>
  );
}
