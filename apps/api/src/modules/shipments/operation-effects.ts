/** أثر كل عملية: على الشحنة، وعلى خطها الزمني */
import {
  addDays,
  daysBetween,
  FAILURE_REASONS,
  formatDate,
  OPERATIONS,
  type Operation,
  type operationBody,
  postponedSoFar,
  postponeUntil,
  targetBranch,
  visitsProven,
  type Workplace,
} from "@dahab/shared";
import type { z } from "zod";
import type { trips } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { AppError, invalidField } from "../../lib/errors.ts";
import { hasResult, needsResult, type ShipmentPatch, type ShipmentRow } from "./shipment-row.ts";

/** الطلب الذي يصل من صفحة الشحنة أو من قسم آخر، مثل محطة المسح */
export type OperationInput = Omit<
  z.output<typeof operationBody>,
  "requestId" | "operation" | "courierId"
> & {
  operation: Operation;
  tripId?: number | undefined;
  /** قالها الزبون أو التاجر في اتصال مسجل، فيُؤكد الراجع بلا انتظار بقية الزيارات */
  isAnswered?: boolean | undefined;
};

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
}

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

/** ما يتغير في الشحنة مع كل عملية. الشروط فُحصت قبله في refusal */
export function patchFor(row: ShipmentRow, step: Step): ShipmentPatch {
  const { actor, courier, input, now, trip } = step;
  const held = {
    holderType: "courier",
    holderUserId: courier.id,
    holderName: courier.fullName,
    stationId: null,
  } as const;
  const stored = {
    ...NO_ONE,
    status: "at_warehouse",
    holderType: "branch",
    stationId: actor.stationId,
  } as const;
  /** زيارة قيل إنه لم يصل إليها ثم جاءت نتيجتها، فتُحسب من جديد */
  const visited = {
    attempts: row.attempts + (row.notReachedAt ? 1 : 0),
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
      return row.status === "out_for_delivery"
        ? { ...dateOf(row, step), ...withoutVisit(row, step) }
        : { ...dateOf(row, step), plannedCourierId: null };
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
      return row.status === "out_for_delivery"
        ? { returnDecidedAt: now }
        : { direction: "return", postponedTo: null, plannedCourierId: null };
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

function postponedDaysWith(row: ShipmentRow, { input: { postponedTo }, place }: Step): number {
  if (!place || !postponedTo) throw new Error(`${row.number} is postponed with no date or branch`);
  return postponedSoFar(row, place.today) + daysBetween(place.today, postponedTo);
}

/** المتابعة تقبل اليوم نفسه أيضاً، لمن قال إنه ينتظر المندوب الآن */
const dateOf = (row: ShipmentRow, step: Step): ShipmentPatch => ({
  postponedTo: step.input.postponedTo,
  postponedDays: postponedDaysWith(row, step),
  failureReason: null,
});
/** موعد بعد اليوم قبل أن يصل إليها المندوب: لا زيارة له اليوم، ولا تُحسب عليها */
const withoutVisit = (row: ShipmentRow, { input, now, place }: Step): ShipmentPatch =>
  hasResult(row) || input.postponedTo === place?.today
    ? {}
    : { attempts: Math.max(0, row.attempts - 1), attemptFailedAt: now };

/** ما كتبه المنفذ، وما سبق تسجيله للزيارة نفسها */
export function assertInput(row: ShipmentRow, { input, place }: Step): void {
  const { needs } = OPERATIONS[input.operation];
  if (needs === "note" && !input.note) throw invalidField("note", "اكتب السبب");
  if (needs === "reason" && !input.reason) throw invalidField("reason", "اختر سبب عدم التسليم");
  if ((needs === "date" || input.operation === "set_date") && place) {
    const first = addDays(place.today, needs === "date" ? 1 : 0);
    const last = postponeUntil(row, place);
    if (last === null) {
      throw new AppError(
        409,
        "postpone_used",
        `أُجّلت ${place.rules.postponeDays} أيام، وهو الحد. سجّل سبب عدم التسليم`,
      );
    }
    if (!input.postponedTo || input.postponedTo < first || input.postponedTo > last) {
      throw invalidField("postponedTo", `اختر موعداً قبل نهاية ${formatDate(last)}`);
    }
  }
  if (input.operation === "confirm_return" && place && !isReturnProven(row, input, place)) {
    throw new AppError(
      409,
      "needs_answer",
      `يُؤكد الراجع بجواب من الزبون أو التاجر، أو بعد ${place.rules.maxVisits} زيارات فاشلة`,
    );
  }
  if (input.operation === "back_to_warehouse" && !hasResult(row)) throw needsResult();
  if (input.operation === "not_reached" && (row.attemptFailedAt || row.notReachedAt)) {
    throw new AppError(409, "already_recorded", "سُجلت لهذه الزيارة نتيجة");
  }
}

/** كلمة المندوب وحدها لا تكفي. وما أوقفه التاجر في زيارته قراره معه */
const isReturnProven = (row: ShipmentRow, input: OperationInput, { rules }: Workplace): boolean =>
  input.isAnswered === true ||
  row.failureReason === "stopped_by_merchant" ||
  visitsProven(row, rules);

/** تفاصيل الحدث في الخط الزمني */
export function detailsOf(
  before: ShipmentRow,
  after: ShipmentRow,
  { actor, courier, input, trip, isOffHours }: Step,
): Record<string, unknown> | null {
  switch (input.operation) {
    case "deliver":
    case "force_deliver":
      return {
        collected: after.codAmount,
        courier: before.holderName,
        ...(isOffHours && { offHours: true }),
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
      return { postponedTo: after.postponedTo, courier: before.holderName };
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
