import { CalendarClock, Check, Clock, TriangleExclamationPoint, type LucideIcon } from "lucide-react";
import { BILL_STATUS_STYLE, TRAFFIC_LIGHT_STYLE, type BillStatus, type TrafficLight } from "@/lib/cores";
import { TRAFFIC_LIGHT_ICONS } from "./icons";

const BILL_STATUS_ICONS: Record<BillStatus, LucideIcon> = {
  "a-vencer": Clock,
  "vence-hoje": CalendarClock,
  atrasada: TriangleExclamationPoint,
  paga: Check,
};

/** Selo do semáforo: cor + ícone + texto. */
export function TrafficLightBadge({ light, text }: { light: TrafficLight; text?: string }) {
  const style = TRAFFIC_LIGHT_STYLE[light];
  const Icon = TRAFFIC_LIGHT_ICONS[light];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold ${style.soft} ${style.text}`}>
      <Icon aria-hidden size={16} strokeWidth={2.5} />
      {text ?? style.meaning}
    </span>
  );
}

/** Selo de status de uma conta a pagar. */
export function BillStatusBadge({ status }: { status: BillStatus }) {
  const style = BILL_STATUS_STYLE[status];
  const Icon = BILL_STATUS_ICONS[status];
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold ${style.soft} ${style.text}`}>
      <Icon aria-hidden size={14} strokeWidth={2.6} />
      {style.label}
    </span>
  );
}

export { BILL_STATUS_ICONS };
