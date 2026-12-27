import {
  DELIVERED_STATUSES,
  FAILURE_REASONS,
  type Shipment,
  STATUS_LABELS,
  shipmentHolder,
} from "@dahab/shared";
import { Banknote, type LucideIcon, Package, UserRound } from "lucide-react";
import type { ReactNode } from "react";
import { Panel } from "@/components/ui";
import { amountText, formatDate, formatMoment, formatMoney, formatNumber } from "@/lib/format";

/** أجوبة الأسئلة الثلاثة الأولى: أين هي، وعند من، وكم مبلغها */
export function Headlines({ shipment }: { shipment: Shipment }) {
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <Headline icon={Package} label="الحالة" note={progressOf(shipment)}>
        {STATUS_LABELS[shipment.status]}
      </Headline>
      <Headline
        icon={UserRound}
        label="بعهدة"
        note={`${placeOf(shipment)}، منذ ${formatMoment(shipment.statusChangedAt)}`}
      >
        {shipment.carrier && isWithCarrier(shipment)
          ? `شركة ${shipment.carrier.name}`
          : shipmentHolder(shipment)}
      </Headline>
      <Headline
        icon={Banknote}
        label="المبلغ من الزبون"
        note={
          shipment.codAmount === 0
            ? "مدفوعة، لا يُقبض شيء"
            : DELIVERED_STATUSES.some((status) => status === shipment.status)
              ? "قُبض من الزبون"
              : "لم يُقبض بعد"
        }
      >
        {shipment.codAmount === null ? amountText(null) : formatMoney(shipment.codAmount)}
      </Headline>
    </div>
  );
}

const isWithCarrier = ({ holderType }: Shipment): boolean => holderType === "carrier";
/** الفرع الذي هي فيه، أو رقمها عند الشركة التي أخذتها */
function placeOf(s: Shipment): string {
  if (!isWithCarrier(s)) return `في ${s.currentBranchName}`;
  return s.carrier?.number ? `رقمها عندها ${s.carrier.number}` : `سلّمها ${s.currentBranchName}`;
}

function progressOf(s: Shipment): string {
  if (s.failureReason) return `آخر محاولة: ${FAILURE_REASONS[s.failureReason]}`;
  if (s.postponedTo) return `مؤجلة إلى ${formatDate(s.postponedTo)}`;
  if (s.direction === "return" && s.status !== "returned") return "راجعة إلى التاجر";
  return s.attempts > 0
    ? `محاولات التوصيل: ${formatNumber(s.attempts)}`
    : `أُنشئت ${formatMoment(s.createdAt)}`;
}

function Headline({
  icon: Icon,
  label,
  note,
  children,
}: {
  icon: LucideIcon;
  label: string;
  note: string;
  children: ReactNode;
}) {
  return (
    <Panel className="p-4">
      <p className="flex items-center gap-2 text-muted">
        <Icon aria-hidden className="size-4.5 text-link" />
        {label}
      </p>
      <p className="figure my-1 text-xl">{children}</p>
      <p className="text-xs text-muted">{note}</p>
    </Panel>
  );
}
