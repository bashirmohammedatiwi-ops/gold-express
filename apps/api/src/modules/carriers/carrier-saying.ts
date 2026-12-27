/** ما قالته الشركة بلغة عمليات الشحنة */
import { addDays, CARRIER_POSTPONE_DAYS, type CarrierStatusMeaning, isoDayOf } from "@dahab/shared";
import type { carrierUpdates } from "../../db/schema/index.ts";
import type { AmountRow } from "../amounts/amount-file.ts";
import type { CarrierSaid } from "../shipments/operation-effects.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";
import { impossible } from "./carrier-delivery.ts";

function postponeDay(saidAt: Date, day: string | null): string {
  const today = isoDayOf(saidAt);
  if (day === null) return addDays(today, 1);
  if (day < today) throw impossible("موعد التأجيل قبل يوم الخبر");
  if (day > addDays(today, CARRIER_POSTPONE_DAYS)) {
    throw impossible(`موعد التأجيل أبعد من ${CARRIER_POSTPONE_DAYS} يوماً`);
  }
  return day;
}

/** null لما لا يغير الشحنة: وصلت مخزنها، أو تنتقل بين فروعها */
export function sayingOf(
  row: ShipmentRow,
  { saidAt, postponedTo }: Pick<typeof carrierUpdates.$inferSelect, "saidAt" | "postponedTo">,
  { meaning, reason, agreed }: CarrierStatusMeaning & { agreed: AmountRow | null },
): CarrierSaid | null {
  switch (meaning) {
    case "delivered":
    case "partial":
      return { type: "deliver", agreed };
    case "out":
      // أول خروج بدأ يوم استلمتها
      return row.attemptFailedAt === null ? null : { type: "start_visit" };
    case "failed":
      return { type: "fail_attempt", reason: reason ?? "not_available" };
    case "postponed":
      return { type: "postpone", postponedTo: postponeDay(saidAt, postponedTo) };
    case "returning":
    case "returned":
      return row.returnDecidedAt ? null : { type: "confirm_return" };
    case "lost":
      return { type: "report_missing" };
    default:
      return null;
  }
}
