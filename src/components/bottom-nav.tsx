"use client";

import { usePathname } from "next/navigation";
import { BottomNavView, TAB_HREFS } from "./bottom-nav-view";

/** A barra de abas, com a aba da tela atual marcada. */
export function BottomNav() {
  const pathname = usePathname();
  const active = TAB_HREFS.find((href) => pathname === href || pathname.startsWith(`${href}/`)) ?? null;
  return <BottomNavView active={active} />;
}
