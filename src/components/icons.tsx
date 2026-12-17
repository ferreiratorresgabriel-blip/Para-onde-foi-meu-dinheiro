import {
  ArrowDownLeft,
  ArrowDownRight,
  ArrowLeftRight,
  ArrowUpRight,
  Banknote,
  BriefcaseBusiness,
  Car,
  CircleHelp,
  Equal,
  GraduationCap,
  HeartPulse,
  House,
  Percent,
  Popcorn,
  Repeat,
  Send,
  Shapes,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Sprout,
  TrendingUp,
  UtensilsCrossed,
  type LucideIcon,
} from "lucide-react";
import type { TrafficLight } from "@/lib/cores";

/** Ícones das categorias, pelo nome guardado no banco. */
const CATEGORY_ICONS: Record<string, LucideIcon> = {
  house: House,
  "shopping-cart": ShoppingCart,
  utensils: UtensilsCrossed,
  car: Car,
  heart: HeartPulse,
  graduation: GraduationCap,
  popcorn: Popcorn,
  repeat: Repeat,
  bag: ShoppingBag,
  percent: Percent,
  send: Send,
  banknote: Banknote,
  shapes: Shapes,
  briefcase: BriefcaseBusiness,
  "arrow-down-left": ArrowDownLeft,
  "arrow-left-right": ArrowLeftRight,
  "trending-up": TrendingUp,
  sparkles: Sparkles,
};

export function CategoryIcon({ name, size = 22 }: { name: string | null | undefined; size?: number }) {
  const Icon = (name && CATEGORY_ICONS[name]) || CircleHelp;
  return <Icon aria-hidden size={size} strokeWidth={2} />;
}

/** Ícone de cada cor do semáforo: a cor nunca aparece sozinha. */
export const TRAFFIC_LIGHT_ICONS: Record<TrafficLight, LucideIcon> = {
  verde: ArrowDownRight,
  amarelo: Equal,
  vermelho: ArrowUpRight,
  aprendendo: Sprout,
};
