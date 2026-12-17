import { CreditCard, Landmark, PiggyBank, TrendingUp, Wallet, type LucideIcon } from "lucide-react";
import type { AccountType } from "@/generated/prisma/enums";

const ACCOUNT_ICONS: Record<AccountType, LucideIcon> = {
  CHECKING: Landmark,
  SAVINGS: PiggyBank,
  CREDIT_CARD: CreditCard,
  CASH: Wallet,
  INVESTMENT: TrendingUp,
};

/** Ícone de cada tipo de conta (banco, poupança, cartão, carteira, investimentos). */
export function AccountIcon({ type, size = 22 }: { type: AccountType; size?: number }) {
  const Icon = ACCOUNT_ICONS[type];
  return <Icon aria-hidden size={size} />;
}
