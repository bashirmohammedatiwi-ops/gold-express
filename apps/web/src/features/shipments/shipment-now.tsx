import { DELIVERED_STATUSES, FAILURE_REASONS, type Shipment, STATUS_LABELS } from "@dahab/shared";
import {
  CircleCheck,
  CircleX,
  type LucideIcon,
  Package,
  PackageX,
  Truck,
  Undo2,
} from "lucide-react";
import { IconTile, type TileTone } from "@/components/ui";
import { formatDate, formatMoment, formatNumber } from "@/lib/format";
import { holderText, turnOf } from "./turn-of";

/** أول ما يُسأل عنه: أين هي، ومنذ متى، وعلى من الدور */
export function ShipmentNow({ shipment }: { shipment: Shipment }) {
  const turn = turnOf(shipment);
  const { icon, tone } = lookOf(shipment);
  return (
    <section
      aria-label="أين هي الآن"
      className={`flex items-center gap-4 rounded-panel p-4.5 ${turn ? "bg-gold-wash" : "bg-sand"}`}
    >
      <IconTile icon={icon} tone={tone} />
      <div className="min-w-0">
        <h2 className="text-lg">
          {STATUS_LABELS[shipment.status]}، {placeOf(shipment)}
        </h2>
        <p>
          {turn && <b className="font-semibold">الدور على {turn}. </b>}
          {progressOf(shipment)}، منذ {formatMoment(shipment.statusChangedAt)}
        </p>
      </div>
    </section>
  );
}

/** عند من، ومعه الفرع. أو رقمها عند الشركة التي أخذتها */
function placeOf(s: Shipment): string {
  if (s.holderType === "carrier" && s.carrier) {
    const { name, number } = s.carrier;
    return number ? `عند شركة ${name}، رقمها عندها ${number}` : `عند شركة ${name}`;
  }
  const holder = holderText(s);
  return holder.includes(s.currentBranchName) ? holder : `${holder}، ${s.currentBranchName}`;
}

function progressOf(s: Shipment): string {
  if (s.failureReason) return `آخر محاولة: ${FAILURE_REASONS[s.failureReason]}`;
  if (s.postponedTo) return `مؤجلة إلى ${formatDate(s.postponedTo)}`;
  if (s.direction === "return" && s.status !== "returned") return "راجعة إلى التاجر";
  return s.attempts > 0
    ? `محاولات التوصيل: ${formatNumber(s.attempts)}`
    : `أُنشئت ${formatMoment(s.createdAt)}`;
}

function lookOf(s: Shipment): { icon: LucideIcon; tone: TileTone } {
  if (DELIVERED_STATUSES.some((status) => status === s.status)) {
    return { icon: CircleCheck, tone: "brand" };
  }
  if (s.status === "lost") return { icon: PackageX, tone: "bad" };
  if (s.status === "cancelled") return { icon: CircleX, tone: "bad" };
  if (s.direction === "return") return { icon: Undo2, tone: "warn" };
  return { icon: turnIsMoving(s) ? Truck : Package, tone: "warn" };
}
const turnIsMoving = ({ status }: Shipment) =>
  status === "in_transit" || status === "out_for_delivery";
