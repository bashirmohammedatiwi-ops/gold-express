import type { ShipmentMoney } from "./contracts/shipment-money.ts";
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

/** وبعد أن تُسلَّم: على من الدور في مالها. null لما دُفع أو سُلّم بلا نقد */
export function moneyTurn(money: ShipmentMoney): string | null {
  const { place, due, payoutStatus, branchName, payingBranchName, papers } = money;
  if (place === null || place === "paid") return null;
  if (place === "courier") return `محاسب ${branchName}، يعدّ نقد المندوب`;
  if (place === "carrier") return "محاسب الإدارة، يسوّي حساب شركة التوصيل";
  if (due === "held") {
    const owner = papers.find(({ kind }) => kind === "case")?.by;
    return owner ? `${owner}، يحقق في مشكلتها` : "من يحقق في مشكلتها";
  }
  if (due === "available") return `محاسب ${payingBranchName}، يعدّ دفعة للتاجر`;
  switch (payoutStatus) {
    case "requested":
      return `محاسب ${payingBranchName}، يراجع دفعة التاجر`;
    case "reviewed":
      return `مدير ${payingBranchName}، يوافق على دفعة التاجر`;
    case "approved":
      return `محاسب ${payingBranchName}، يسلّم دفعة التاجر`;
    case "out":
      return "من يحمل دفعة التاجر، يسلّمها له";
    default:
      return null;
  }
}
