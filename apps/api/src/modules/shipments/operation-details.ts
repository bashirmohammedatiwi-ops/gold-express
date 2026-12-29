/** ما يُكتب في الخط الزمني مع كل عملية */
import { reasonShown } from "@dahab/shared";
import type { CarrierSaid, Step } from "./operation-effects.ts";
import type { ShipmentRow } from "./shipment-row.ts";

export const dateDetails = (before: ShipmentRow, after: ShipmentRow) => ({
  postponedTo: after.postponedTo,
  courier: before.holderName,
});

/** خبر شركة التوصيل قد يصلنا بعد ساعات من حدوثه */
export const carrierDetails = (
  before: ShipmentRow,
  after: ShipmentRow,
  { type }: CarrierSaid,
  happenedAt: Date | null,
): Details => ({
  carrier: before.carrierName,
  ...(type === "deliver" && { collected: after.codAmount }),
  ...(type === "postpone" && { postponedTo: after.postponedTo }),
  ...(type === "fail_attempt" && said(after)),
  ...(isLate(happenedAt, new Date()) && { happenedAt: happenedAt?.toISOString() }),
});

type Details = Record<string, unknown> | null;

/** تأخر الشبكة العادي ليس عملاً بلا إنترنت */
const LATE_MS = 2 * 60_000;

const isLate = (happenedAt: Date | null, now: Date): boolean =>
  happenedAt !== null && now.getTime() - happenedAt.getTime() >= LATE_MS;

/** تفاصيل الحدث في الخط الزمني. وما وصل متأخراً يُكتب متى حدث فعلاً */
export function detailsOf(before: ShipmentRow, after: ShipmentRow, step: Step): Details {
  const details = ownDetails(before, after, step);
  const happenedAt = step.input.offline?.happenedAt;
  if (!happenedAt || !isLate(happenedAt, step.now)) return details;
  return { ...details, happenedAt: happenedAt.toISOString() };
}

/** السبب بنصه لحظة تسجيله، فلا يتغير ما كُتب إذا سُمّي باسم آخر */
const said = ({ reasonText }: ShipmentRow) => reasonText && { reasonText };
/** سجلها موظف باسم المندوب */
const byOther = ({ actor, courier }: Pick<Step, "actor" | "courier">) =>
  courier.id === actor.id ? null : { courier: courier.fullName };

function ownDetails(
  before: ShipmentRow,
  after: ShipmentRow,
  { actor, courier, input, trip, isOffHours, proof, back, isPromised, feePaid }: Step,
): Details {
  switch (input.operation) {
    case "deliver":
    case "force_deliver":
      return {
        collected: after.codAmount,
        courier: before.holderName,
        ...(isOffHours && { offHours: true }),
        ...(proof && { proof }),
        ...(back && { back }),
      };
    case "correct_delivery":
    case "cancel_delivery":
      return { reversed: after.codAmount, courier: before.courierName ?? before.carrierName };
    case "hand_over":
      return { from: before.holderName, courier: after.holderName };
    case "back_to_warehouse":
      return {
        from: before.holderName,
        reason: reasonShown(before),
      };
    case "postpone":
      return { ...dateDetails(before, after), ...said(after) };
    case "fail_attempt":
      return {
        ...byOther({ actor, courier }),
        ...said(after),
        ...(feePaid.now !== null && { feePaid: true }),
      };
    case "set_date":
      return dateDetails(before, after);
    case "load_transfer":
    case "unload":
    case "arrive":
      return trip && { trip: trip.id, courier: trip.driverName };
    case "keep":
    case "start_visit":
    case "extend_keep":
    case "report_missing":
      return { courier: before.holderName };
    case "not_reached":
      return {
        ...byOther({ actor, courier }),
        ...(isPromised && { promised: true }),
      };
    default:
      return byOther({ actor, courier });
  }
}
