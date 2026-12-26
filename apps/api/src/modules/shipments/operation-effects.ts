/** أثر كل عملية: على الشحنة، وعلى خطها الزمني */
import {
  daysBetween,
  FAILURE_REASONS,
  type Operation,
  type operationBody,
  postponedSoFar,
  targetBranch,
  type Workplace,
} from "@dahab/shared";
import type { z } from "zod";
import type { trips } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { hasResult, type ShipmentPatch, type ShipmentRow } from "./shipment-row.ts";

/** الطلب الذي يصل من صفحة الشحنة أو من قسم آخر، مثل محطة المسح */
export type OperationInput = Omit<
  z.output<typeof operationBody>,
  "requestId" | "operation" | "courierId"
> & {
  operation: Operation;
  tripId?: number | undefined;
  /** قالها الزبون أو التاجر في اتصال مسجل، فيُؤكد الراجع بلا انتظار بقية الزيارات */
  isAnswered?: boolean | undefined;
  /** سجلها المندوب بلا إنترنت، ووصلت الآن */
  offline?: OfflineRecord | undefined;
};
export interface OfflineRecord {
  happenedAt: Date;
  /** ساعة آخر قائمة كانت في هاتفه */
  knownAt: Date;
}

/** كل ما تحتاجه العملية غير الشحنة نفسها */
export interface Step {
  actor: Actor;
  /** من تصير الشحنة بعهدته. هو المنفذ نفسه، أو مندوب يسجل له موظف الفرع */
  courier: Pick<Actor, "id" | "fullName">;
  input: OperationInput;
  now: Date;
  /** للتحميل والوصول والإنزال */
  trip: typeof trips.$inferSelect | null;
  /** لما حدوده إعداد لكل فرع: المواعيد، وتأكيد الراجع */
  place: Workplace | null;
  /** للتسليم فقط: يوم المندوب لم يبدأ أو أُقفل. يُقبل ويصل المشرف */
  isOffHours: boolean;
  /** بماذا ثبت التسليم. null لما لا يحتاج إثباتاً */
  proof: string | null;
}

/** ما يحتاجه الموعد وحده، ولا يهم من طلبه */
export type DateStep = Pick<Step, "input" | "now" | "place">;

/** ما يُنسى عندما تخرج الشحنة من عهدة المندوب أو تبدأ خروجاً جديداً */
const NOTHING_KEPT = {
  notReachedAt: null,
  notReachedDays: 0,
  keptAt: null,
  keepExtendedAt: null,
  returnDecidedAt: null,
} as const;
const NO_ONE = { holderUserId: null, holderName: null, stationId: null, bagId: null } as const;

export const LOST = {
  ...NO_ONE,
  ...NOTHING_KEPT,
  status: "lost",
  holderType: "none",
  nextBranchId: null,
  tripId: null,
  plannedCourierId: null,
} as const satisfies ShipmentPatch;

/** في مخزن الفرع الذي وجدها، ولا يُعرف في أي محطة */
export const FOUND = {
  ...NO_ONE,
  status: "at_warehouse",
  holderType: "branch",
} as const satisfies ShipmentPatch;
export const RETURNING = {
  direction: "return",
  postponedTo: null,
  plannedCourierId: null,
} as const satisfies ShipmentPatch;

/** ما يتغير في الشحنة مع كل عملية. الشروط فُحصت قبله في refusal */
export function patchFor(row: ShipmentRow, step: Step): ShipmentPatch {
  const { actor, courier, input, now, trip } = step;
  const held = {
    holderType: "courier",
    holderUserId: courier.id,
    holderName: courier.fullName,
    stationId: null,
  } as const;
  const stored = { ...FOUND, stationId: actor.stationId };
  /** زيارة لم تُحسب، لأنه لم يصل إليها أو لم يصل رمزها، ثم جاءت نتيجتها */
  const visited = {
    attempts: row.attempts + (row.notReachedAt || row.failureReason === "no_code" ? 1 : 0),
    notReachedAt: null,
    notReachedDays: 0,
  };
  const freshVisit = {
    attempts: row.attempts + 1,
    listedAt: now,
    notReachedAt: null,
    attemptFailedAt: null,
    failureReason: null,
    postponedTo: null,
  } as const;

  switch (input.operation) {
    case "cancel":
      return { status: "cancelled" };
    case "pick_up":
      return { ...held, status: "picked_up" };
    case "warehouse_in":
    case "unload":
      return { ...stored, tripId: null, nextBranchId: null };
    case "back_to_warehouse":
      return {
        ...stored,
        ...NOTHING_KEPT,
        direction: row.returnDecidedAt ? "return" : row.direction,
      };
    case "load_transfer":
      return {
        ...held,
        status: "in_transit",
        nextBranchId: trip?.toBranchId ?? targetBranch(row),
        tripId: trip?.id ?? null,
        plannedCourierId: null,
      };
    case "arrive":
      if (row.nextBranchId === null) throw new Error(`${row.number} is in transit to nowhere`);
      return { ...stored, currentBranchId: row.nextBranchId, nextBranchId: null, tripId: null };
    case "go_out":
      return {
        ...held,
        ...NOTHING_KEPT,
        ...freshVisit,
        status: "out_for_delivery",
        bagId: null,
        courierId: courier.id,
        courierName: courier.fullName,
        plannedCourierId: null,
        wentOutAt: now,
      };
    case "start_visit":
      return freshVisit;
    case "hand_over":
      return { ...held, courierId: courier.id, courierName: courier.fullName, keptAt: null };
    case "deliver":
    case "force_deliver":
      return {
        ...visited,
        ...NO_ONE,
        ...NOTHING_KEPT,
        status: "delivered",
        holderType: "customer",
        failureReason: null,
        postponedTo: null,
        attemptFailedAt: null,
        wasForced: input.operation === "force_deliver",
        offHoursAt: step.isOffHours ? now : null,
      };
    case "fail_attempt":
      return {
        ...visited,
        // لم يفشل الزبون ولا المندوب، فلا تُحسب زيارة
        ...(input.reason === "no_code" && { attempts: Math.max(0, visited.attempts - 1) }),
        failureReason: input.reason,
        ...(input.reason === "address_problem" ? { addressFailedAt: now } : {}),
        ...(input.reason === "stopped_by_merchant" ? { returnDecidedAt: now } : {}),
        postponedTo: null,
        attemptFailedAt: row.attemptFailedAt ?? now,
      };
    case "postpone":
      return {
        ...visited,
        postponedTo: input.postponedTo,
        postponedDays: postponedDaysWith(row, step),
        failureReason: null,
        attemptFailedAt: row.attemptFailedAt ?? now,
      };
    case "set_date":
      return newDate(row, step);
    case "not_reached":
      return {
        attempts: Math.max(0, row.attempts - 1),
        notReachedAt: now,
        notReachedDays: row.notReachedDays + 1,
      };
    case "keep":
      return { keptAt: now };
    case "extend_keep":
      return { keepExtendedAt: now };
    case "report_missing":
      return {};
    case "confirm_return":
      return row.status === "out_for_delivery" ? { returnDecidedAt: now } : RETURNING;
    case "resend":
      return { direction: "forward", failureReason: null };
    case "return_to_merchant":
      return { ...NO_ONE, status: "returned", holderType: "merchant" };
    case "declare_lost":
      return LOST;
    case "correct_delivery":
      return {
        status: "out_for_delivery",
        holderType: "courier",
        holderUserId: row.courierId,
        holderName: row.courierName,
        wasForced: false,
        offHoursAt: null,
      };
    case "cancel_delivery":
      return { ...stored, wasForced: false, offHoursAt: null };
    case "explain_off_hours":
      return { offHoursAt: null };
    case "recover":
      return stored;
  }
}

function postponedDaysWith(row: ShipmentRow, { input: { postponedTo }, place }: DateStep): number {
  if (!place || !postponedTo) throw new Error(`${row.number} is postponed with no date or branch`);
  return postponedSoFar(row, place.today) + daysBetween(place.today, postponedTo);
}

/** موعد من المتابعة أو من التاجر. يُقبل اليوم نفسه أيضاً، لمن قال إنه ينتظر المندوب الآن */
export const newDate = (row: ShipmentRow, step: DateStep): ShipmentPatch => ({
  postponedTo: step.input.postponedTo,
  postponedDays: postponedDaysWith(row, step),
  failureReason: null,
  ...(row.status === "out_for_delivery" ? withoutVisit(row, step) : { plannedCourierId: null }),
});
/** موعد بعد اليوم قبل أن يصل إليها المندوب: لا زيارة له اليوم، ولا تُحسب عليها */
const withoutVisit = (row: ShipmentRow, { input, now, place }: DateStep): ShipmentPatch =>
  hasResult(row) || input.postponedTo === place?.today
    ? {}
    : { attempts: Math.max(0, row.attempts - 1), attemptFailedAt: now };

export const dateDetails = (before: ShipmentRow, after: ShipmentRow) => ({
  postponedTo: after.postponedTo,
  courier: before.holderName,
});

type Details = Record<string, unknown> | null;

/** تأخر الشبكة العادي ليس عملاً بلا إنترنت */
const LATE_MS = 2 * 60_000;

/** تفاصيل الحدث في الخط الزمني. وما وصل متأخراً يُكتب متى حدث فعلاً */
export function detailsOf(before: ShipmentRow, after: ShipmentRow, step: Step): Details {
  const details = ownDetails(before, after, step);
  const happenedAt = step.input.offline?.happenedAt;
  if (!happenedAt || step.now.getTime() - happenedAt.getTime() < LATE_MS) return details;
  return { ...details, happenedAt: happenedAt.toISOString() };
}

function ownDetails(
  before: ShipmentRow,
  after: ShipmentRow,
  { actor, courier, input, trip, isOffHours, proof }: Step,
): Details {
  switch (input.operation) {
    case "deliver":
    case "force_deliver":
      return {
        collected: after.codAmount,
        courier: before.holderName,
        ...(isOffHours && { offHours: true }),
        ...(proof && { proof }),
      };
    case "correct_delivery":
    case "cancel_delivery":
      return { reversed: after.codAmount, courier: before.courierName };
    case "hand_over":
      return { from: before.holderName, courier: after.holderName };
    case "back_to_warehouse":
      return {
        from: before.holderName,
        reason: before.failureReason && FAILURE_REASONS[before.failureReason],
      };
    case "postpone":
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
    default:
      return courier.id === actor.id ? null : { courier: courier.fullName };
  }
}
