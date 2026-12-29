import type { ShipmentSummary } from "./contracts/shipments.ts";
import { FINAL_STATUSES } from "./shipment.ts";
import { shipmentHolder } from "./shipment-text.ts";

/** مع من هي، بكلام الجملة */
export const holderText = (s: ShipmentSummary): string =>
  s.holderType === "courier" ? `مع ${shipmentHolder(s)}` : shipmentHolder(s);

/** على من الدور في تحريكها الآن. null لما انتهى أمرها */
export function turnOf(s: ShipmentSummary): string | null {
  if (FINAL_STATUSES.includes(s.status)) return null;
  if (s.destinationBranchName === null) return `${s.originBranchName}، يحدد منطقتها`;
  if (s.status === "in_transit") {
    const to = s.direction === "return" ? s.originBranchName : s.destinationBranchName;
    return `${to}، يستلم الرحلة`;
  }
  switch (s.holderType) {
    case "merchant":
      return "مندوب الاستلام، يأخذها من التاجر";
    case "courier":
      return s.direction === "return" ? "المندوب، يعيدها" : "المندوب";
    case "carrier":
      return "شركة التوصيل";
    case "branch":
      return `${s.currentBranchName}، ${nextInBranch(s)}`;
    default:
      return null;
  }
}

function nextInBranch(s: ShipmentSummary): string {
  const [last, act] =
    s.direction === "return"
      ? [s.originBranchName, "يعيدها إلى التاجر"]
      : [s.destinationBranchName, "يخرجها مع مندوب"];
  return s.currentBranchName === last ? act : `يرسلها إلى ${last}`;
}
